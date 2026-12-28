import Image from 'next/image';
import Link from 'next/link';
import { CalendarDaysIcon, ClockIcon, MapPinIcon, UserGroupIcon } from '@heroicons/react/24/outline';
import Ball from '@core/assets/images/ball.png';
import DoubleBall from '@core/assets/images/double-ball.png';
import { StatusBadge } from '@core/ui/Badge';
import { ButtonWrapper } from '@core/ui/Button';
import { getEventJoinLabel, isEventJoinDisabled } from '@modules/events/lib/eventJoinState';
import { getEventTimestamp, hasEventEnded } from '@modules/events/lib/eventTiming';
import { isVersusEventTypeName } from '@modules/events/lib/eventTypeRules';
import type { EventEntity } from '@modules/events/model/types';
import { DEFAULT_EVENT_TIMEZONE } from '@shared/lib/dateTime';
import { formattedPrice } from '@shared/lib/utils';
import EventOrganizer from './EventOrganizer';
import styles from './CardEvent.module.css';

type Props = {
  event: EventEntity;
  active: boolean;
  onOpenJoinFlow: (eventId: string, isVersus: boolean) => void;
};

const dateFormat = new Intl.DateTimeFormat('es-PE', {
  timeZone: DEFAULT_EVENT_TIMEZONE,
  weekday: 'long',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('es-PE', {
  timeZone: DEFAULT_EVENT_TIMEZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

function getSchedule(event: EventEntity) {
  const start = getEventTimestamp(event.startTime);
  if (start === null) return null;
  const end = getEventTimestamp(event.endTime);
  const parts = dateFormat.formatToParts(start);
  const day = parts.find((part) => part.type === 'day')?.value;
  const month = parts.find((part) => part.type === 'month')?.value.replace('.', '');
  const weekday = parts.find((part) => part.type === 'weekday')?.value ?? '';

  return {
    day,
    month,
    weekday: weekday.charAt(0).toUpperCase() + weekday.slice(1),
    fullDate: dateFormat.format(start),
    hours: end !== null && end > start ? timeFormat.formatRange(start, end) : timeFormat.format(start),
  };
}

function getLocation(event: EventEntity) {
  const district = event.district?.trim();
  const address = event.locationText?.trim().replace(/,\s*(Provincia de Lima,\s*)?Per[uú]$/i, '');
  const venue = event.placeText?.trim() || address;
  if (!venue || venue === 'Ubicación por confirmar') return district || 'Ubicación por confirmar';
  if (!district || venue.toLowerCase().includes(district.toLowerCase())) return venue;
  return `${district} · ${venue.replace(/,\s*Lima$/i, '')}`;
}

function EventRegistration({
  event,
  isVersus,
  onOpenJoinFlow,
}: Pick<Props, 'event' | 'onOpenJoinFlow'> & { isVersus: boolean }) {
  const state = {
    isVersus,
    isPastEvent: hasEventEnded(event.endTime, undefined, event.startTime),
    isPublished: event.isPublished,
    isSoldOut: event.isSoldOut === true,
    viewerHasApprovedRegistration: event.viewerHasApprovedRegistration,
    viewerHasPendingRegistration: event.viewerHasPendingRegistration,
  };
  const disabled = isEventJoinDisabled(state);
  const reserved =
    isVersus &&
    state.isSoldOut &&
    !state.isPastEvent &&
    !state.viewerHasApprovedRegistration &&
    !state.viewerHasPendingRegistration &&
    event.pendingTeamRegistrationCount > 0;
  const label = reserved ? 'Lugares reservados' : getEventJoinLabel(state);
  const places = event.placesLeft;
  const unit = event.priceUnit === 'team' ? 'equipo' : 'jugadora';

  return (
    <div className={`${styles.registration} pointer-events-none relative z-20 min-w-0`}>
      <div>
        <p className="font-eastman-bold text-[clamp(19px,5.5cqw,24px)] leading-tight text-mulberry tabular-nums">
          {event.price === 0 ? 'Gratis' : formattedPrice(event.price)}
        </p>
        {event.price > 0 && <p className="mt-0.5 text-xs text-slate-600">Por {unit}</p>}
      </div>

      {disabled ? (
        <StatusBadge
          variant={
            !state.isPastEvent && state.viewerHasApprovedRegistration
              ? 'success'
              : !state.isPastEvent && state.viewerHasPendingRegistration
                ? 'warning'
                : 'default'
          }
          className="max-w-full justify-center !px-3 !py-1.5 text-center !text-[13px] leading-4"
        >
          {label}
        </StatusBadge>
      ) : (
        <div className="flex min-w-0 max-w-full flex-col items-center gap-2">
          <ButtonWrapper
            width="fit-content"
            className="pointer-events-auto max-w-full !min-h-[44px] !rounded-full !px-3.5 !py-2 text-[14px] leading-tight focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mulberry"
            onClick={() => onOpenJoinFlow(event.id, isVersus)}
          >
            {isVersus ? 'Inscribir equipo' : label}
          </ButtonWrapper>
          {places > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <UserGroupIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
              {places === 1 ? '1 cupo libre' : `${places} cupos libres`}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default function CardEvent({ event, active, onOpenJoinFlow }: Props) {
  const schedule = getSchedule(event);
  const title = event.title?.trim() || 'Evento sin título';
  const location = getLocation(event);
  const level = event.levelName?.trim();
  const isVersus = event.registrationMode === 'team' || isVersusEventTypeName(event.eventTypeName);
  const type = event.eventTypeName?.trim() || 'Partido';
  // Older individual events have no catalog entry and are returned as "Partido".
  const isFreePlay =
    /^pichanga( libre)?$/i.test(type) ||
    (type === 'Partido' && event.registrationMode === 'individual');
  const format = isVersus ? 'Versus de equipos' : isFreePlay ? 'Pichanga libre' : type;
  const icon = isVersus ? DoubleBall : isFreePlay ? Ball : null;

  return (
    <article
      className={[
        styles.card,
        'premium-card w-full min-w-0 transition-shadow hover:border-mulberry/25 hover:shadow-[0_12px_30px_-20px_rgba(84,8,111,0.3)] focus-within:border-mulberry/40',
        active ? '!border-mulberry/35 bg-mulberry/[0.025]' : '',
      ].join(' ')}
    >
      {schedule ? (
        <time
          dateTime={event.startTime}
          className="w-14 self-start overflow-hidden rounded-lg border border-mulberry/15 text-center text-mulberry"
        >
          <span className="sr-only">{schedule.fullDate}</span>
          <span aria-hidden="true" className="block bg-[#FDE3DB] py-1 text-[11px] font-bold uppercase tracking-widest">
            {schedule.month}
          </span>
          <span aria-hidden="true" className="block py-1 font-eastman-bold text-[26px] leading-tight">
            {schedule.day}
          </span>
        </time>
      ) : (
        <CalendarDaysIcon aria-hidden="true" className="h-12 w-12 self-start rounded-lg bg-mulberry/5 p-2.5 text-mulberry" />
      )}

      <header className="min-w-0 self-center">
        <p className="flex items-center gap-1.5 text-[clamp(12px,2.4cqw,13px)] font-medium leading-[1.4] text-slate-600">
          {icon && (
            <Image
              src={icon}
              alt=""
              width={32}
              height={32}
              className="h-7 w-7 shrink-0 object-contain"
            />
          )}
          <span className="flex min-w-0 flex-wrap items-center gap-x-4 overflow-hidden">
            <span className="font-bold text-mulberry">{format}</span>
            {level && level !== 'Sin nivel' && (
              <span className="relative">
                <span aria-hidden="true" className="absolute -left-2.5 text-slate-500">·</span>
                <span className="sr-only">Nivel </span>{level}
              </span>
            )}
          </span>
        </p>
        <h3 className="mt-1 font-poppins text-[clamp(18px,3.5cqw,22px)] font-bold leading-tight text-slate-900 [overflow-wrap:anywhere] [text-wrap:balance]">
          <Link
            href={`/events/${event.id}`}
            aria-label={`Ver detalles de ${title}`}
            className="block min-h-[24px] after:absolute after:inset-0 after:z-10 after:rounded-xl hover:text-mulberry focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-mulberry"
          >
            {title}
          </Link>
        </h3>
      </header>

      <div className={`${styles.details} pointer-events-none min-w-0 space-y-2 text-[clamp(14px,2.5cqw,16px)] leading-5`}>
        <p className="flex items-start gap-2 font-semibold text-slate-800">
          <ClockIcon aria-hidden="true" className="mt-0.5 h-[18px] w-[18px] shrink-0 text-plum" />
          {schedule ? (
            <span>
              <span aria-hidden="true">{schedule.weekday}, </span>
              <span className="inline-block">{schedule.hours}</span>
            </span>
          ) : (
            event.dateLabel || 'Fecha por confirmar'
          )}
        </p>
        <p className="flex items-start gap-2 text-slate-600">
          <MapPinIcon aria-hidden="true" className="mt-0.5 h-[18px] w-[18px] shrink-0 text-plum" />
          <span className="min-w-0 break-words [text-wrap:pretty]">{location}</span>
        </p>
        <div className="relative z-20 flex pr-4 text-[13px]">
          <EventOrganizer
            creator={event.creator}
            fallbackName={event.createdBy}
            labelClassName="font-medium text-slate-600"
          />
        </div>
      </div>

      <EventRegistration event={event} isVersus={isVersus} onOpenJoinFlow={onOpenJoinFlow} />
    </article>
  );
}

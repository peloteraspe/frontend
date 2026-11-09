import {
  DEFAULT_EVENT_TIMEZONE,
  formatTimeInTimeZoneWithMeridiem,
  getNextWholeHourInTimeZone,
  normalizeDateTimeLocalToLima,
} from '@shared/lib/dateTime';
import { getEventPublishReadiness } from '@modules/admin/model/eventPublishReadiness';

export type EventUpsertInput = {
  title: string;
  description: string;
  descriptionHtml: string;
  startTime: string;
  endTime: string;
  price: number;
  minUsers: number;
  maxUsers: number;
  district: string;
  placeText: string;
  locationText: string;
  lat: number;
  lng: number;
  eventTypeId: number;
  levelId: number;
  featureIds: number[];
  paymentMethodIds: number[];
  organizerId: string | null;
  isPublished: boolean;
  isFieldReservedConfirmed: boolean;
  isFeatured: boolean;
  allowsTeamRegistration: boolean;
  teamRegistrationMaxTeams: number | null;
  teamRegistrationMinPlayers: number | null;
  teamRegistrationMaxPlayers: number | null;
  teamRegistrationPriceMode: 'per_player' | 'fixed_team';
  teamRegistrationFixedPrice: number | null;
};

function toTimestamp(value: string) {
  const normalized = normalizeDateTimeLocalToLima(value);
  if (!normalized) return null;
  const timestamp = new Date(normalized).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function parseNumber(value: FormDataEntryValue | null, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function parseOptionalPositiveNumber(value: FormDataEntryValue | null) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseOptionalNonNegativeNumber(value: FormDataEntryValue | null) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseBoolean(value: FormDataEntryValue | null) {
  if (typeof value !== 'string') return false;
  const normalized = value.trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'on' || normalized === 'yes';
}

function parseNumberList(values: FormDataEntryValue[]) {
  const unique = new Set<number>();
  values.forEach((value) => {
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed > 0) {
      unique.add(parsed);
    }
  });
  return Array.from(unique);
}

function normalizeDistrict(value: FormDataEntryValue | null) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const [district] = raw.split(',');
  return String(district || '').trim();
}

function parseNullableUuid(value: FormDataEntryValue | null) {
  const raw = String(value || '').trim();
  if (!raw) return null;

  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw)) {
    return raw;
  }

  throw new Error('Organizadora invalida.');
}

export function parseEventFormData(fd: FormData): EventUpsertInput {
  const rawStartTime = String(fd.get('startTime') || '').trim();
  const rawEndTime = String(fd.get('endTime') || '').trim();

  return {
    title: String(fd.get('title') || ''),
    description: String(fd.get('description') || ''),
    descriptionHtml: String(fd.get('descriptionHtml') || ''),
    startTime: normalizeDateTimeLocalToLima(rawStartTime) ?? rawStartTime,
    endTime: normalizeDateTimeLocalToLima(rawEndTime) ?? rawEndTime,
    price: parseNumber(fd.get('price'), 0),
    minUsers: parseNumber(fd.get('minUsers'), 0),
    maxUsers: parseNumber(fd.get('maxUsers'), 0),
    district: normalizeDistrict(fd.get('district')),
    placeText: String(fd.get('placeText') || ''),
    locationText: String(fd.get('locationText') || ''),
    lat: parseNumber(fd.get('lat'), 0),
    lng: parseNumber(fd.get('lng'), 0),
    eventTypeId: parseNumber(fd.get('eventTypeId'), 1),
    levelId: parseNumber(fd.get('levelId'), 1),
    featureIds: parseNumberList(fd.getAll('featureIds')),
    paymentMethodIds: parseNumberList(fd.getAll('paymentMethodIds')),
    organizerId: parseNullableUuid(fd.get('organizerId')),
    isPublished: parseBoolean(fd.get('isPublished')),
    isFieldReservedConfirmed: parseBoolean(fd.get('isFieldReservedConfirmed')),
    isFeatured: parseBoolean(fd.get('isFeatured')),
    allowsTeamRegistration: parseBoolean(fd.get('allowsTeamRegistration')),
    teamRegistrationMaxTeams: parseOptionalPositiveNumber(fd.get('teamRegistrationMaxTeams')),
    teamRegistrationMinPlayers: parseOptionalPositiveNumber(fd.get('teamRegistrationMinPlayers')),
    teamRegistrationMaxPlayers: parseOptionalPositiveNumber(fd.get('teamRegistrationMaxPlayers')),
    teamRegistrationPriceMode:
      String(fd.get('teamRegistrationPriceMode') || '') === 'fixed_team'
        ? 'fixed_team'
        : 'per_player',
    teamRegistrationFixedPrice: parseOptionalNonNegativeNumber(fd.get('teamRegistrationFixedPrice')),
  };
}

export function validateEventFormInput(input: EventUpsertInput) {
  const startTimestamp = toTimestamp(input.startTime);
  const endTimestamp = toTimestamp(input.endTime);

  if (startTimestamp === null || endTimestamp === null) {
    throw new Error('Formato de fecha/hora inválido.');
  }

  if (endTimestamp <= startTimestamp) {
    throw new Error('La fecha y hora de fin debe ser posterior al inicio.');
  }

  if (
    input.allowsTeamRegistration &&
    input.teamRegistrationMaxTeams !== null &&
    (input.teamRegistrationMaxTeams < 2 || input.teamRegistrationMaxTeams > 64)
  ) {
    throw new Error('La cantidad de equipos debe estar entre 2 y 64.');
  }

  if (
    input.allowsTeamRegistration &&
    input.teamRegistrationMinPlayers !== null &&
    (input.teamRegistrationMinPlayers < 1 || input.teamRegistrationMinPlayers > 30)
  ) {
    throw new Error('Las jugadoras en cancha por equipo deben estar entre 1 y 30.');
  }

  if (
    input.allowsTeamRegistration &&
    input.teamRegistrationMaxPlayers !== null &&
    (input.teamRegistrationMaxPlayers < 1 || input.teamRegistrationMaxPlayers > 60)
  ) {
    throw new Error('El plantel máximo por equipo debe estar entre 1 y 60.');
  }

  if (
    input.allowsTeamRegistration &&
    input.teamRegistrationMinPlayers !== null &&
    input.teamRegistrationMaxPlayers !== null &&
    input.teamRegistrationMinPlayers > input.teamRegistrationMaxPlayers
  ) {
    throw new Error('El mínimo grupal no puede ser mayor que el máximo grupal.');
  }

  if (
    input.allowsTeamRegistration &&
    input.teamRegistrationPriceMode === 'fixed_team' &&
    input.teamRegistrationFixedPrice === null
  ) {
    throw new Error('Ingresa el precio fijo por equipo.');
  }

  if (!input.isPublished) return;

  const publishReadiness = getEventPublishReadiness({
    title: input.title,
    startTime: input.startTime,
    endTime: input.endTime,
    district: input.district,
    locationText: input.locationText,
    lat: input.lat,
    lng: input.lng,
    paymentMethodIds: input.paymentMethodIds,
    isFieldReservedConfirmed: input.isFieldReservedConfirmed,
  });

  if (!publishReadiness.isReady && publishReadiness.primaryMessage) {
    throw new Error(publishReadiness.primaryMessage);
  }
}

export function validateCreateEventStartTime(input: EventUpsertInput, now: Date = new Date()) {
  const startTimestamp = toTimestamp(input.startTime);
  const minimumStart = getNextWholeHourInTimeZone(now, DEFAULT_EVENT_TIMEZONE);
  const minimumTimestamp = toTimestamp(minimumStart);

  if (
    startTimestamp === null ||
    minimumTimestamp === null ||
    startTimestamp < minimumTimestamp
  ) {
    const minimumLabel = formatTimeInTimeZoneWithMeridiem(
      normalizeDateTimeLocalToLima(minimumStart),
      DEFAULT_EVENT_TIMEZONE
    ).replace(/^0/, '');
    throw new Error(
      `El evento debe comenzar desde las ${minimumLabel || 'siguiente hora disponible'}.`
    );
  }
}

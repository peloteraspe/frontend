'use client';

import AuthRedirectLoader from '@modules/auth/ui/AuthRedirectLoader';
import { useSessionGuardNavigation } from '@modules/auth/ui/useSessionGuardNavigation';
import type { EventEntity } from '@modules/events/model/types';
import CardEvent from '../CardEvent';

type Props = {
  cardEvents: EventEntity[];
  selectedEventId?: string | null;
  hoveredEventId?: string | null;
  onHoverEvent?: (id: string | null) => void;
};

export default function CardEventItem({
  cardEvents,
  selectedEventId,
  hoveredEventId,
  onHoverEvent,
}: Props) {
  const { navigateWithSessionCheck, isPendingNavigation, pendingNavigationMessage } =
    useSessionGuardNavigation();

  function openJoinFlow(eventId: string, isVersus: boolean) {
    navigateWithSessionCheck({
      destination: isVersus ? `/payments/${eventId}/team` : `/payments/${eventId}`,
      authenticatedMessage: 'Preparando tu inscripción...',
      loginMessage: 'Inicia sesión para inscribirte al evento',
      loginRedirectMessage: 'Redirigiendo al login...',
      requireEmailConfirmed: true,
      emailConfirmationMessage: 'Verifica tu identidad para poder inscribirte a este evento.',
      requireEventProfile: true,
      eventProfileIntent: 'join_event',
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <AuthRedirectLoader visible={isPendingNavigation} message={pendingNavigationMessage} />
      {cardEvents.map((event) => (
        <div
          key={event.id}
          data-event-id={event.id}
          className="[container-type:inline-size]"
          onMouseEnter={() => onHoverEvent?.(event.id)}
          onMouseLeave={() => onHoverEvent?.(null)}
        >
          <CardEvent
            event={event}
            active={selectedEventId === event.id || hoveredEventId === event.id}
            onOpenJoinFlow={openJoinFlow}
          />
        </div>
      ))}
    </div>
  );
}

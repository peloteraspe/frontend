'use client';
import type { ReactNode } from 'react';
import type { EventEntity } from '@modules/events/model/types';
import CardEventItem from '../cardEvents/CardEventItem';

type Props = {
  events: EventEntity[];
  selectedEventId: string | null;
  hoveredEventId: string | null;
  onHoverEvent: (id: string | null) => void;
  isLoading?: boolean;
  emptyMessage?: string;
  emptyAction?: ReactNode;
};

export default function EventListPanel({
  events,
  selectedEventId,
  hoveredEventId,
  onHoverEvent,
  isLoading = false,
  emptyMessage = 'No hay eventos en esta zona todavía.',
  emptyAction,
}: Props) {
  if (!events.length) {
    return (
      <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-6 text-center md:min-h-[340px]">
        <p className="max-w-md text-base font-semibold text-slate-800">{emptyMessage}</p>
        <p className="mt-2 max-w-md text-sm leading-6 text-slate-500">
          Prueba otra fecha o revisa la actividad anterior de la comunidad.
        </p>
        {emptyAction ? <div className="mt-5 flex flex-wrap justify-center gap-3">{emptyAction}</div> : null}
      </div>
    );
  }

  return (
    <div
      className="relative h-auto min-h-0 overflow-visible [overflow-anchor:none] md:h-[76vh] md:min-h-[520px] md:overflow-y-auto md:pr-2 xl:h-[calc(100vh-140px)]"
      aria-busy={isLoading}
    >
      <div className="ml-1 mt-4 pb-4">
        <CardEventItem
          cardEvents={events}
          selectedEventId={selectedEventId}
          hoveredEventId={hoveredEventId}
          onHoverEvent={onHoverEvent}
        />
      </div>
    </div>
  );
}

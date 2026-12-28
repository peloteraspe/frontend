'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { GoogleMap, MarkerF, OverlayViewF } from '@react-google-maps/api';
import { hasEventEnded } from '@modules/events/lib/eventTiming';
import { buildCircleMarkerIcon, LIMA_DEFAULT_CENTER } from '@shared/lib/googleMaps';
import { useGoogleMapsApi } from '@core/ui/Map/useGoogleMapsApi';
import type { EventCreator } from '@modules/events/model/types';
import EventOrganizer from '../EventOrganizer';

type EventLite = {
  id: string | number;
  title?: string;
  creator?: EventCreator | null;
  createdBy?: string;
  formattedDateTime?: string;
  dateLabel?: string;
  startTime?: string | null;
  endTime?: string | null;
  locationText?: string;
  price?: number;
  location?: {
    lat?: number;
    lng?: number;
    long?: number;
  };
  lat?: number;
  lng?: number;
  long?: number;
};

type Props = {
  events: EventLite[];
};

const MAP_CONTAINER_STYLE = {
  width: '100%',
  height: '100%',
};

const MAP_OPTIONS: google.maps.MapOptions = {
  clickableIcons: false,
  fullscreenControl: false,
  mapTypeControl: false,
  streetViewControl: false,
  zoomControl: true,
};

function extractCoords(event: EventLite) {
  const lat = Number(event.location?.lat ?? event.lat ?? 0);
  const lng = Number(event.location?.lng ?? event.location?.long ?? event.lng ?? event.long ?? 0);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

export default function LandingEventsMap({ events }: Props) {
  const apiKeyConfigured = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY);
  const { isLoaded, loadError } = useGoogleMapsApi();
  const router = useRouter();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);

  const points = useMemo(
    () =>
      events
        .map((event) => {
          const coords = extractCoords(event);
          if (!coords) return null;
          return {
            id: String(event.id),
            title: event.title || 'Evento',
            creator: event.creator,
            createdBy: event.createdBy,
            date: event.formattedDateTime || event.dateLabel || 'Fecha por confirmar',
            isPastEvent: hasEventEnded(event.endTime, undefined, event.startTime),
            locationText: event.locationText || 'Ubicacion por confirmar',
            price: Number(event.price ?? 0),
            position: coords,
          };
        })
        .filter((point): point is NonNullable<typeof point> => point !== null),
    [events]
  );

  const center = points[0]?.position ?? LIMA_DEFAULT_CENTER;
  const activeId = pinnedId ?? hoveredId;
  const activePoint = points.find((point) => point.id === activeId) ?? null;

  const overlay = useRef<google.maps.OverlayView | null>(null);
  const popup = useRef<HTMLDivElement | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function cancelClose() {
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }

  function closePopup() {
    cancelClose();
    setPinnedId(null);
    setHoveredId(null);
  }

  function scheduleClose() {
    cancelClose();
    // Allow the pointer to travel from the marker to the popup.
    closeTimer.current = setTimeout(() => {
      if (!popup.current?.matches(':hover, :focus-within')) setHoveredId(null);
    }, 250);
  }

  useEffect(() => cancelClose, []);

  // Keep the marker under the cursor. An InfoWindow would pan the map to fit itself.
  function popupOffset(width: number, height: number) {
    const view = overlay.current;
    const map = view?.getMap();
    const point = view?.getProjection().fromLatLngToContainerPixel(activePoint.position);
    if (!point || !map || !('getDiv' in map)) return { x: -width / 2, y: -height - 14 };

    const { clientWidth, clientHeight } = map.getDiv();
    const gap = 14;
    const margin = 10;
    // Leave room for Google's zoom controls and attribution.
    const above = point.y - margin;
    const below = clientHeight - point.y - 24;
    const placeAbove = above >= below;
    const space = Math.max(above, below) - gap;
    if (popup.current) {
      popup.current.style.maxHeight = `${space}px`;
      height = popup.current.offsetHeight;
    }
    const left = Math.max(margin, Math.min(point.x - width / 2, clientWidth - width - 58));
    return { x: left - point.x, y: placeAbove ? -height - gap : gap };
  }

  if (!apiKeyConfigured) {
    return (
      <div className="flex h-[360px] items-center justify-center rounded-[1.5rem] border border-red-200 bg-red-50 px-4 text-sm text-red-700">
        Configura <code>NEXT_PUBLIC_GOOGLE_MAPS_KEY</code> para mostrar el mapa en landing.
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex h-[360px] items-center justify-center rounded-[1.5rem] border border-red-200 bg-red-50 px-4 text-sm text-red-700">
        No se pudo cargar Google Maps.
      </div>
    );
  }

  if (!isLoaded) {
    return <div className="premium-card h-[360px] animate-pulse md:h-[520px]" />;
  }

  return (
    <div className="premium-card h-[360px] overflow-hidden md:h-[520px]">
      <GoogleMap
        mapContainerStyle={MAP_CONTAINER_STYLE}
        center={center}
        zoom={11.5}
        options={MAP_OPTIONS}
        onClick={closePopup}
        onDragStart={closePopup}
      >
        {points.map((point) => {
          const isActive = activeId === point.id;

          return (
            <MarkerF
              key={point.id}
              position={point.position}
              title={point.title}
              icon={buildCircleMarkerIcon(isActive ? '#F0815B' : '#54086F', isActive ? 8 : 6)}
              onClick={() => {
                cancelClose();
                setHoveredId(null);
                setPinnedId((current) => (current === point.id ? null : point.id));
              }}
              onMouseOver={() => {
                cancelClose();
                if (!pinnedId) setHoveredId(point.id);
              }}
              onMouseOut={scheduleClose}
            />
          );
        })}

        {activePoint ? (
          <OverlayViewF
            key={activePoint.id}
            mapPaneName="floatPane"
            position={activePoint.position}
            onLoad={(view) => {
              overlay.current = view;
              if (popup.current) google.maps.OverlayView.preventMapHitsAndGesturesFrom(popup.current);
            }}
            getPixelPositionOffset={popupOffset}
          >
            <div
              ref={popup}
              role="dialog"
              aria-label={activePoint.title}
              className="pointer-events-auto relative w-[min(calc(100vw-114px),260px)] cursor-default overflow-y-auto rounded-xl bg-white p-2.5 shadow-lg ring-1 ring-black/10 md:p-3"
              onMouseEnter={cancelClose}
              onMouseLeave={scheduleClose}
              onFocus={cancelClose}
              onBlur={scheduleClose}
              onKeyDown={(event) => {
                if (event.key === 'Escape') closePopup();
              }}
            >
              <button
                type="button"
                aria-label="Cerrar información del evento"
                onClick={closePopup}
                className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full text-xl text-slate-600 hover:bg-slate-100"
              >
                ×
              </button>
              <div className="flex items-start justify-between gap-2 pr-7">
                <p className="min-w-0 break-words text-sm font-bold uppercase leading-tight text-slate-900">
                  {activePoint.title}
                </p>
                <span className="shrink-0 rounded-full bg-[#54086F]/10 px-2 py-1 text-[11px] font-semibold text-[#54086F]">
                  S/ {Number(activePoint.price || 0).toFixed(0)}
                </span>
              </div>
              <div className="mt-1 flex text-xs">
                <EventOrganizer creator={activePoint.creator} fallbackName={activePoint.createdBy} />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-mulberry">
                {activePoint.date}
                {activePoint.isPastEvent && (
                  <span className="rounded-full bg-amber-100 px-2 py-1 text-amber-800">Finalizado</span>
                )}
              </div>
              <div className="mt-2 flex items-center gap-2 md:mt-1 md:flex-col md:items-start md:gap-3">
                <p className="line-clamp-2 text-[11px] leading-4 text-slate-600">{activePoint.locationText}</p>
                <button
                  type="button"
                  onClick={() => router.push(`/events/${activePoint.id}`)}
                  className="inline-flex h-8 shrink-0 items-center rounded-md bg-[#54086F] px-3 text-xs font-semibold text-white hover:bg-[#3f0554]"
                >
                  Ver detalle
                </button>
              </div>
            </div>
          </OverlayViewF>
        ) : null}
      </GoogleMap>
    </div>
  );
}

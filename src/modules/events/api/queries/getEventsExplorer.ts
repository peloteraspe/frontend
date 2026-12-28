import { getServerSupabase } from '@core/api/supabase.server';
import { getEventCatalogs } from '@modules/events/api/queries/getEventCatalogs';
import { getEventCreators } from './getEventCreators';
import {
  getApprovedParticipantsCountByEventId,
  getApprovedParticipantsCountByEventIds,
} from '@modules/events/api/queries/getApprovedParticipantsCount';
import { getViewerRegistrationStatesByEventIds } from '@modules/events/api/queries/getViewerApprovedRegistrations';
import { normalizeEvent } from '@modules/events/lib/normalizeEvent';
import { getPlacesLeft, isEventSoldOut } from '@modules/events/lib/eventCapacity';
import { EventEntity } from '@modules/events/model/types';
import {
  getTeamRegistrationCountsByEventIds,
  getViewerTeamRegistrationStatesByEventIds,
} from '@modules/events/api/queries/getTeamEventRegistrations';

type IdNameRow = {
  id: number;
  name: string;
};

function toDictionary(rows: IdNameRow[] | null | undefined) {
  return (rows ?? []).reduce<Record<number, string>>((acc, row) => {
    acc[row.id] = row.name;
    return acc;
  }, {});
}

export async function getEventsExplorer(): Promise<EventEntity[]> {
  const supabase = await getServerSupabase();

  const [eventsRes, catalogs] = await Promise.all([
    supabase
      .from('event')
      .select('*')
      .eq('is_published', true)
      .order('start_time', { ascending: true, nullsFirst: false }),
    getEventCatalogs(),
  ]);

  if (eventsRes.error) {
    throw new Error(eventsRes.error.message);
  }

  const eventTypeById = toDictionary(catalogs.eventTypes as IdNameRow[]);
  const levelById = toDictionary(catalogs.levels as IdNameRow[]);
  const normalizedEvents = (eventsRes.data ?? []).map((event) => normalizeEvent(event, eventTypeById, levelById));
  const eventIds = normalizedEvents.map((event) => event.id);
  const [
    approvedCountByEventId,
    viewerRegistrationStatesByEventId,
    teamRegistrationCountsByEventId,
    viewerTeamRegistrationStatesByEventId,
    creators,
  ] = await Promise.all([
    getApprovedParticipantsCountByEventIds(eventIds),
    getViewerRegistrationStatesByEventIds(eventIds, supabase),
    getTeamRegistrationCountsByEventIds(eventIds),
    getViewerTeamRegistrationStatesByEventIds(eventIds, supabase),
    getEventCreators(normalizedEvents.map((event) => event.createdById)),
  ]);

  return normalizedEvents.map((event) => {
    const approvedCount = approvedCountByEventId.get(event.id) ?? 0;
    const teamRegistrationCounts = teamRegistrationCountsByEventId.get(event.id) ?? {
      active: 0,
      approved: 0,
      pending: 0,
    };
    const activeTeamRegistrationCount = teamRegistrationCounts.active;
    const teamRegistrationMaxTeams = Math.max(2, event.teamRegistrationMaxTeams ?? 2);
    const viewerRegistrationState = event.registrationMode === 'team'
      ? viewerTeamRegistrationStatesByEventId.get(event.id) ?? null
      : viewerRegistrationStatesByEventId.get(event.id) ?? null;
    const isTeamOnly = event.registrationMode === 'team';
    return {
      ...event,
      creator: creators.get(event.createdById) ?? null,
      approvedCount,
      activeTeamRegistrationCount,
      approvedTeamRegistrationCount: teamRegistrationCounts.approved,
      pendingTeamRegistrationCount: teamRegistrationCounts.pending,
      teamRegistrationMaxTeams,
      placesLeft: isTeamOnly
        ? Math.max(0, teamRegistrationMaxTeams - activeTeamRegistrationCount)
        : getPlacesLeft(event.maxUsers, approvedCount),
      isSoldOut: isTeamOnly
        ? activeTeamRegistrationCount >= teamRegistrationMaxTeams
        : isEventSoldOut(event.maxUsers, approvedCount),
      viewerHasApprovedRegistration: viewerRegistrationState === 'approved',
      viewerHasPendingRegistration: viewerRegistrationState === 'pending',
    };
  });
}

export async function getEventExplorerById(id: string): Promise<EventEntity | null> {
  const supabase = await getServerSupabase();
  const [eventRes, catalogs] = await Promise.all([
    supabase.from('event').select('*').eq('id', id).eq('is_published', true).maybeSingle(),
    getEventCatalogs(),
  ]);

  if (eventRes.error || !eventRes.data) return null;

  const eventTypeById = toDictionary(catalogs.eventTypes as IdNameRow[]);
  const levelById = toDictionary(catalogs.levels as IdNameRow[]);
  const event = normalizeEvent(eventRes.data, eventTypeById, levelById);
  const [
    approvedCount,
    viewerRegistrationStatesByEventId,
    teamRegistrationCountsByEventId,
    viewerTeamRegistrationStatesByEventId,
    creators,
  ] = await Promise.all([
    getApprovedParticipantsCountByEventId(id),
    getViewerRegistrationStatesByEventIds([id], supabase),
    getTeamRegistrationCountsByEventIds([id]),
    getViewerTeamRegistrationStatesByEventIds([id], supabase),
    getEventCreators([event.createdById]),
  ]);
  const teamRegistrationCounts = teamRegistrationCountsByEventId.get(String(id)) ?? {
    active: 0,
    approved: 0,
    pending: 0,
  };
  const activeTeamRegistrationCount = teamRegistrationCounts.active;
  const teamRegistrationMaxTeams = Math.max(2, event.teamRegistrationMaxTeams ?? 2);
  const viewerRegistrationState = event.registrationMode === 'team'
    ? viewerTeamRegistrationStatesByEventId.get(String(id)) ?? null
    : viewerRegistrationStatesByEventId.get(String(id)) ?? null;
  const isTeamOnly = event.registrationMode === 'team';

  return {
    ...event,
    creator: creators.get(event.createdById) ?? null,
    approvedCount,
    activeTeamRegistrationCount,
    approvedTeamRegistrationCount: teamRegistrationCounts.approved,
    pendingTeamRegistrationCount: teamRegistrationCounts.pending,
    teamRegistrationMaxTeams,
    placesLeft: isTeamOnly ? Math.max(0, teamRegistrationMaxTeams - activeTeamRegistrationCount) : getPlacesLeft(event.maxUsers, approvedCount),
    isSoldOut: isTeamOnly ? activeTeamRegistrationCount >= teamRegistrationMaxTeams : isEventSoldOut(event.maxUsers, approvedCount),
    viewerHasApprovedRegistration: viewerRegistrationState === 'approved',
    viewerHasPendingRegistration: viewerRegistrationState === 'pending',
  };
}

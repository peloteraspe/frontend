'use server';

import { revalidatePath } from 'next/cache';
import { getServerSupabase } from '@src/core/api/supabase.server';
import { getAdminSupabase } from '@core/api/supabase.admin';
import { log } from '@core/lib/logger';
import {
  EventUpsertInput,
  validateCreateEventStartTime,
  validateEventFormInput,
} from '@modules/admin/model/eventForm';
import {
  getEventPublishReadiness,
  parseStoredBoolean,
} from '@modules/admin/model/eventPublishReadiness';
import { isAdmin, isSuperAdmin } from '@shared/lib/auth/isAdmin';
import {
  getActiveLinkedPaymentMethodIdsForEvent,
  resolveOwnedPaymentMethodSelection,
} from '@shared/lib/paymentMethodSelection.server';
import { normalizePaymentMethodIds } from '@shared/lib/paymentMethodSelection';
import { ensureGoogleWalletEventClass } from '@modules/tickets/api/services/google-wallet.service';
import { sanitizeRichTextHtml } from '@shared/lib/richText';
import {
  hasCompleteEventProfile,
  REQUIRED_EVENT_PROFILE_MESSAGE,
} from '@modules/users/lib/eventProfileRequirements';
import {
  type EventRegistrationMode,
  isVersusEventTypeName,
} from '@modules/events/lib/eventTypeRules';

type SupabaseClientLike =
  | Awaited<ReturnType<typeof getServerSupabase>>
  | ReturnType<typeof getAdminSupabase>;

type EventPayloadOptions = {
  includePlaceTextColumn?: boolean;
  includeTeamModeColumns?: boolean;
};

type ResolvedEventUpsertInput = EventUpsertInput & {
  registrationMode: EventRegistrationMode;
};

function buildEventDescription(input: EventUpsertInput, options: EventPayloadOptions = {}) {
  const includePlaceTextColumn = options.includePlaceTextColumn !== false;
  const descriptionHtml = sanitizeRichTextHtml(input.descriptionHtml);
  const description: Record<string, unknown> = {
    title: input.title,
    description: input.description,
    description_html: descriptionHtml || null,
    field_reserved_confirmed: input.isFieldReservedConfirmed,
  };

  if (!includePlaceTextColumn && String(input.placeText || '').trim()) {
    description.place_text = String(input.placeText || '').trim();
  }

  return description;
}

function toInsertPayload(
  input: ResolvedEventUpsertInput,
  userId: string,
  createdBy: string,
  isFeatured: boolean,
  options: EventPayloadOptions = {}
) {
  const includePlaceTextColumn = options.includePlaceTextColumn !== false;
  const includeTeamModeColumns = options.includeTeamModeColumns !== false;
  return {
    title: input.title,
    description: buildEventDescription(input, options),
    start_time: input.startTime,
    end_time: input.endTime,
    location: {
      lat: input.lat,
      long: input.lng,
    },
    ...(includePlaceTextColumn ? { place_text: input.placeText } : {}),
    location_text: input.locationText,
    district: input.district,
    min_users: input.minUsers,
    max_users: input.maxUsers,
    price: input.price,
    EventType: input.eventTypeId,
    level: input.levelId,
    is_published: input.isPublished,
    is_featured: isFeatured,
    organizer_id: input.organizerId,
    ...(includeTeamModeColumns
      ? {
          registration_mode: input.registrationMode,
          team_registration_max_teams: input.allowsTeamRegistration
            ? input.teamRegistrationMaxTeams
            : null,
        }
      : {}),
    allows_team_registration: input.allowsTeamRegistration,
    team_registration_min_players: input.allowsTeamRegistration ? input.teamRegistrationMinPlayers : null,
    team_registration_max_players: input.allowsTeamRegistration ? input.teamRegistrationMaxPlayers : null,
    team_registration_price_mode: input.allowsTeamRegistration ? input.teamRegistrationPriceMode : 'per_player',
    team_registration_fixed_price:
      input.allowsTeamRegistration && input.teamRegistrationPriceMode === 'fixed_team'
        ? input.teamRegistrationFixedPrice
        : null,
    created_by_id: userId,
    created_by: createdBy,
  };
}

function toUpdatePayload(
  input: ResolvedEventUpsertInput,
  isFeatured: boolean,
  options: EventPayloadOptions = {}
) {
  const includePlaceTextColumn = options.includePlaceTextColumn !== false;
  const includeTeamModeColumns = options.includeTeamModeColumns !== false;
  return {
    title: input.title,
    description: buildEventDescription(input, options),
    start_time: input.startTime,
    end_time: input.endTime,
    location: {
      lat: input.lat,
      long: input.lng,
    },
    ...(includePlaceTextColumn ? { place_text: input.placeText } : {}),
    location_text: input.locationText,
    district: input.district,
    min_users: input.minUsers,
    max_users: input.maxUsers,
    price: input.price,
    EventType: input.eventTypeId,
    level: input.levelId,
    is_published: input.isPublished,
    is_featured: isFeatured,
    organizer_id: input.organizerId,
    ...(includeTeamModeColumns
      ? {
          registration_mode: input.registrationMode,
          team_registration_max_teams: input.allowsTeamRegistration
            ? input.teamRegistrationMaxTeams
            : null,
        }
      : {}),
    allows_team_registration: input.allowsTeamRegistration,
    team_registration_min_players: input.allowsTeamRegistration ? input.teamRegistrationMinPlayers : null,
    team_registration_max_players: input.allowsTeamRegistration ? input.teamRegistrationMaxPlayers : null,
    team_registration_price_mode: input.allowsTeamRegistration ? input.teamRegistrationPriceMode : 'per_player',
    team_registration_fixed_price:
      input.allowsTeamRegistration && input.teamRegistrationPriceMode === 'fixed_team'
        ? input.teamRegistrationFixedPrice
        : null,
  };
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) {
    const message = error.message.trim();
    return message || fallback;
  }

  if (error && typeof error === 'object' && 'message' in error) {
    const message = String((error as { message?: unknown }).message || '').trim();
    return message || fallback;
  }

  if (typeof error === 'string') {
    const message = error.trim();
    return message || fallback;
  }

  return fallback;
}

function isMissingPlaceTextColumnError(error: unknown) {
  const message = getErrorMessage(error, '');
  return /place_text/i.test(message) && /(schema cache|column|could not find|does not exist)/i.test(message);
}

function isMissingTeamModeColumnError(error: unknown) {
  const message = getErrorMessage(error, '');
  return (
    /(registration_mode|team_registration_max_teams)/i.test(message) &&
    /(schema cache|column|could not find|does not exist)/i.test(message)
  );
}

function getEventMutationErrorMessage(error: unknown, fallback: string) {
  const message = getErrorMessage(error, fallback);
  if (message.includes('VERSUS_HAS_INDIVIDUAL_REGISTRATIONS')) {
    return 'No puedes convertir este evento en Versus porque ya tiene inscripciones individuales activas.';
  }
  if (message.includes('VERSUS_HAS_TOO_MANY_TEAMS')) {
    return 'La cantidad de equipos configurada es menor que las inscripciones activas del evento.';
  }
  if (isMissingTeamModeColumnError(error)) {
    return 'La base de datos aún no tiene habilitado el nuevo formato Versus. Aplica las migraciones pendientes e inténtalo nuevamente.';
  }
  return message;
}

async function getAuthenticatedAdminContext(action: string) {
  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error(`Debes iniciar sesión para ${action} eventos.`);
  }

  if (!isAdmin(user as any)) {
    throw new Error('No tienes permisos para gestionar eventos.');
  }

  return {
    supabase,
    adminSupabase: getAdminSupabase(),
    user,
  };
}

async function assertCanManageEvent(
  supabase: SupabaseClientLike,
  eventId: string,
  user: { id?: string | null; email?: string | null } | null
) {
  if (!user?.id) throw new Error('Debes iniciar sesión para gestionar eventos.');
  if (isSuperAdmin(user as any)) return;

  const { data: event, error } = await supabase
    .from('event')
    .select('created_by_id')
    .eq('id', eventId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!event) throw new Error('Evento no encontrado.');
  if (String(event.created_by_id || '') !== String(user.id || '')) {
    throw new Error('No tienes permisos para gestionar este evento.');
  }
}

async function assertValidOrganizerSelection(
  supabase: SupabaseClientLike,
  organizerId: string | null
) {
  if (!organizerId) return;

  const { data, error } = await supabase
    .from('organizers')
    .select('id')
    .eq('id', organizerId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) throw new Error('Organizadora no encontrada.');
}

async function resolveEventRegistrationConfiguration(
  supabase: SupabaseClientLike,
  input: EventUpsertInput
): Promise<ResolvedEventUpsertInput> {
  const { data: eventType, error } = await supabase
    .from('eventType')
    .select('name')
    .eq('id', input.eventTypeId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!eventType) throw new Error('Tipo de evento no encontrado.');

  const isVersus = isVersusEventTypeName(eventType.name);
  const allowsTeamRegistration = isVersus || input.allowsTeamRegistration;
  const teamRegistrationMaxTeams = allowsTeamRegistration
    ? Math.max(2, input.teamRegistrationMaxTeams ?? 2)
    : null;
  const teamRegistrationMinPlayers = allowsTeamRegistration
    ? input.teamRegistrationMinPlayers ?? 2
    : null;
  const teamRegistrationMaxPlayers = allowsTeamRegistration
    ? input.teamRegistrationMaxPlayers ?? (isVersus ? 10 : input.maxUsers)
    : null;
  const registrationMode: EventRegistrationMode = isVersus
    ? 'team'
    : allowsTeamRegistration
      ? 'both'
      : 'individual';

  return {
    ...input,
    registrationMode,
    allowsTeamRegistration,
    teamRegistrationMaxTeams,
    teamRegistrationMinPlayers,
    teamRegistrationMaxPlayers,
    minUsers: isVersus ? teamRegistrationMinPlayers * 2 : input.minUsers,
    maxUsers: isVersus
      ? teamRegistrationMaxPlayers * teamRegistrationMaxTeams
      : input.maxUsers,
  };
}

async function assertEventCanBePublished(
  supabase: SupabaseClientLike,
  eventId: string,
  user: { id?: string | null; email?: string | null } | null
) {
  await assertCanManageEvent(supabase, eventId, user);

  const { data: event, error: eventError } = await supabase
    .from('event')
    .select('title,start_time,end_time,district,location_text,location,description')
    .eq('id', eventId)
    .maybeSingle();

  if (eventError) throw new Error(eventError.message);
  if (!event) throw new Error('Evento no encontrado.');

  const description =
    event.description && typeof event.description === 'object'
      ? (event.description as Record<string, unknown>)
      : {};
  const location = event.location && typeof event.location === 'object'
    ? (event.location as Record<string, unknown>)
    : {};
  const activePaymentMethodIds = await getActiveLinkedPaymentMethodIdsForEvent(supabase, eventId);

  const publishReadiness = getEventPublishReadiness({
    title: event.title,
    startTime: event.start_time,
    endTime: event.end_time,
    district: event.district,
    locationText: event.location_text,
    lat: location.lat,
    lng: location.lng ?? location.long,
    paymentMethodCount: activePaymentMethodIds.length,
    isFieldReservedConfirmed: parseStoredBoolean(description.field_reserved_confirmed),
  });

  if (!publishReadiness.isReady && publishReadiness.primaryMessage) {
    throw new Error(publishReadiness.primaryMessage);
  }
}

function normalizeFeatureIds(ids: number[]) {
  return Array.from(
    new Set(ids.filter((id) => Number.isInteger(id) && id > 0))
  );
}

async function syncEventFeatures(
  supabase: SupabaseClientLike,
  eventId: string | number,
  featureIds: number[]
) {
  const normalizedFeatureIds = normalizeFeatureIds(featureIds);

  const { error: deleteError } = await supabase.from('eventFeatures').delete().eq('event', eventId);
  if (deleteError) throw new Error(deleteError.message);

  if (normalizedFeatureIds.length === 0) return;

  const { error: insertError } = await supabase.from('eventFeatures').insert(
    normalizedFeatureIds.map((featureId) => ({
      event: eventId,
      feature: featureId,
    }))
  );

  if (insertError) throw new Error(insertError.message);
}

async function syncEventPaymentMethods(
  supabase: SupabaseClientLike,
  eventId: string | number,
  ownedPaymentMethodIds: number[]
) {
  const normalizedPaymentMethodIds = normalizePaymentMethodIds(ownedPaymentMethodIds);

  const { error: deleteError } = await supabase
    .from('eventPaymentMethod')
    .delete()
    .eq('event', eventId);

  if (deleteError) throw new Error(deleteError.message);

  if (normalizedPaymentMethodIds.length === 0) return;

  const { error: insertError } = await supabase.from('eventPaymentMethod').insert(
    normalizedPaymentMethodIds.map((paymentMethodId) => ({
      event: eventId,
      paymentMethod: paymentMethodId,
    }))
  );

  if (insertError) throw new Error(insertError.message);
}

async function clearEventRelations(supabase: SupabaseClientLike, eventId: string | number) {
  const { error: deletePaymentMethodsError } = await supabase
    .from('eventPaymentMethod')
    .delete()
    .eq('event', eventId);

  if (deletePaymentMethodsError) {
    throw new Error(deletePaymentMethodsError.message);
  }

  const { error: deleteFeaturesError } = await supabase.from('eventFeatures').delete().eq('event', eventId);

  if (deleteFeaturesError) {
    throw new Error(deleteFeaturesError.message);
  }
}

export async function createEvent(input: EventUpsertInput) {
  const { adminSupabase, user } = await getAuthenticatedAdminContext('crear');
  if (!hasCompleteEventProfile(user)) {
    throw new Error(REQUIRED_EVENT_PROFILE_MESSAGE);
  }
  const paymentMethodSelection = await resolveOwnedPaymentMethodSelection(
    adminSupabase,
    user.id,
    input.paymentMethodIds
  );

  if (paymentMethodSelection.ownedIds.length !== paymentMethodSelection.selectedIds.length) {
    throw new Error('Solo puedes usar formas de pago creadas por tu cuenta.');
  }

  const resolvedInput = await resolveEventRegistrationConfiguration(adminSupabase, input);
  validateEventFormInput({
    ...resolvedInput,
    paymentMethodIds: paymentMethodSelection.activeOwnedIds,
  });
  validateCreateEventStartTime(resolvedInput);
  await assertValidOrganizerSelection(adminSupabase, input.organizerId);

  const { data: profile, error: profileError } = await adminSupabase
    .from('profile')
    .select('username')
    .eq('user', user.id)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);

  const createdBy = profile?.username || user.email?.split('@')[0] || 'Peloteras';
  const canManageFeatured = isSuperAdmin(user as any);
  const isFeatured = canManageFeatured ? Boolean(input.isFeatured) : false;
  let createdEventId: string | number | null = null;

  try {
    let includePlaceTextColumn = true;
    let includeTeamModeColumns = true;
    let createdEvent: { id: string | number } | null = null;
    let error: unknown = null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const result = await adminSupabase
        .from('event')
        .insert(
          toInsertPayload(resolvedInput, user.id, createdBy, isFeatured, {
            includePlaceTextColumn,
            includeTeamModeColumns,
          })
        )
        .select('id')
        .single();

      createdEvent = result.data as { id: string | number } | null;
      error = result.error;
      if (!error) break;

      if (includePlaceTextColumn && isMissingPlaceTextColumnError(error)) {
        includePlaceTextColumn = false;
        log.warn('Event place_text column missing; retrying create without it', 'ADMIN_EVENTS', {
          userId: user.id,
        });
        continue;
      }

      if (includeTeamModeColumns && isMissingTeamModeColumnError(error)) {
        if (resolvedInput.registrationMode === 'team') {
          throw new Error(
            'La base de datos aún no tiene habilitado el nuevo formato Versus. Aplica las migraciones pendientes e inténtalo nuevamente.'
          );
        }
        includeTeamModeColumns = false;
        log.warn(
          'Event team-mode columns missing; retrying individual event with legacy schema',
          'ADMIN_EVENTS',
          { userId: user.id }
        );
        continue;
      }

      break;
    }

    if (error) throw error;
    if (!createdEvent?.id) throw new Error('No se pudo obtener el id del evento creado.');

    createdEventId = createdEvent.id;

    await syncEventFeatures(adminSupabase, createdEvent.id, input.featureIds);
    await syncEventPaymentMethods(adminSupabase, createdEvent.id, paymentMethodSelection.ownedIds);

    try {
      await ensureGoogleWalletEventClass({
        eventId: createdEvent.id,
        eventTitle: input.title,
        eventStartTime: input.startTime,
        eventEndTime: input.endTime,
      });
    } catch (walletError) {
      log.warn('Could not provision Google Wallet class on event creation', 'ADMIN_EVENTS', {
        eventId: createdEvent.id,
        error: walletError,
      });
    }
  } catch (error) {
    if (createdEventId !== null) {
      try {
        await clearEventRelations(adminSupabase, createdEventId);
        const { error: deleteEventError } = await adminSupabase.from('event').delete().eq('id', createdEventId);
        if (deleteEventError) {
          log.database('ROLLBACK create event', 'event', deleteEventError as any, {
            eventId: createdEventId,
          });
        }
      } catch (rollbackError) {
        log.error('Event rollback failed after create error', 'ADMIN_EVENTS', rollbackError, {
          eventId: createdEventId,
        });
      }
    }

    log.error('Event creation failed', 'ADMIN_EVENTS', error, {
      userId: user.id,
      paymentMethodIds: input.paymentMethodIds,
      featureIds: input.featureIds,
    });
    throw new Error(getEventMutationErrorMessage(error, 'No se pudo crear el evento.'));
  }

  revalidatePath('/admin/events');
  revalidatePath('/events');
  revalidatePath(`/events/${createdEventId}`);
  revalidatePath(`/payments/${createdEventId}`);
  revalidatePath('/');

  return { id: String(createdEventId) };
}

export async function updateEvent(id: string, input: EventUpsertInput) {
  const { adminSupabase, user } = await getAuthenticatedAdminContext('editar');
  const paymentMethodSelection = await resolveOwnedPaymentMethodSelection(
    adminSupabase,
    user.id,
    input.paymentMethodIds
  );

  if (paymentMethodSelection.ownedIds.length !== paymentMethodSelection.selectedIds.length) {
    throw new Error('Solo puedes usar formas de pago creadas por tu cuenta.');
  }

  const resolvedInput = await resolveEventRegistrationConfiguration(adminSupabase, input);
  validateEventFormInput({
    ...resolvedInput,
    paymentMethodIds: paymentMethodSelection.activeOwnedIds,
  });

  await assertCanManageEvent(adminSupabase, id, user);
  await assertValidOrganizerSelection(adminSupabase, input.organizerId);
  const canManageFeatured = isSuperAdmin(user as any);
  let isFeatured = false;

  if (canManageFeatured) {
    isFeatured = Boolean(input.isFeatured);
  } else {
    const { data: existingEvent, error: existingEventError } = await adminSupabase
      .from('event')
      .select('is_featured')
      .eq('id', id)
      .maybeSingle();

    if (existingEventError) throw new Error(existingEventError.message);
    isFeatured = Boolean(existingEvent?.is_featured);
  }

  let includePlaceTextColumn = true;
  let includeTeamModeColumns = true;
  let error: unknown = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await adminSupabase
      .from('event')
      .update(
        toUpdatePayload(resolvedInput, isFeatured, {
          includePlaceTextColumn,
          includeTeamModeColumns,
        })
      )
      .eq('id', id);

    error = result.error;
    if (!error) break;

    if (includePlaceTextColumn && isMissingPlaceTextColumnError(error)) {
      includePlaceTextColumn = false;
      log.warn('Event place_text column missing; retrying update without it', 'ADMIN_EVENTS', {
        eventId: id,
        userId: user.id,
      });
      continue;
    }

    if (includeTeamModeColumns && isMissingTeamModeColumnError(error)) {
      if (resolvedInput.registrationMode === 'team') {
        throw new Error(
          'La base de datos aún no tiene habilitado el nuevo formato Versus. Aplica las migraciones pendientes e inténtalo nuevamente.'
        );
      }
      includeTeamModeColumns = false;
      log.warn(
        'Event team-mode columns missing; retrying individual event update with legacy schema',
        'ADMIN_EVENTS',
        { eventId: id, userId: user.id }
      );
      continue;
    }

    break;
  }

  if (error) throw new Error(getEventMutationErrorMessage(error, 'No se pudo guardar el evento.'));

  await syncEventFeatures(adminSupabase, id, input.featureIds);
  await syncEventPaymentMethods(adminSupabase, id, paymentMethodSelection.ownedIds);

  try {
    await ensureGoogleWalletEventClass({
      eventId: id,
      eventTitle: input.title,
      eventStartTime: input.startTime,
      eventEndTime: input.endTime,
    });
  } catch (walletError) {
    log.warn('Could not provision Google Wallet class on event update', 'ADMIN_EVENTS', {
      eventId: id,
      error: walletError,
    });
  }

  revalidatePath('/admin/events');
  revalidatePath(`/admin/events/${id}/edit`);
  revalidatePath('/events');
  revalidatePath(`/events/${id}`);
  revalidatePath(`/payments/${id}`);
  revalidatePath('/');
}

export async function deleteEvent(id: string) {
  const { adminSupabase, user } = await getAuthenticatedAdminContext('eliminar');
  await assertCanManageEvent(adminSupabase, id, user);
  await clearEventRelations(adminSupabase, id);

  const { error } = await adminSupabase.from('event').delete().eq('id', id);
  if (error) throw new Error(error.message);

  revalidatePath('/admin/events');
  revalidatePath('/events');
  revalidatePath('/');
}

export async function setEventFeatured(id: string, isFeatured: boolean) {
  const { adminSupabase, user } = await getAuthenticatedAdminContext('gestionar');
  if (!isSuperAdmin(user as any)) {
    throw new Error('Solo superadmin puede gestionar partidos destacados.');
  }
  if (!id) throw new Error('Id de evento inválido.');

  const { error } = await adminSupabase.from('event').update({ is_featured: isFeatured }).eq('id', id);
  if (error) throw new Error(error.message);

  revalidatePath('/admin/events');
  revalidatePath('/events');
  revalidatePath(`/events/${id}`);
  revalidatePath('/');
}

export async function setEventPublished(id: string, isPublished: boolean) {
  const { adminSupabase, user } = await getAuthenticatedAdminContext('gestionar');
  if (!id) throw new Error('Id de evento inválido.');

  if (isPublished) {
    await assertEventCanBePublished(adminSupabase, id, user);
  } else {
    await assertCanManageEvent(adminSupabase, id, user);
  }

  const { error } = await adminSupabase.from('event').update({ is_published: isPublished }).eq('id', id);
  if (error) throw new Error(error.message);

  revalidatePath('/admin/events');
  revalidatePath(`/admin/events/${id}/edit`);
  revalidatePath('/events');
  revalidatePath(`/events/${id}`);
  revalidatePath(`/payments/${id}`);
  revalidatePath('/');
}

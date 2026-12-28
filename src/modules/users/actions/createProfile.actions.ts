'use server';

import { createProfile, updateProfileByUserId } from '@modules/users/api/profile.server';
import { getServerSupabase } from '@core/api/supabase.server';
import { getAdminSupabase } from '@core/api/supabase.admin';
import { log } from '@core/lib/logger';
import { createHash } from 'node:crypto';
import { validateInternationalPhone } from '@shared/lib/phone';
import { normalizePlayerHandle } from '@shared/lib/publicProfilePaths';
import { validateBirthDate } from '@modules/users/lib/eventProfileRequirements';
import {
  USERNAME_REQUIREMENTS_MESSAGE,
  validateUsername,
} from '@modules/users/lib/username';

export type CreateProfilePayload = {
  user: string;
  username: string;
  level_id: number | null;
  player_position: number[];
};

export type UpdateProfilePayload = {
  username: string;
  level_id: number;
  player_position: number[];
};

export type CompleteOnboardingProfilePayload = CreateProfilePayload & {
  phone: string;
  birth_date: string;
  signupVerifier?: string;
};

export type CompleteOnboardingProfileResult =
  | { ok: true }
  | {
      ok: false;
      code: 'USERNAME_TAKEN' | 'USERNAME_INVALID' | 'USER_NOT_READY' | 'TRANSIENT' | 'UNKNOWN';
      message: string;
    };

export async function createProfileAction(payload: CreateProfilePayload) {
  const usernameValidation = validateUsername(payload.username);
  if (usernameValidation.ok === false) {
    throw new Error(usernameValidation.message);
  }

  return createProfile({ ...payload, username: usernameValidation.value });
}

export async function updateProfileAction(userId: string, payload: UpdateProfilePayload) {
  const usernameValidation = validateUsername(payload.username);
  if (usernameValidation.ok === false) {
    throw new Error(usernameValidation.message);
  }

  return updateProfileByUserId(userId, { ...payload, username: usernameValidation.value });
}

function normalizeErrorMessage(error: unknown) {
  const maybeError = error as any;
  return [maybeError?.message, maybeError?.bodyText, typeof error === 'string' ? error : '']
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function isUserMissingError(message: string) {
  return (
    message.includes('404') ||
    message.includes('not found') ||
    message.includes('no se encontro el user') ||
    message.includes('no se encontro el usuario') ||
    message.includes('user not found') ||
    message.includes('usuario no encontrado')
  );
}

function isProfileUserFkError(message: string) {
  return message.includes('profile_user_fkey') || message.includes('foreign key constraint');
}

function isProfileUsernameConflictError(message: string) {
  return (
    message.includes('profile_username_key') ||
    message.includes('profile_public_handle_key') ||
    message.includes('username already exists') ||
    message.includes('username already taken') ||
    message.includes('username is already taken') ||
    message.includes('nombre de usuario ya esta en uso') ||
    message.includes('nombre de usuario ya existe') ||
    (message.includes('username') && message.includes('already exists')) ||
    (message.includes('username') && message.includes('already registered')) ||
    (message.includes('username') && message.includes('duplicat')) ||
    (message.includes('username') && message.includes('unique')) ||
    message.includes('profile_username_idx')
  );
}

function isProfileUsernameValidationError(message: string) {
  return (
    message.includes('username') &&
    (message.includes('shorter than or equal to 15') ||
      message.includes('longer than or equal to 3') ||
      message.includes('must be shorter') ||
      message.includes('must be longer') ||
      message.includes('space') ||
      message.includes('whitespace'))
  );
}

function isTransientProfileBackendError(message: string) {
  return (
    message.includes('timeout') ||
    message.includes('timed out') ||
    message.includes('tardo demasiado') ||
    message.includes('fetch failed') ||
    message.includes('network') ||
    message.includes('internal server error') ||
    message.includes('service unavailable') ||
    message.includes('bad gateway') ||
    message.includes('gateway timeout') ||
    message.includes(' 500') ||
    message.startsWith('500')
  );
}

// A signup awaiting email confirmation has no session. In that case, bind
// the request to the browser that began this signup, never to a user ID alone.
async function ownsSignup(userId: string, verifier?: string) {
  if (typeof userId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(userId)) return false;
  const client = await getServerSupabase();
  const { data: { user } } = await client.auth.getUser();
  if (user) return user.id === userId;
  if (typeof verifier !== 'string' || verifier.length !== 36) return false;

  const { data, error } = await getAdminSupabase().auth.admin.getUserById(userId);
  if (error || !data.user || data.user.email_confirmed_at) return false;
  const challenge = createHash('sha256').update(verifier).digest('hex');
  return data.user.user_metadata?.signup_challenge === challenge;
}

async function saveSignupProfile(payload: CompleteOnboardingProfilePayload) {
  const admin = getAdminSupabase();
  const { user, username, level_id, player_position, birth_date, phone } = payload;
  const { data: existing, error: lookupError } = await admin
    .from('profile').select('id').eq('user', user).maybeSingle();
  if (lookupError) throw lookupError;

  // A draft must not look complete to either the legacy username/level
  // check or the onboarding flags while the other writes are in progress.
  let profileId = existing?.id;
  if (!profileId) {
    const { data, error } = await admin.from('profile').insert({
      user, username, onboarding_step: 1, is_profile_complete: false,
    }).select('id').single();
    if (error) throw error;
    profileId = data.id;
  } else {
    const { error } = await admin.from('profile')
      .update({ username }).eq('id', profileId).eq('user', user);
    if (error) throw error;
  }

  const { error: positionsError } = await admin.from('profile_position')
    .upsert(player_position.map(position_id => ({ profile_id: profileId, position_id })), {
      onConflict: 'profile_id,position_id', ignoreDuplicates: true,
    });
  if (positionsError) throw positionsError;

  const { error: staleError } = await admin.from('profile_position')
    .delete().eq('profile_id', profileId).not('position_id', 'in', '(' + player_position.join(',') + ')');
  if (staleError) throw staleError;

  const { data, error: metadataError } = await admin.auth.admin.updateUserById(user, {
    user_metadata: { username, phone, birth_date, gender_identity_confirmed: true },
  });
  if (metadataError) throw metadataError;
  const saved = data.user?.user_metadata;
  if (saved?.phone !== phone || saved?.birth_date !== birth_date || saved?.username !== username) {
    throw new Error('Signup metadata not persisted');
  }

  const { error: completionError } = await admin.from('profile')
    .update({ level_id, onboarding_step: 2, is_profile_complete: true })
    .eq('id', profileId).eq('user', user).select('id').single();
  if (completionError) throw completionError;
}

export async function completeOnboardingProfileAction(
  payload: CompleteOnboardingProfilePayload
): Promise<CompleteOnboardingProfileResult> {
  try {
    const usernameValidation = validateUsername(payload.username);
    if (usernameValidation.ok === false) {
      return {
        ok: false,
        code: 'USERNAME_INVALID',
        message: usernameValidation.message,
      };
    }

    const phoneValidation = validateInternationalPhone(payload.phone);
    if (!phoneValidation.isValid) {
      return {
        ok: false,
        code: 'UNKNOWN',
        message: 'Ingresa un celular válido.',
      };
    }

    const birthDateValidation = validateBirthDate(payload.birth_date);
    if (birthDateValidation.ok === false) {
      return {
        ok: false,
        code: 'UNKNOWN',
        message: birthDateValidation.message,
      };
    }

    const positionIds = Array.from(new Set(payload.player_position.map(Number)));
    const levelId = Number(payload.level_id);
    if (!Number.isSafeInteger(levelId) || levelId < 1 || !positionIds.length ||
        positionIds.some(id => !Number.isSafeInteger(id) || id < 1)) {
      return { ok: false, code: 'UNKNOWN', message: 'Revisa tu nivel y posiciones.' };
    }
    if (!(await ownsSignup(payload.user, payload.signupVerifier))) {
      return { ok: false, code: 'USER_NOT_READY', message: 'Confirma tu correo e inicia sesión para continuar.' };
    }

    await saveSignupProfile({
      user: payload.user,
      username: usernameValidation.value,
      phone: phoneValidation.e164,
      birth_date: birthDateValidation.value,
      level_id: levelId,
      player_position: positionIds,
    });

    return { ok: true };
  } catch (error: any) {
    const message = normalizeErrorMessage(error);
    log.warn('Complete onboarding profile action failed', 'SIGNUP', {
      userId: payload.user,
      reason: message,
    });

    if (isProfileUsernameConflictError(message)) {
      return {
        ok: false,
        code: 'USERNAME_TAKEN',
        message: 'El nombre de usuario ya está en uso, elige otro.',
      };
    }

    if (isProfileUsernameValidationError(message)) {
      return {
        ok: false,
        code: 'USERNAME_INVALID',
        message: USERNAME_REQUIREMENTS_MESSAGE,
      };
    }

    if (isProfileUserFkError(message) || isUserMissingError(message)) {
      return {
        ok: false,
        code: 'USER_NOT_READY',
        message: 'No pudimos completar tu perfil ahora. Puedes terminarlo cuando inicies sesión.',
      };
    }

    if (isTransientProfileBackendError(message)) {
      return {
        ok: false,
        code: 'TRANSIENT',
        message: 'No pudimos completar tu perfil ahora. Intenta nuevamente en unos segundos.',
      };
    }

    return {
      ok: false,
      code: 'UNKNOWN',
      message: 'No se pudo crear el perfil.',
    };
  }
}

export async function checkUsernameAvailabilityAction(
  username: string | null | undefined,
  currentUserId?: string
) {
  try {
    const usernameValidation = validateUsername(username);
    if (usernameValidation.ok === false) {
      return {
        available: false,
        reason: 'invalid' as const,
        message: usernameValidation.message,
      };
    }
    const normalizedUsername = usernameValidation.value;

    let matchingUserId: string | null | undefined;
    let lookupError: string | null = null;

    try {
      // This server action returns only availability. Use service_role so RLS
      // does not hide an incomplete profile and incorrectly report a taken
      // username as available.
      const adminSupabase = getAdminSupabase();
      const { data, error } = await adminSupabase
        .from('profile')
        .select('user')
        .eq('public_handle', normalizePlayerHandle(normalizedUsername))
        .limit(1);

      if (error) {
        lookupError = error.message;
      } else {
        matchingUserId = data?.[0]?.user ?? null;
      }
    } catch (error: any) {
      lookupError = String(error?.message || error || 'Unknown admin Supabase error');
      log.warn('Username lookup crashed via admin Supabase client', 'SIGNUP', {
        username: normalizedUsername,
        error: lookupError,
      });
    }

    if (matchingUserId === undefined) {
      return {
        available: false,
        reason: 'error' as const,
        message: lookupError || 'No se pudo validar el nombre de usuario.',
      };
    }

    const isSameUser = Boolean(currentUserId) && matchingUserId === currentUserId;

    return {
      available: !matchingUserId || isSameUser,
      reason: 'ok' as const,
    };
  } catch (error: any) {
    const message = String(error?.message || error || 'Unexpected username lookup error');
    log.warn('Username lookup action failed unexpectedly', 'SIGNUP', {
      username: String(username ?? ''),
      error: message,
    });
    return {
      available: false,
      reason: 'error' as const,
      message: 'No se pudo validar el nombre de usuario.',
    };
  }
}

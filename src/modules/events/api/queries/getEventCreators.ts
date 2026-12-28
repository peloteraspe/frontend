import 'server-only';

import { unstable_cache } from 'next/cache';
import { getAdminSupabase } from '@core/api/supabase.admin';
import { log } from '@core/lib/logger';
import type { EventCreator } from '@modules/events/model/types';
import { resolveAvatarUrl } from '@shared/lib/playerAvatar';

const getCreatorAvatar = unstable_cache(
  async (userId: string) => {
    const { data, error } = await getAdminSupabase().auth.admin.getUserById(userId);
    if (error) throw error;
    return resolveAvatarUrl(data.user?.user_metadata);
  },
  ['event-creator-avatar'],
  { revalidate: 300 }
);

export async function getEventCreators(userIds: (string | null)[]) {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  const creators = new Map<string, EventCreator>();
  if (!ids.length) return creators;

  try {
    const { data, error } = await getAdminSupabase()
      .from('profile')
      .select('user,username')
      .in('user', ids)
      .or('is_profile_complete.eq.true,onboarding_step.gte.2');
    if (error) throw error;

    await Promise.all(
      data.map(async (profile) => {
        const username = profile.username?.trim();
        if (!username) return;
        const avatarUrl = await getCreatorAvatar(profile.user).catch(() => null);
        creators.set(profile.user, { username, avatarUrl });
      })
    );
  } catch (error) {
    log.warn('Could not load public event creators', 'EVENTS', { error });
  }

  return creators;
}

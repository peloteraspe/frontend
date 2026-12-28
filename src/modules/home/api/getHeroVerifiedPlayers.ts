import 'server-only';

import { unstable_cache } from 'next/cache';
import { connection } from 'next/server';
import { getAdminSupabase } from '@core/api/supabase.admin';
import { log } from '@core/lib/logger';
import {
  profileInitials,
  sampleHeroPlayers,
  type HeroVerifiedPlayer,
} from '@modules/home/model/heroVerifiedPlayer';

export type HeroCommunitySnapshot = {
  registeredPlayersCount: number;
  verifiedPlayers: HeroVerifiedPlayer[];
};

const HERO_PLAYER_CACHE_SECONDS = 30 * 60;

function resolveAvatarUrl(metadata: Record<string, unknown>) {
  const candidates = [
    metadata.avatar,
    metadata.avatar_url,
    metadata.picture,
    metadata.photoURL,
    metadata.profile_image_url,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }

  return null;
}

async function loadHeroVerifiedPlayers(): Promise<HeroCommunitySnapshot> {
  const adminSupabase = getAdminSupabase();
  const verifiedAvatars = new Map<string, string | null>();
  let registeredPlayersCount = 0;
  const perPage = 200;

  for (let page = 1; ; page++) {
    const { data, error } = await adminSupabase.auth.admin.listUsers({ page, perPage });
    if (error) throw error;

    registeredPlayersCount += data.users.length;
    for (const user of data.users) {
      if (user.email_confirmed_at || user.last_sign_in_at) {
        verifiedAvatars.set(user.id, resolveAvatarUrl(user.user_metadata ?? {}));
      }
    }
    if (data.users.length < perPage) break;
  }

  // Page through published profiles instead of putting every auth UUID in a single URL.
  const verifiedPlayers: HeroVerifiedPlayer[] = [];
  for (let offset = 0; verifiedAvatars.size > 0; offset += perPage) {
    const { data, error } = await adminSupabase
      .from('profile')
      .select('user,username')
      .or('is_profile_complete.eq.true,onboarding_step.gte.2')
      .not('username', 'is', null)
      .order('id')
      .range(offset, offset + perPage - 1);
    if (error) throw error;

    for (const profile of data) {
      const profileHandle = profile.username?.trim();
      if (!profileHandle || !verifiedAvatars.has(profile.user)) continue;
      verifiedPlayers.push({
        profileHandle,
        avatarUrl: verifiedAvatars.get(profile.user) ?? null,
        initials: profileInitials(profileHandle),
      });
      verifiedAvatars.delete(profile.user);
    }
    if (data.length < perPage) break;
  }

  return { registeredPlayersCount, verifiedPlayers };
}

const getHeroVerifiedPlayersCached = unstable_cache(
  loadHeroVerifiedPlayers,
  ['home-hero-verified-players-v3'],
  { revalidate: HERO_PLAYER_CACHE_SECONDS }
);

export async function getHeroCommunitySnapshot(): Promise<HeroCommunitySnapshot> {
  // Only the pool is cached. Each page request gets its own sample.
  await connection();
  try {
    const { registeredPlayersCount, verifiedPlayers } = await getHeroVerifiedPlayersCached();
    return { registeredPlayersCount, verifiedPlayers: sampleHeroPlayers(verifiedPlayers) };
  } catch (error) {
    log.warn('Could not load verified players for home hero', 'HOME_HERO', { error });
    return { registeredPlayersCount: 0, verifiedPlayers: [] };
  }
}

export async function getHeroVerifiedPlayers() {
  const snapshot = await getHeroCommunitySnapshot();
  return snapshot.verifiedPlayers;
}

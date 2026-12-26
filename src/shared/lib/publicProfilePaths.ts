function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function normalizePublicHandle(value: string) {
  return safeDecode(String(value || ''))
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
}

export function buildPublicTeamPath(slug: string) {
  const normalizedSlug = normalizePublicHandle(slug);
  return `/equipo/@${encodeURIComponent(normalizedSlug)}`;
}

export function buildPublicPlayerPath(username: string) {
  const normalizedUsername = normalizePublicHandle(username);
  return `/jugadora/@${encodeURIComponent(normalizedUsername)}`;
}

export function getPublishedPlayerPath(profile: {
  username?: string | null;
  is_profile_complete?: boolean | null;
  onboarding_step?: number | null;
} | null) {
  if (!profile?.username?.trim()) return null;
  return profile.is_profile_complete || (profile.onboarding_step ?? 0) >= 2
    ? buildPublicPlayerPath(profile.username)
    : null;
}

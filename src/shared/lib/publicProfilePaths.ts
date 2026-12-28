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

// Mirrors profile.public_handle. Keep punctuation and accents in existing usernames.
export function normalizePlayerHandle(username: string) {
  return username.trim().replace(/^@+/, '').replace(/\s+/g, '-').toLowerCase();
}

export function buildPublicPlayerPath(username: string) {
  const normalizedUsername = normalizePlayerHandle(username);
  return `/jugadora/@${encodeURIComponent(normalizedUsername)}`;
}

export function legacyPlayerRedirect(pathname: string) {
  const match = /^\/jugadora\/([^/]+)$/.exec(pathname);
  if (!match) return null;
  const username = safeDecode(match[1]);
  return /\s/.test(username) ? buildPublicPlayerPath(username) : null;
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

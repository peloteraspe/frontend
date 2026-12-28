const NON_ALPHANUMERIC = new RegExp('[^\\p{L}\\p{N}]', 'gu');

export function profileInitials(username: string) {
  const letters = username.normalize('NFC').replace(NON_ALPHANUMERIC, '');
  return Array.from(letters).slice(0, 2).join('').toLocaleUpperCase('es') || 'PL';
}

export function resolveAvatarUrl(metadata: Record<string, unknown> | null | undefined) {
  const candidates = [
    metadata?.avatar,
    metadata?.avatar_url,
    metadata?.picture,
    metadata?.photoURL,
    metadata?.profile_image_url,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }

  return null;
}

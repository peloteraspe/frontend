export type HeroVerifiedPlayer = {
  profileHandle: string;
  avatarUrl: string | null;
  initials: string;
};

export const OUTER_NODE_COUNT = 52;
export const INNER_NODE_COUNT = 18;

const NON_ALPHANUMERIC = new RegExp('[^\\p{L}\\p{N}]', 'gu');

export function profileInitials(username: string) {
  const letters = username.normalize('NFC').replace(NON_ALPHANUMERIC, '');
  return Array.from(letters).slice(0, 2).join('').toLocaleUpperCase('es') || 'PL';
}

export function sampleHeroPlayers(players: readonly HeroVerifiedPlayer[]) {
  // Shuffle just the slots we can render, without changing the cached pool.
  const pool = [...players];
  const count = Math.min(pool.length, OUTER_NODE_COUNT + INNER_NODE_COUNT);
  for (let index = 0; index < count; index++) {
    const swap = index + Math.floor(Math.random() * (pool.length - index));
    [pool[index], pool[swap]] = [pool[swap], pool[index]];
  }
  return pool.slice(0, count);
}

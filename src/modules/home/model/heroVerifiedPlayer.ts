export type HeroVerifiedPlayer = {
  profileHandle: string;
  avatarUrl: string | null;
  initials: string;
};

export const OUTER_NODE_COUNT = 52;
export const INNER_NODE_COUNT = 18;

export { profileInitials } from '@shared/lib/playerAvatar';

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

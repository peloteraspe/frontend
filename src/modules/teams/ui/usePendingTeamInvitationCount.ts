'use client';

import { useCallback, useSyncExternalStore } from 'react';

export const TEAM_INVITATIONS_CHANGED_EVENT = 'peloteras:team-invitations-changed';

let currentCount = 0;
let requestInFlight: Promise<void> | null = null;
let refreshQueued = false;
let activeUserId: string | null = null;
let generation = 0;
const subscribers = new Set<() => void>();

function publish() {
  subscribers.forEach((subscriber) => subscriber());
}

async function loadCount() {
  if (!activeUserId || subscribers.size === 0) return;
  if (requestInFlight) return requestInFlight;
  const requestGeneration = generation;

  requestInFlight = (async () => {
    try {
      const response = await fetch('/api/team-invitations/pending-count', {
        cache: 'no-store',
      });
      if (requestGeneration !== generation) return;
      if (response.status === 401) {
        currentCount = 0;
        publish();
        return;
      }
      if (!response.ok) return;
      const payload = (await response.json()) as { count?: number };
      if (requestGeneration !== generation) return;
      const nextCount = Math.max(0, Number(payload.count) || 0);
      if (nextCount !== currentCount) {
        currentCount = nextCount;
        publish();
      }
    } catch {
      // The navigation remains usable if the non-critical badge request fails.
    } finally {
      if (requestGeneration !== generation) return;
      requestInFlight = null;
      if (refreshQueued) {
        refreshQueued = false;
        void loadCount();
      }
    }
  })();

  return requestInFlight;
}

function refreshCount() {
  if (requestInFlight) {
    refreshQueued = true;
    return;
  }

  void loadCount();
}

function subscribe(callback: () => void, userId: string | null) {
  if (!userId) return () => {};
  if (activeUserId !== userId) {
    generation += 1;
    activeUserId = userId;
    currentCount = 0;
    requestInFlight = null;
    refreshQueued = false;
  }
  subscribers.add(callback);

  if (subscribers.size === 1) {
    window.addEventListener(TEAM_INVITATIONS_CHANGED_EVENT, refreshCount);
    window.addEventListener('focus', refreshCount);
  }
  void loadCount();

  return () => {
    subscribers.delete(callback);
    if (subscribers.size === 0) {
      generation += 1;
      activeUserId = null;
      currentCount = 0;
      requestInFlight = null;
      refreshQueued = false;
      window.removeEventListener(TEAM_INVITATIONS_CHANGED_EVENT, refreshCount);
      window.removeEventListener('focus', refreshCount);
    }
  };
}

function getServerSnapshot() {
  return 0;
}

export function notifyTeamInvitationsChanged() {
  window.dispatchEvent(new Event(TEAM_INVITATIONS_CHANGED_EVENT));
}

export function usePendingTeamInvitationCount(userId: string | null) {
  const subscribeForUser = useCallback((callback: () => void) => subscribe(callback, userId), [userId]);
  const getSnapshot = useCallback(() => userId && userId === activeUserId ? currentCount : 0, [userId]);
  return useSyncExternalStore(subscribeForUser, getSnapshot, getServerSnapshot);
}

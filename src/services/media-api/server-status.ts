import { useSyncExternalStore } from 'react';
import { reportServer } from '../../features/player/shared-health';

/**
 * Tracks whether the LauraTV server is slow to answer (Render's free tier sleeps when idle and
 * takes ~30s to wake). Any request that takes longer than WAKING_AFTER_MS flips `waking` on, so the
 * app can say so instead of showing an empty screen.
 */
export type ServerStatus = { waking: boolean; offline: boolean };

const WAKING_AFTER_MS = 4000;
let state: ServerStatus = { waking: false, offline: false };
let slowCount = 0;
const listeners = new Set<() => void>();

const emit = (next: Partial<ServerStatus>) => {
  const merged = { ...state, ...next };
  if (merged.waking === state.waking && merged.offline === state.offline) return;
  state = merged;
  listeners.forEach((l) => l());
};

/** Wrap a server request. Safe to nest and to run concurrently. */
export async function trackServerRequest<T>(run: () => Promise<T>): Promise<T> {
  let counted = false;
  const timer = setTimeout(() => {
    counted = true;
    slowCount += 1;
    emit({ waking: true });
    reportServer('ibrax-api', false); // LauraAdmin sees the media server was slow to answer
  }, WAKING_AFTER_MS);
  try {
    const result = await run();
    emit({ offline: false });
    return result;
  } catch (error) {
    // fetch() rejects with a TypeError when there is no network at all.
    if (error instanceof TypeError) emit({ offline: true });
    throw error;
  } finally {
    clearTimeout(timer);
    if (counted) {
      slowCount = Math.max(0, slowCount - 1);
      if (slowCount === 0) emit({ waking: false });
    }
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useServerStatus = (): ServerStatus => useSyncExternalStore(subscribe, () => state, () => state);

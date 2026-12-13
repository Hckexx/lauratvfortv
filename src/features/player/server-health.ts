import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ProviderId } from '../../types/provider';

const KEY = '@laura_tv:server_health_v1';
const FAILURE_DECAY_MS = 1000 * 60 * 30; // 30 min cooldown before retrying a previously failing server

export type ServerHealthStatus = 'fast' | 'good' | 'slow' | 'unstable' | 'unknown';

export type ServerHealthRecord = {
  avgMs: number;
  lastMs: number;
  successes: number;
  failures: number;
  consecutiveFailures: number;
  lastErrorAt?: number;
  lastSuccessAt?: number;
};

export type ServerHealthMap = Partial<Record<ProviderId, ServerHealthRecord>>;

let map: ServerHealthMap = {};
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

async function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        map = parsed as ServerHealthMap;
        emit();
      }
    }
  } catch {
    // ignore corrupted cache
  }
}

function save() {
  void AsyncStorage.setItem(KEY, JSON.stringify(map)).catch(() => {});
}

export function recordServerSuccess(id: ProviderId, elapsedMs: number) {
  const clamped = Math.max(80, Math.min(25000, Math.round(elapsedMs)));
  const prev = map[id];
  const successes = (prev?.successes ?? 0) + 1;
  const avgMs = prev?.avgMs ? Math.round(prev.avgMs * 0.65 + clamped * 0.35) : clamped;
  map = {
    ...map,
    [id]: {
      avgMs,
      lastMs: clamped,
      successes,
      failures: prev?.failures ?? 0,
      consecutiveFailures: 0,
      lastErrorAt: prev?.lastErrorAt,
      lastSuccessAt: Date.now(),
    },
  };
  emit();
  save();
}

export function recordServerFailure(id: ProviderId) {
  const prev = map[id];
  map = {
    ...map,
    [id]: {
      avgMs: prev?.avgMs ?? 0,
      lastMs: prev?.lastMs ?? 0,
      successes: prev?.successes ?? 0,
      failures: (prev?.failures ?? 0) + 1,
      consecutiveFailures: (prev?.consecutiveFailures ?? 0) + 1,
      lastErrorAt: Date.now(),
      lastSuccessAt: prev?.lastSuccessAt,
    },
  };
  emit();
  save();
}

export function resetServerHealth() {
  map = {};
  emit();
  void AsyncStorage.removeItem(KEY).catch(() => {});
}

export function getServerHealthStatus(rec?: ServerHealthRecord): {
  status: ServerHealthStatus;
  label: string;
  latencyLabel: string;
  demoted: boolean;
} {
  if (!rec) {
    return { status: 'unknown', label: 'Ready', latencyLabel: '', demoted: false };
  }
  const recentFail =
    rec.consecutiveFailures >= 1 &&
    rec.lastErrorAt !== undefined &&
    Date.now() - rec.lastErrorAt < FAILURE_DECAY_MS;

  if (recentFail && rec.consecutiveFailures >= 2) {
    return { status: 'unstable', label: 'Unstable', latencyLabel: 'Failing', demoted: true };
  }
  if (recentFail) {
    return {
      status: 'slow',
      label: 'Degraded',
      latencyLabel: rec.avgMs ? `${(rec.avgMs / 1000).toFixed(1)}s` : 'Retry',
      demoted: true,
    };
  }
  if (rec.avgMs > 0) {
    const msStr = rec.avgMs < 1000 ? `${rec.avgMs}ms` : `${(rec.avgMs / 1000).toFixed(1)}s`;
    if (rec.avgMs <= 1600) return { status: 'fast', label: 'Fast', latencyLabel: msStr, demoted: false };
    if (rec.avgMs <= 4000) return { status: 'good', label: 'Good', latencyLabel: msStr, demoted: false };
    return { status: 'slow', label: 'Slow', latencyLabel: msStr, demoted: false };
  }
  return { status: 'unknown', label: 'Ready', latencyLabel: '', demoted: false };
}

/**
 * Automatically pushes recently failing servers to the bottom while keeping healthy servers
 * in their configured order (tie-broken lightly when a server is markedly faster).
 */
export function sortProvidersByHealth<T extends { id: ProviderId }>(
  list: readonly T[],
  health: ServerHealthMap = map,
): T[] {
  const indexed = list.map((item, idx) => {
    const rec = health[item.id];
    const info = getServerHealthStatus(rec);
    const penalty = info.status === 'unstable' ? 2 : info.demoted ? 1 : 0;
    return { item, idx, penalty };
  });
  indexed.sort((a, b) => {
    if (a.penalty !== b.penalty) return a.penalty - b.penalty;
    return a.idx - b.idx;
  });
  return indexed.map((x) => x.item);
}

export function useServerHealth(): ServerHealthMap {
  React.useEffect(() => {
    void ensureLoaded();
  }, []);
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => map,
  );
}

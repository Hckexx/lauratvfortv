import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabaseHeaders } from '../../utils/supabase-headers';
import { SYNC_PLATFORM, syncEnv } from '../sync/sync-env';
import { deviceId } from '../sync/sync-service';

/**
 * Shared server health. Every LauraTV app tells the database "this server loaded in 900 ms" or "this server failed",
 * and everyone reads the summary of the last few hours. A server that is failing for several people at once is moved
 * to the end of the list for everyone, until it recovers. Only the server name, result, load time and a random install id are sent.
 */

const CACHE_KEY = '@laura_health_v1';
const AUTO_KEY = '@laura_autoswitch_v1';

type Row = { server: string; total: number; devices: number; ok_rate: number; p50_ms: number | null };
let summary: Record<string, Row> = {};

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T | null> {
  const { url, key } = syncEnv();
  if (!url || !key) return null;
  try {
    const res = await fetch(`${new URL(url).origin}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: supabaseHeaders(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

async function refresh() {
  const rows = await rpc<Row[]>('health_summary', { p_hours: 6 });
  if (!Array.isArray(rows)) return;
  summary = Object.fromEntries(rows.map((r) => [r.server, r]));
  void AsyncStorage.setItem(CACHE_KEY, JSON.stringify(summary)).catch(() => {});
}

/** Start once at app launch: loads the last summary, then refreshes it every 10 minutes. */
export function startHealth(): () => void {
  void AsyncStorage.getItem(CACHE_KEY)
    .then((raw) => {
      if (raw && !Object.keys(summary).length) summary = JSON.parse(raw);
    })
    .catch(() => {})
    .finally(() => void refresh());
  const t = setInterval(() => void refresh(), 10 * 60_000);
  return () => clearInterval(t);
}

/** Failing for several people right now: enough reports, from several devices, and mostly failures. */
export const isServerUnhealthy = (id: string): boolean => {
  const r = summary[id];
  return !!r && r.total >= 6 && r.devices >= 3 && Number(r.ok_rate) < 0.4;
};

/** Healthy servers first (their order is kept), failing ones last. Never empties the list. */
export function orderByHealth<T extends { id: string }>(list: T[]): T[] {
  const good = list.filter((p) => !isServerUnhealthy(p.id));
  const bad = list.filter((p) => isServerUnhealthy(p.id));
  return good.length ? [...good, ...bad] : list;
}

const lastReport = new Map<string, number>();
/** Fire and forget. At most one report per server per minute from this device. */
export function reportServer(id: string, ok: boolean, ms?: number) {
  const k = `${id}:${ok}`;
  const now = Date.now();
  if ((lastReport.get(k) ?? 0) > now - 60_000) return;
  lastReport.set(k, now);
  void deviceId().then((d) =>
    rpc('health_report', { p_device: d, p_platform: SYNC_PLATFORM, p_server: id, p_ok: ok, p_ms: ok && ms ? Math.round(ms) : null }),
  );
}

// ---- "Switch servers automatically when one fails" (the person's own switch)
let autoSwitch = true;
let autoLoaded = false;
const autoListeners = new Set<() => void>();
async function loadAuto() {
  if (autoLoaded) return;
  autoLoaded = true;
  try {
    if ((await AsyncStorage.getItem(AUTO_KEY)) === '0') {
      autoSwitch = false;
      autoListeners.forEach((l) => l());
    }
  } catch {
    // default: on
  }
}
export const getAutoSwitch = () => autoSwitch;
export async function setAutoSwitch(next: boolean) {
  autoSwitch = next;
  autoListeners.forEach((l) => l());
  try {
    await AsyncStorage.setItem(AUTO_KEY, next ? '1' : '0');
  } catch {
    // ignore
  }
}
export function useAutoSwitch(): boolean {
  React.useEffect(() => {
    void loadAuto();
  }, []);
  return React.useSyncExternalStore(
    (l) => {
      autoListeners.add(l);
      return () => {
        autoListeners.delete(l);
      };
    },
    () => autoSwitch,
  );
}

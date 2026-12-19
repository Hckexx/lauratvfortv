import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabaseHeaders } from '../../utils/supabase-headers';

/**
 * Settings the owner controls from LauraAdmin (table `app_config`, rows `app` and `global`).
 * Always fail-safe: if anything is missing or unreachable, the app uses what it already knows or its defaults.
 */
export type RemoteConfig = {
  providers: { order: string[]; disabled: string[] };
  adblock: { enabled: boolean; hosts: string[]; selectors: string[] };
};

export const DEFAULT_REMOTE_CONFIG: RemoteConfig = {
  providers: { order: [], disabled: [] },
  adblock: { enabled: true, hosts: [], selectors: [] },
};

const URL_BASE = (
  import.meta.env.VITE_RELEASES_SUPABASE_URL ||
  import.meta.env.EXPO_PUBLIC_RELEASES_SUPABASE_URL
)?.trim();
const ANON_KEY = (
  import.meta.env.VITE_RELEASES_SUPABASE_ANON_KEY ||
  import.meta.env.EXPO_PUBLIC_RELEASES_SUPABASE_ANON_KEY
)?.trim();
const CACHE_KEY = '@laura_tv:remote_config';

let current: RemoteConfig = DEFAULT_REMOTE_CONFIG;
const listeners = new Set<() => void>();

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

export function parseRemoteConfig(raw: unknown): RemoteConfig {
  const row = (raw && typeof raw === 'object' ? raw : {}) as {
    providers?: { order?: unknown; disabled?: unknown };
    adblock?: { enabled?: unknown; hosts?: unknown; selectors?: unknown };
  };
  return {
    providers: { order: strings(row.providers?.order), disabled: strings(row.providers?.disabled) },
    adblock: {
      enabled: row.adblock?.enabled !== false,
      hosts: strings(row.adblock?.hosts),
      selectors: strings(row.adblock?.selectors),
    },
  };
}

function publish(next: RemoteConfig) {
  current = next;
  listeners.forEach((l) => l());
}

export const getRemoteConfig = () => current;

/** Loads the last known config instantly, then refreshes from Supabase (4 s limit). Never throws. */
export async function refreshRemoteConfig(): Promise<void> {
  try {
    const cached = await AsyncStorage.getItem(CACHE_KEY);
    if (cached && current === DEFAULT_REMOTE_CONFIG) publish(parseRemoteConfig(JSON.parse(cached)));
  } catch { /* ignore */ }

  if (!URL_BASE || !ANON_KEY) return;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const origin = new URL(URL_BASE).origin;
    const res = await fetch(`${origin}/rest/v1/app_config?select=key,value&key=in.(app,tv)`, {
      headers: supabaseHeaders(ANON_KEY, { Accept: 'application/json' }),
      signal: ctrl.signal,
    });
    if (!res.ok) return; // table not created yet, or a hiccup: keep what we have
    const rows = (await res.json()) as { key: string; value: unknown }[];
    const appRow = Array.isArray(rows) ? rows.find((r) => r.key === 'app') : undefined;
    const tvRow = Array.isArray(rows) ? rows.find((r) => r.key === 'tv') : undefined;
    // The TV has its own player list (row "tv"); until the owner sets one, it follows the phone app's list.
    const tvProv = (tvRow?.value as { providers?: { order?: unknown[]; disabled?: unknown[] } } | undefined)?.providers;
    const tvHasList = !!tvProv && ((tvProv.order?.length ?? 0) > 0 || (tvProv.disabled?.length ?? 0) > 0);
    const merged = {
      ...((appRow?.value as Record<string, unknown>) ?? {}),
      ...(tvHasList ? { providers: tvProv } : {}),
    };
    publish(parseRemoteConfig(merged));
    try { await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(merged)); } catch { /* ignore */ }
  } catch {
    /* offline or timed out */
  } finally {
    clearTimeout(timer);
  }
}

export function useRemoteConfig(): RemoteConfig {
  return React.useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    getRemoteConfig,
  );
}

/**
 * Applies the owner's order and on/off list. Unknown ids are ignored, unlisted servers keep their place after
 * the ordered ones, and at least one server always stays so playback can never be switched off by accident.
 */
export function applyProviderConfig<T extends { id: string }>(list: readonly T[], cfg: RemoteConfig): T[] {
  const { order, disabled } = cfg.providers;
  const rank = (id: string) => { const i = order.indexOf(id); return i === -1 ? order.length + list.findIndex((p) => p.id === id) : i; };
  const sorted = [...list].sort((a, b) => rank(a.id) - rank(b.id));
  const enabled = sorted.filter((p) => !disabled.includes(p.id));
  return enabled.length ? enabled : sorted;
}

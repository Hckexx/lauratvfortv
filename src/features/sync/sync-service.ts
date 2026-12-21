import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabaseHeaders } from '../../utils/supabase-headers';
import { providers } from '../../services/media-api/providers';
import { CONTINUE_WATCHING_KEY } from '../progress/storage';
import { WATCHLIST_KEY } from '../../services/storage/watchlist';
import { syncEnv } from './sync-env';
import { syncHooks } from './sync-hooks';

/**
 * Sync code: no account. One device makes a 12-character code, the others enter it, and Continue Watching and
 * My List are kept the same everywhere. Newest change wins; removals travel as small "deleted" notes.
 * Only titles, posters and positions are sent, together with the code. Nothing else about you.
 */

const STATE_KEY = '@laura_sync_v1';
const DEVICE_KEY = 'lauratv.presence.deviceId';
const MAX_CW = 30;

type Kind = 'cw' | 'list';
type Remote = { kind: Kind; key: string; data: any; deleted: boolean; updated: number };
type Stored = { code?: string; cursor?: string | null; pushedAt?: number; tombstones: Record<string, number>; lastSyncAt?: number };
export type SyncStatus = 'off' | 'idle' | 'syncing' | 'ok' | 'error';
export type SyncView = { code: string | null; status: SyncStatus; lastSyncAt: number | null; message: string };

let stored: Stored = { tombstones: {} };
let loaded = false;
let status: SyncStatus = 'off';
let message = '';
let view: SyncView = { code: null, status: 'off', lastSyncAt: null, message: '' };
const listeners = new Set<() => void>();
const appliedListeners = new Set<() => void>();
let running: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

export const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

export async function deviceId(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(DEVICE_KEY);
    if (existing) return existing;
    const id = uuid();
    await AsyncStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return uuid();
  }
}

const emit = () => {
  view = { code: stored.code ?? null, status, lastSyncAt: stored.lastSyncAt ?? null, message };
  listeners.forEach((l) => l());
};
const setStatus = (s: SyncStatus, m = '') => {
  status = s;
  message = m;
  emit();
};
const save = () => void AsyncStorage.setItem(STATE_KEY, JSON.stringify(stored)).catch(() => {});

async function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(STATE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Stored>;
      stored = { tombstones: {}, ...p, tombstones: p.tombstones && typeof p.tombstones === 'object' ? p.tombstones : {} };
    }
  } catch {
    // start fresh
  }
  status = stored.code ? 'idle' : 'off';
  emit();
}

export const formatSyncCode = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-');
export const cleanSyncCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, '');

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { url, key } = syncEnv();
  if (!url || !key) throw new Error('Sync is not set up in this build.');
  const res = await fetch(`${new URL(url).origin}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: supabaseHeaders(key, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Server said ${res.status}`);
  return (await res.json()) as T;
}

const readJson = async <T,>(key: string): Promise<T[]> => {
  try {
    const raw = await AsyncStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
};

type Cw = { mediaId: number; mediaType: 'movie' | 'tv' | 'mal'; title: string; posterPath: string | null; providerId: string; updatedAt: number } & Record<string, unknown>;
type ListItem = { id: number; mediaType: 'movie' | 'tv' | 'mal'; title: string; posterPath?: string | null; addedAt?: string } & Record<string, unknown>;
const cwKey = (r: { mediaType: string; mediaId: number }) => `${r.mediaType}:${r.mediaId}`;
const listKey = (r: { mediaType: string; id: number }) => `${r.mediaType}:${r.id}`;
const listTime = (r: ListItem) => (r.addedAt ? Date.parse(r.addedAt) || 0 : 0);
const okType = (t: unknown) => t === 'movie' || t === 'tv' || t === 'mal';

async function applyRemote(items: Remote[]): Promise<boolean> {
  if (!items.length) return false;
  let cw = await readJson<Cw>(CONTINUE_WATCHING_KEY);
  let list = await readJson<ListItem>(WATCHLIST_KEY);
  const knownProviders = new Set<string>(providers.map((p) => p.id));
  const fallbackProvider = providers[0]?.id;
  let changed = false;

  for (const it of items) {
    const tomb = stored.tombstones[`${it.kind}:${it.key}`];
    if (tomb !== undefined && tomb >= it.updated) continue; // deleted here after that change
    if (it.kind === 'cw') {
      const existing = cw.find((r) => cwKey(r) === it.key);
      if (it.deleted) {
        if (existing && existing.updatedAt <= it.updated) {
          cw = cw.filter((r) => cwKey(r) !== it.key);
          changed = true;
        }
        continue;
      }
      const d = it.data;
      if (!d || typeof d.mediaId !== 'number' || !okType(d.mediaType) || typeof d.title !== 'string') continue;
      if (existing && existing.updatedAt >= it.updated) continue;
      const rec: Cw = { ...d, updatedAt: it.updated, providerId: knownProviders.has(d.providerId) ? d.providerId : fallbackProvider };
      cw = [rec, ...cw.filter((r) => cwKey(r) !== it.key)];
      changed = true;
    } else {
      const existing = list.find((r) => listKey(r) === it.key);
      if (it.deleted) {
        if (existing && listTime(existing) <= it.updated) {
          list = list.filter((r) => listKey(r) !== it.key);
          changed = true;
        }
        continue;
      }
      const d = it.data;
      if (!d || typeof d.id !== 'number' || !okType(d.mediaType) || typeof d.title !== 'string') continue;
      if (existing) continue;
      list = [{ ...d, addedAt: d.addedAt ?? new Date(it.updated).toISOString() }, ...list];
      changed = true;
    }
  }
  if (!changed) return false;
  cw = cw.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_CW);
  await AsyncStorage.setItem(CONTINUE_WATCHING_KEY, JSON.stringify(cw));
  await AsyncStorage.setItem(WATCHLIST_KEY, JSON.stringify(list));
  return true;
}

async function localChanges(): Promise<Remote[]> {
  const since = stored.pushedAt ?? 0;
  const out: Remote[] = [];
  for (const r of await readJson<Cw>(CONTINUE_WATCHING_KEY)) {
    if (typeof r.updatedAt === 'number' && r.updatedAt > since) out.push({ kind: 'cw', key: cwKey(r), data: r, deleted: false, updated: r.updatedAt });
  }
  for (const r of await readJson<ListItem>(WATCHLIST_KEY)) {
    const t = listTime(r);
    if (t > since || since === 0) out.push({ kind: 'list', key: listKey(r), data: r, deleted: false, updated: t || 1 });
  }
  for (const [k, ts] of Object.entries(stored.tombstones)) {
    const i = k.indexOf(':');
    out.push({ kind: k.slice(0, i) as Kind, key: k.slice(i + 1), data: null, deleted: true, updated: ts });
  }
  return out;
}

async function runSync(): Promise<void> {
  await ensureLoaded();
  const code = stored.code;
  if (!code) return;
  setStatus('syncing');
  try {
    const pulled = await rpc<{ ok: boolean; cursor?: string; items?: Remote[] }>('sync_pull', { p_code: code, p_since: stored.cursor ?? null });
    if (!pulled.ok) throw new Error('This code was not found. Check it and try again.');
    const applied = await applyRemote(pulled.items ?? []);

    const changes = await localChanges();
    const sentAt = Date.now();
    for (let i = 0; i < changes.length; i += 100) {
      const r = await rpc<number>('sync_push', { p_code: code, p_items: changes.slice(i, i + 100) });
      if (typeof r === 'number' && r < 0) throw new Error('The server did not accept the update.');
    }
    stored = { ...stored, cursor: pulled.cursor ?? stored.cursor ?? null, pushedAt: sentAt, tombstones: {}, lastSyncAt: Date.now() };
    save();
    setStatus('ok');
    if (applied) appliedListeners.forEach((l) => l());
  } catch (e) {
    setStatus('error', e instanceof Error ? e.message : 'Sync failed.');
  }
}

/** Sync now (returns when finished). Calls made while a sync is running share it. */
export function syncNow(): Promise<void> {
  if (!running) running = runSync().finally(() => (running = null));
  return running;
}

function scheduleSync() {
  if (!stored.code) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 4000);
}

syncHooks.changed = () => void ensureLoaded().then(scheduleSync);
syncHooks.deleted = (kind, key) =>
  void ensureLoaded().then(() => {
    if (!stored.code) return;
    stored.tombstones[`${kind}:${key}`] = Date.now();
    save();
    scheduleSync();
  });

export async function createSyncCode(): Promise<string> {
  await ensureLoaded();
  const code = await rpc<string | null>('sync_create', { p_device: await deviceId() });
  if (!code) throw new Error('Too many new codes today. Try again tomorrow, or enter an existing code.');
  stored = { code, cursor: null, pushedAt: 0, tombstones: {} };
  save();
  setStatus('idle');
  await syncNow();
  return code;
}

export async function joinSyncCode(input: string): Promise<void> {
  await ensureLoaded();
  const code = cleanSyncCode(input);
  if (code.length !== 12) throw new Error('A sync code has 12 letters and numbers.');
  const ok = await rpc<boolean>('sync_join', { p_code: code });
  if (!ok) throw new Error('This code was not found. Check it and try again.');
  stored = { code, cursor: null, pushedAt: 0, tombstones: {} };
  save();
  setStatus('idle');
  await syncNow();
}

export async function leaveSync(): Promise<void> {
  await ensureLoaded();
  stored = { tombstones: {} };
  save();
  setStatus('off');
}

/** Call once at startup: syncs now, every few minutes and whenever the app comes back to the foreground. */
export function startSync(): () => void {
  void ensureLoaded().then(() => void syncNow());
  const t = setInterval(() => void syncNow(), 5 * 60_000);
  const onVisible = () => {
    if (document.visibilityState === 'visible') void syncNow();
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(t);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Lists and rows call this to reload after a sync brought in changes from another device. */
export function onSyncApplied(cb: () => void): () => void {
  appliedListeners.add(cb);
  return () => {
    appliedListeners.delete(cb);
  };
}

export function useSync(): SyncView {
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
    () => view,
  );
}

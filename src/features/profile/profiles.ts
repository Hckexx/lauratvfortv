import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type LocalProfile = {
  id: string;
  name: string;
  color: string;
  createdAt: number;
};

export const PROFILE_COLORS = [
  '#e5b869',
  '#38bdf8',
  '#34d399',
  '#f472b6',
  '#a78bfa',
  '#fb923c',
] as const;

export const DEFAULT_PROFILE_ID = 'default';
export const MAX_PROFILES = 6;

const PROFILES_KEY = '@laura_tv:profiles_v1';
const ACTIVE_KEY = '@laura_tv:active_profile_v1';

const DEFAULT_PROFILE: LocalProfile = {
  id: DEFAULT_PROFILE_ID,
  name: 'Primary',
  color: PROFILE_COLORS[0],
  createdAt: 0,
};

let profiles: LocalProfile[] = [DEFAULT_PROFILE];
let activeId: string = DEFAULT_PROFILE_ID;
let loaded = false;
const listeners = new Set<() => void>();

const emit = () => {
  listeners.forEach((l) => l());
};

const normalizeProfiles = (raw: unknown): LocalProfile[] => {
  if (!Array.isArray(raw)) return [DEFAULT_PROFILE];
  const out: LocalProfile[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const p = entry as Record<string, unknown>;
    if (typeof p.id !== 'string' || !p.id.trim() || typeof p.name !== 'string' || !p.name.trim()) {
      continue;
    }
    const id = p.id.trim();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: p.name.trim().slice(0, 18),
      color: typeof p.color === 'string' && p.color.startsWith('#') ? p.color : PROFILE_COLORS[out.length % PROFILE_COLORS.length],
      createdAt: typeof p.createdAt === 'number' && Number.isFinite(p.createdAt) ? p.createdAt : 0,
    });
  }
  if (!out.some((p) => p.id === DEFAULT_PROFILE_ID)) {
    out.unshift(DEFAULT_PROFILE);
  }
  return out.slice(0, MAX_PROFILES);
};

async function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  try {
    const [rawList, rawActive] = await Promise.all([
      AsyncStorage.getItem(PROFILES_KEY),
      AsyncStorage.getItem(ACTIVE_KEY),
    ]);
    if (rawList) {
      profiles = normalizeProfiles(JSON.parse(rawList));
    }
    if (rawActive && profiles.some((p) => p.id === rawActive)) {
      activeId = rawActive;
    }
    emit();
  } catch {
    // keep defaults
  }
}

export function getActiveProfileId(): string {
  return activeId;
}

export function getActiveProfile(): LocalProfile {
  return profiles.find((p) => p.id === activeId) ?? profiles[0] ?? DEFAULT_PROFILE;
}

export function getProfiles(): LocalProfile[] {
  return profiles;
}

/** Namespaces storage keys for secondary profiles while preserving legacy keys for Primary. */
export function scopedStorageKey(baseKey: string, profileId = activeId): string {
  return profileId === DEFAULT_PROFILE_ID ? baseKey : `${baseKey}:${profileId}`;
}

export function switchProfile(id: string) {
  if (!profiles.some((p) => p.id === id) || id === activeId) return;
  activeId = id;
  emit();
  void AsyncStorage.setItem(ACTIVE_KEY, id).catch(() => {});
}

export function createProfile(rawName: string, color?: string): LocalProfile | null {
  if (profiles.length >= MAX_PROFILES) return null;
  const clean = rawName.trim().slice(0, 18);
  if (!clean) return null;
  const slug = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const next: LocalProfile = {
    id: slug,
    name: clean,
    color: color && color.startsWith('#') ? color : PROFILE_COLORS[profiles.length % PROFILE_COLORS.length],
    createdAt: Date.now(),
  };
  profiles = [...profiles, next];
  activeId = next.id;
  emit();
  void Promise.all([
    AsyncStorage.setItem(PROFILES_KEY, JSON.stringify(profiles)),
    AsyncStorage.setItem(ACTIVE_KEY, activeId),
  ]).catch(() => {});
  return next;
}

export function renameProfile(id: string, rawName: string): boolean {
  const clean = rawName.trim().slice(0, 18);
  if (!clean) return false;
  let changed = false;
  profiles = profiles.map((p) => {
    if (p.id !== id) return p;
    if (p.name === clean) return p;
    changed = true;
    return { ...p, name: clean };
  });
  if (!changed) return false;
  emit();
  void AsyncStorage.setItem(PROFILES_KEY, JSON.stringify(profiles)).catch(() => {});
  return true;
}

export function updateProfileColor(id: string, color: string): boolean {
  if (!color.startsWith('#')) return false;
  let changed = false;
  profiles = profiles.map((p) => {
    if (p.id !== id) return p;
    if (p.color === color) return p;
    changed = true;
    return { ...p, color };
  });
  if (!changed) return false;
  emit();
  void AsyncStorage.setItem(PROFILES_KEY, JSON.stringify(profiles)).catch(() => {});
  return true;
}

export function deleteProfile(id: string) {
  if (id === DEFAULT_PROFILE_ID) return;
  const next = profiles.filter((p) => p.id !== id);
  if (next.length === profiles.length) return;
  profiles = next;
  if (activeId === id) {
    activeId = DEFAULT_PROFILE_ID;
    void AsyncStorage.setItem(ACTIVE_KEY, activeId).catch(() => {});
  }
  emit();
  void Promise.all([
    AsyncStorage.setItem(PROFILES_KEY, JSON.stringify(profiles)),
    AsyncStorage.removeItem(scopedStorageKey('@laura_tv_continue_watching_v1', id)),
    AsyncStorage.removeItem(scopedStorageKey('@laura_tv_watchlist', id)),
  ]).catch(() => {});
}

export function useProfiles() {
  React.useEffect(() => {
    void ensureLoaded();
  }, []);
  const snap = React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => `${activeId}|${profiles.map((p) => `${p.id}:${p.name}:${p.color}`).join(',')}`,
  );
  return React.useMemo(
    () => ({
      profiles,
      active: getActiveProfile(),
      activeId,
      canAdd: profiles.length < MAX_PROFILES,
      switchProfile,
      createProfile,
      renameProfile,
      updateProfileColor,
      deleteProfile,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snap],
  );
}

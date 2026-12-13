import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRemoteConfig } from '../config/remote-config';
import { buildAdShield } from './adblock';

const KEY = '@laura_tv:adblock_enabled';
let enabled = true;
let loaded = false;
const listeners = new Set<() => void>();

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const v = await AsyncStorage.getItem(KEY);
    if (v === '0') {
      enabled = false;
      listeners.forEach((l) => l());
    }
  } catch { /* default: on */ }
}

export async function setAdblockEnabled(next: boolean) {
  enabled = next;
  listeners.forEach((l) => l());
  try { await AsyncStorage.setItem(KEY, next ? '1' : '0'); } catch { /* ignore */ }
}

/** The person's own switch (Profile). The owner can also switch it off for everyone from LauraAdmin. */
export function useAdblockEnabled(): boolean {
  React.useEffect(() => { void load(); }, []);
  return React.useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => enabled);
}

/** Ready-to-inject script (empty string when ad blocking is off). */
export function useAdShieldScript(): string {
  const local = useAdblockEnabled();
  const remote = useRemoteConfig().adblock;
  return React.useMemo(
    () => buildAdShield({ enabled: local && remote.enabled, hosts: remote.hosts, selectors: remote.selectors }),
    [local, remote.enabled, remote.hosts, remote.selectors],
  );
}

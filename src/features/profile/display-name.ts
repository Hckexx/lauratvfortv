import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@laura_tv:display_name_v1';
let name = 'Living Room TV';
let loaded = false;
const listeners = new Set<() => void>();

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const saved = await AsyncStorage.getItem(KEY);
    if (saved && saved.trim()) {
      name = saved.trim().slice(0, 28);
      listeners.forEach((l) => l());
    }
  } catch {
    // keep default
  }
}

export function setDisplayName(next: string) {
  const clean = next.trim().slice(0, 28) || 'Living Room TV';
  name = clean;
  listeners.forEach((l) => l());
  void AsyncStorage.setItem(KEY, clean).catch(() => {});
}

export function useDisplayName(): string {
  React.useEffect(() => {
    void load();
  }, []);
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => name,
  );
}

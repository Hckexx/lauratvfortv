import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@laura_tv:search_history_v1';
const MAX_ITEMS = 10;

let history: string[] = [];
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
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      history = parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, MAX_ITEMS);
      emit();
    }
  } catch {
    // ignore
  }
}

function save() {
  void AsyncStorage.setItem(KEY, JSON.stringify(history)).catch(() => {});
}

export function addSearchHistory(term: string) {
  const clean = term.trim();
  if (clean.length < 2) return;
  const lower = clean.toLowerCase();
  history = [clean, ...history.filter((x) => x.toLowerCase() !== lower)].slice(0, MAX_ITEMS);
  emit();
  save();
}

export function removeSearchHistory(term: string) {
  history = history.filter((x) => x !== term);
  emit();
  save();
}

export function clearSearchHistory() {
  history = [];
  emit();
  void AsyncStorage.removeItem(KEY).catch(() => {});
}

export function useSearchHistory(): string[] {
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
    () => history,
  );
}

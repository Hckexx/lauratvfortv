import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AnimeAudio } from '../../types/provider';

const KEY = '@laura_tv:anime_audio';
let audio: AnimeAudio = 'sub';
let loaded = false;
const listeners = new Set<() => void>();

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    if ((await AsyncStorage.getItem(KEY)) === 'dub') {
      audio = 'dub';
      listeners.forEach((l) => l());
    }
  } catch { /* default: sub */ }
}

export function setAnimeAudio(next: AnimeAudio) {
  audio = next;
  listeners.forEach((l) => l());
  void AsyncStorage.setItem(KEY, next).catch(() => {});
}

/** Sub or dub for players that serve them as separate streams (Iris). */
export function useAnimeAudio(): AnimeAudio {
  React.useEffect(() => { void load(); }, []);
  return React.useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => audio);
}

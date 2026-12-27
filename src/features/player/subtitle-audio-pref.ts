import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AnimeAudio } from '../../types/provider';
import { setAnimeAudio } from './audio-pref';

const PREFS_KEY = '@laura_tv:playback_prefs_v1';
const TITLE_AUDIO_KEY = '@laura_tv:anime_audio_by_title_v1';
const MAX_TITLE_AUDIO = 150;

export type SubtitleLang = 'off' | 'en' | 'es' | 'fr' | 'hi' | 'ja' | 'ar';
export type CursorSpeed = 'slow' | 'normal' | 'fast';
export type ScreensaverIdleMinutes = 0 | 1 | 3 | 5;
export type SubFontSize = 'sm' | 'md' | 'lg' | 'xl';
export type SubPosition = 'bottom' | 'low' | 'mid';
export type SubBgOpacity = 0 | 45 | 75 | 92;

export type PlaybackPrefs = {
  ccEnabled: boolean;
  subtitleLang: SubtitleLang;
  autoPlayNext: boolean;
  autoFailover: boolean;
  /** Show the "Who's watching?" screen at launch. Off = straight into the last used profile. */
  askProfile: boolean;
  cursorSpeed: CursorSpeed;
  /** 2 = speeds are now relative to the screen width (old pixel speeds were far too fast) */
  cursorSpeedV?: number;
  screensaverMinutes: ScreensaverIdleMinutes;
  introChime: boolean;
  previewSoundOn: boolean;
  subFontSize: SubFontSize;
  subPosition: SubPosition;
  subBgOpacity: SubBgOpacity;
};

export const SUBTITLE_LANGUAGES: { id: SubtitleLang; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Spanish' },
  { id: 'fr', label: 'French' },
  { id: 'hi', label: 'Hindi' },
  { id: 'ja', label: 'Japanese' },
  { id: 'ar', label: 'Arabic' },
];

const DEFAULT_PREFS: PlaybackPrefs = {
  ccEnabled: true,
  subtitleLang: 'en',
  autoPlayNext: true,
  autoFailover: false,
  askProfile: true,
  cursorSpeed: 'normal',
  cursorSpeedV: 2,
  screensaverMinutes: 3,
  introChime: true,
  previewSoundOn: true,
  subFontSize: 'md',
  subPosition: 'bottom',
  subBgOpacity: 75,
};

let prefs: PlaybackPrefs = DEFAULT_PREFS;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

async function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlaybackPrefs>;
      prefs = { ...DEFAULT_PREFS, ...parsed };
      if (parsed.cursorSpeedV !== 2) {
        // old names: normal / fast (the old default) / turbo -> slow / normal / fast
        const old = parsed.cursorSpeed as string | undefined;
        prefs.cursorSpeed = old === 'turbo' ? 'fast' : old === 'normal' ? 'slow' : 'normal';
        prefs.cursorSpeedV = 2;
        void AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs)).catch(() => {});
      }
      emit();
    }
  } catch {
    // fallback to defaults
  }
}

export function getPlaybackPrefs(): PlaybackPrefs {
  return prefs;
}

export function updatePlaybackPrefs(patch: Partial<PlaybackPrefs>) {
  prefs = { ...prefs, ...patch };
  if (patch.subtitleLang === 'off') {
    prefs.ccEnabled = false;
  } else if (patch.subtitleLang && patch.ccEnabled === undefined) {
    prefs.ccEnabled = true;
  }
  emit();
  void AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs)).catch(() => {});
}

export function usePlaybackPrefs(): PlaybackPrefs {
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
    () => prefs,
  );
}

// ---- Per-anime-title Sub/Dub memory
type TitleAudioMap = Record<string, { audio: AnimeAudio; at: number }>;

async function readTitleAudioMap(): Promise<TitleAudioMap> {
  try {
    const raw = await AsyncStorage.getItem(TITLE_AUDIO_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as TitleAudioMap)
      : {};
  } catch {
    return {};
  }
}

export async function getTitleAnimeAudio(malId: number): Promise<AnimeAudio | null> {
  const data = await readTitleAudioMap();
  const entry = data[String(malId)];
  return entry?.audio === 'dub' || entry?.audio === 'sub' ? entry.audio : null;
}

export async function setTitleAnimeAudio(
  malId: number,
  audio: AnimeAudio,
  alsoUpdateGlobal = false,
): Promise<void> {
  if (alsoUpdateGlobal) setAnimeAudio(audio);
  try {
    const data = await readTitleAudioMap();
    data[String(malId)] = { audio, at: Date.now() };
    const trimmed = Object.entries(data)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, MAX_TITLE_AUDIO);
    await AsyncStorage.setItem(TITLE_AUDIO_KEY, JSON.stringify(Object.fromEntries(trimmed)));
  } catch {
    // ignore storage errors
  }
}

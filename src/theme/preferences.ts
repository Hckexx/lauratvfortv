import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors } from './colors';

export type ThemePreset = 'amber' | 'crimson' | 'ocean' | 'violet' | 'emerald';

export const THEME_PRESETS: Record<
  ThemePreset,
  {
    label: string;
    accent: string;
    accentHover: string;
    muted: string;
    border: string;
    background: string;
    surface: string;
    raised: string;
  }
> = {
  amber: {
    label: 'Champagne',
    accent: '#e5b869',
    accentHover: '#f0c77e',
    muted: 'rgba(229, 184, 105, 0.14)',
    border: 'rgba(229, 184, 105, 0.34)',
    background: '#08090d',
    surface: '#10131a',
    raised: '#161a24',
  },
  crimson: {
    label: 'Crimson',
    accent: '#fb7185',
    accentHover: '#fda4af',
    muted: 'rgba(251, 113, 133, 0.16)',
    border: 'rgba(251, 113, 133, 0.38)',
    background: '#0f0b0e',
    surface: '#191218',
    raised: '#221821',
  },
  violet: {
    label: 'Violet',
    accent: '#a78bfa',
    accentHover: '#c4b5fd',
    muted: 'rgba(167, 139, 250, 0.16)',
    border: 'rgba(167, 139, 250, 0.38)',
    background: '#0c0b12',
    surface: '#15131f',
    raised: '#1e1b2b',
  },
  emerald: {
    label: 'Emerald',
    accent: '#34d399',
    accentHover: '#6ee7b7',
    muted: 'rgba(52, 211, 153, 0.16)',
    border: 'rgba(52, 211, 153, 0.38)',
    background: '#0a0f0d',
    surface: '#111a17',
    raised: '#18241f',
  },
  ocean: {
    label: 'Arctic',
    accent: '#72c8e8',
    accentHover: '#9adbf2',
    muted: 'rgba(114, 200, 232, 0.16)',
    border: 'rgba(114, 200, 232, 0.38)',
    background: '#080e13',
    surface: '#101921',
    raised: '#16232e',
  },
};

const STORAGE_KEY = '@lauratv/theme-preset';
let activePreset: ThemePreset = 'amber';
let loaded = false;
const listeners = new Set<() => void>();

function applyCssVars(preset: ThemePreset) {
  const t = THEME_PRESETS[preset] ?? THEME_PRESETS.amber;
  colors.accent.primary = t.accent;
  colors.accent.hover = t.accentHover;
  colors.accent.light = t.accentHover;
  colors.accent.muted = t.muted;
  colors.accent.border = t.border;
  colors.bg.base = t.background;
  colors.bg.surface = t.surface;
  colors.bg.raised = t.raised;

  if (typeof document !== 'undefined') {
    const root = document.documentElement.style;
    root.setProperty('--lt-accent', t.accent);
    root.setProperty('--lt-accent-hover', t.accentHover);
    root.setProperty('--lt-accent-muted', t.muted);
    root.setProperty('--lt-accent-border', t.border);
    root.setProperty('--lt-bg-base', t.background);
    root.setProperty('--lt-bg-surface', t.surface);
    root.setProperty('--lt-bg-raised', t.raised);
  }
}

export function getActiveThemePreset(): ThemePreset {
  return activePreset;
}

export async function loadThemePreset(): Promise<ThemePreset> {
  if (loaded) return activePreset;
  loaded = true;
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    const next: ThemePreset =
      stored && stored in THEME_PRESETS ? (stored as ThemePreset) : 'amber';
    activePreset = next;
    applyCssVars(next);
    listeners.forEach((l) => l());
    return next;
  } catch {
    applyCssVars('amber');
    return 'amber';
  }
}

export async function saveThemePreset(preset: ThemePreset): Promise<void> {
  const next: ThemePreset = preset in THEME_PRESETS ? preset : 'amber';
  activePreset = next;
  applyCssVars(next);
  listeners.forEach((l) => l());
  try {
    await AsyncStorage.setItem(STORAGE_KEY, next);
  } catch {
    // ignore storage failures
  }
}

export function useThemePreset(): ThemePreset {
  React.useEffect(() => {
    void loadThemePreset();
  }, []);
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => activePreset,
  );
}

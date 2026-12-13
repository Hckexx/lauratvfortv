import React from 'react';
import { DeviceEventEmitter, NativeModules, useTVEventHandler } from 'react-native';

/**
 * One place that turns the TV remote into simple key events.
 *
 * With the native module (modules/tv-input) every key is seen at the window, before any view, so the cursor and
 * the player work no matter what has the focus, and the keys a screen asks for are swallowed (no stray focus
 * movement). Without it we fall back to React Native's own TV event handler.
 */
export type Key =
  | 'up' | 'down' | 'left' | 'right' | 'select' | 'longSelect' | 'menu'
  | 'playPause' | 'rewind' | 'fastForward' | 'next' | 'prev';

type Listener = (key: Key, repeat: number) => void;

const native: any = (NativeModules as any).TvInput;
const listeners = new Set<Listener>();
const dispatch = (key: Key, repeat = 0) => listeners.forEach((l) => l(key, repeat));

// ---- capture registry: every screen says which keys it wants swallowed while it is active
const captures = new Map<number, Key[]>();
let nextCaptureId = 1;
const pushCapture = () => {
  if (typeof native?.setCapture !== 'function') return;
  const all = new Set<string>();
  captures.forEach((keys) => keys.forEach((k) => all.add(k)));
  // "longSelect" is made from select inside this file, never a real key.
  all.delete('longSelect');
  try { native.setCapture(Array.from(all)); } catch { /* ignore */ }
};

/** While `active`, swallow these keys at the window and deliver them to useRemoteKeys listeners. */
export function useKeyCapture(active: boolean, keys: Key[]) {
  const joined = keys.join(',');
  React.useEffect(() => {
    if (!active) return;
    const id = nextCaptureId++;
    captures.set(id, joined.split(',') as Key[]);
    pushCapture();
    return () => { captures.delete(id); pushCapture(); };
  }, [active, joined]);
}

export function useRemoteKeys(listener: Listener) {
  const ref = React.useRef(listener);
  ref.current = listener;
  React.useEffect(() => {
    const fn: Listener = (k, r) => ref.current(k, r);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, []);
}

export const hasNativeKeys = (): boolean => typeof native?.start === 'function';

/** Settings > Remote test: reports the raw key name of every press. */
export function setKeyDiagnostics(on: boolean) {
  try { native?.setDiagnostics?.(on); } catch { /* ignore */ }
}
export function subscribeRawKeys(fn: (info: { code: number; name: string }) => void): () => void {
  const sub = DeviceEventEmitter.addListener('TvKeyRaw', fn);
  return () => sub.remove();
}

const LONG_SELECT_MS = 550;

/** Mount once near the root. */
export function RemoteKeysBridge() {
  const selectTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const longFired = React.useRef(false);

  React.useEffect(() => {
    try { void native?.start?.(); } catch { /* ignore */ }
    const sub = DeviceEventEmitter.addListener('TvKey', (e: { key: Key; action: 'down' | 'up'; repeat: number }) => {
      if (!e || !e.key) return;
      if (e.key === 'select') {
        if (e.action === 'down') {
          if (e.repeat === 0) {
            longFired.current = false;
            if (selectTimer.current) clearTimeout(selectTimer.current);
            selectTimer.current = setTimeout(() => { longFired.current = true; dispatch('longSelect'); }, LONG_SELECT_MS);
          }
        } else {
          if (selectTimer.current) { clearTimeout(selectTimer.current); selectTimer.current = null; }
          if (!longFired.current) dispatch('select');
          longFired.current = false;
        }
        return;
      }
      if (e.action === 'down') dispatch(e.key, e.repeat);
    });
    return () => { sub.remove(); if (selectTimer.current) clearTimeout(selectTimer.current); };
  }, []);

  // Fallback path (no native module, or keys it did not take): React Native's TV events.
  useTVEventHandler((evt: any) => {
    if (!evt || evt.eventKeyAction === 1) return;
    const t = String(evt.eventType ?? '');
    const map: Record<string, Key> = {
      up: 'up', down: 'down', left: 'left', right: 'right', select: 'select', longSelect: 'longSelect',
      menu: 'menu', playPause: 'playPause', rewind: 'rewind', fastForward: 'fastForward',
    };
    const k = map[t];
    if (k) dispatch(k, 0);
  });

  return null;
}

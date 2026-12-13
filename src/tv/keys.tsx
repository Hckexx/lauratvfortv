import React from 'react';

export type RemoteKey =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'select'
  | 'longSelect'
  | 'back'
  | 'menu'
  | 'playPause'
  | 'rewind'
  | 'fastForward'
  | 'nextTrack'
  | 'prevTrack';

export type RawKeyEvent = { name: string; code: number };

const keyListeners = new Set<(key: RemoteKey) => void>();
const rawListeners = new Set<(ev: RawKeyEvent) => void>();
let diagnosticsEnabled = false;
let initialized = false;

function mapKeyboardEvent(e: KeyboardEvent): RemoteKey | null {
  switch (e.key) {
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'Enter':
      return 'select';
    case 'Escape':
      return 'back';
    case 'm':
    case 'M':
    case 'ContextMenu':
      return 'menu';
    case 'MediaPlayPause':
    case 'k':
    case 'K':
    case ' ':
      return 'playPause';
    case 'MediaRewind':
    case 'j':
    case 'J':
      return 'rewind';
    case 'MediaFastForward':
    case 'l':
    case 'L':
      return 'fastForward';
    case 'MediaTrackNext':
    case 'n':
    case 'N':
      return 'nextTrack';
    case 'MediaTrackPrevious':
    case 'p':
    case 'P':
      return 'prevTrack';
    default:
      return null;
  }
}

function ensureGlobalKeyListener() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA';

    if (diagnosticsEnabled) {
      rawListeners.forEach((l) => l({ name: e.key, code: e.keyCode }));
    }

    if (isTyping && e.key !== 'Escape') return;
    const mapped = mapKeyboardEvent(e);
    if (!mapped) return;
    keyListeners.forEach((l) => l(mapped));
  });
}

export function hasNativeKeys(): boolean {
  return typeof window !== 'undefined';
}

export function setKeyDiagnostics(enabled: boolean) {
  diagnosticsEnabled = enabled;
  ensureGlobalKeyListener();
}

export function subscribeRawKeys(cb: (ev: RawKeyEvent) => void): () => void {
  ensureGlobalKeyListener();
  rawListeners.add(cb);
  return () => {
    rawListeners.delete(cb);
  };
}

export function useRemoteKeys(handler: (key: RemoteKey) => void) {
  const ref = React.useRef(handler);
  ref.current = handler;
  React.useEffect(() => {
    ensureGlobalKeyListener();
    const fn = (k: RemoteKey) => ref.current(k);
    keyListeners.add(fn);
    return () => {
      keyListeners.delete(fn);
    };
  }, []);
}

export function useKeyCapture(_enabled: boolean, _keys: RemoteKey[]) {
  // Handled via browser keyboard events and spatial navigator
}

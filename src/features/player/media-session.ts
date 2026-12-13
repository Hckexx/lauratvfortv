import React from 'react';

export type MediaSessionOptions = {
  title: string;
  subtitle?: string;
  poster?: string | null;
  playbackState?: 'playing' | 'paused' | 'none';
  onPlay?: () => void;
  onPause?: () => void;
  onSeekBackward?: () => void;
  onSeekForward?: () => void;
  onNextTrack?: () => void;
  onPreviousTrack?: () => void;
};

/**
 * Binds the browser/Android TV WebView MediaSession API and hardware media keys
 * so Bluetooth/CEC remote Play/Pause, Rewind, Fast-Forward, and Next/Prev controls work seamlessly.
 */
export function useMediaSession(opts: MediaSessionOptions) {
  const ref = React.useRef(opts);
  ref.current = opts;

  React.useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;

    try {
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: opts.title,
          artist: opts.subtitle || 'LauraTV',
          album: 'LauraTV',
          artwork: opts.poster
            ? [{ src: opts.poster, sizes: '342x513', type: 'image/jpeg' }]
            : [],
        });
      }
      ms.playbackState = opts.playbackState ?? 'playing';
    } catch {
      // Some TV browsers restrict metadata fields
    }
  }, [opts.title, opts.subtitle, opts.poster, opts.playbackState]);

  React.useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;

    const actions: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      ['play', () => ref.current.onPlay?.()],
      ['pause', () => ref.current.onPause?.()],
      ['seekbackward', () => ref.current.onSeekBackward?.()],
      ['seekforward', () => ref.current.onSeekForward?.()],
      ['nexttrack', () => ref.current.onNextTrack?.()],
      ['previoustrack', () => ref.current.onPreviousTrack?.()],
    ];

    for (const [action, handler] of actions) {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported action on specific browsers
      }
    }

    return () => {
      for (const [action] of actions) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          // Ignore
        }
      }
      try {
        ms.playbackState = 'none';
      } catch {
        // Ignore
      }
    };
  }, []);
}

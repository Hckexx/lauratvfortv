import React from 'react';
import { Focusable } from './focus';
import {
  DEFAULT_PROFILE_ID,
  PROFILE_COLORS,
  useProfiles,
} from '../features/profile/profiles';
import { hideNativeKeyboard, openInputKeyboard } from './native-input';
import { getPlaybackPrefs } from '../features/player/subtitle-audio-pref';

type Phase = 'splash' | 'profiles' | 'leaving' | 'done';

/**
 * Tiny synthesized Web Audio intro chime (warm two-note cinema chord).
 * Zero audio files, zero memory footprint; silently ignored if blocked by autoplay policy.
 */
export function playIntroChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.11, now + 0.09);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
    master.connect(ctx.destination);

    // Warm root + fifth + soft octave shimmer
    const notes: { freq: number; type: OscillatorType; start: number; gain: number }[] = [
      { freq: 261.63, type: 'sine', start: 0, gain: 0.65 },
      { freq: 392.0, type: 'triangle', start: 0.09, gain: 0.42 },
      { freq: 523.25, type: 'sine', start: 0.18, gain: 0.32 },
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = n.type;
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      g.gain.setValueAtTime(0.0001, now + n.start);
      g.gain.exponentialRampToValueAtTime(n.gain, now + n.start + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + n.start + 1.05);
      osc.connect(g);
      g.connect(master);
      osc.start(now + n.start);
      osc.stop(now + n.start + 1.15);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1600);
  } catch {
    // ignore Web Audio unavailability or autoplay restrictions
  }
}

/**
 * Refined double-ring circular medallion avatar (zero blur, pure CSS gradient sheen).
 */
export function ProfileMedallion({
  initial,
  color,
  size = 'lg',
  focused = false,
  active = false,
}: {
  initial: string;
  color: string;
  size?: 'md' | 'lg';
  focused?: boolean;
  active?: boolean;
}) {
  const outer = size === 'lg' ? 'w-[108px] h-[108px]' : 'w-[64px] h-[64px]';
  const text = size === 'lg' ? 'text-[38px]' : 'text-[22px]';
  return (
    <div
      className={`${outer} rounded-full p-[4px] transition-shadow duration-150 ${
        focused
          ? 'ring-[2.5px] ring-white shadow-[0_14px_34px_rgba(0,0,0,0.85)]'
          : active
          ? 'ring-2 ring-[var(--lt-accent-border)]'
          : 'ring-1 ring-white/15'
      }`}
      style={{
        background: `linear-gradient(155deg, ${color}55 0%, rgba(16,19,26,0.92) 55%, rgba(8,9,13,0.98) 100%)`,
      }}
    >
      <div
        className="w-full h-full rounded-full flex items-center justify-center ring-1 ring-inset ring-white/20"
        style={{
          background: `radial-gradient(circle at 32% 24%, ${color} 0%, ${color}cc 52%, ${color}70 100%)`,
        }}
      >
        <span className={`font-display ${text} font-bold leading-none text-[#08090d] select-none`}>
          {initial}
        </span>
      </div>
    </div>
  );
}

/**
 * Netflix / JioHotstar-style launch sequence:
 * 1. Soft GPU-composited brand animation (~1.7s, skippable with OK / click) + optional intro chime
 * 2. Full-screen "Who's watching?" family profile selector with circular medallion avatars
 * 3. Smooth fade into Home (which already prefetched behind the curtain)
 */
export function LaunchSplash({
  onEnter,
}: {
  onEnter: () => void;
}) {
  const { profiles, activeId, canAdd, switchProfile, createProfile } = useProfiles();
  const [phase, setPhase] = React.useState<Phase>('splash');
  const [splashFading, setSplashFading] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const [name, setName] = React.useState('');
  const [color, setColor] = React.useState<string>(PROFILE_COLORS[1]);
  const chimedRef = React.useRef(false);
  const nameInputRef = React.useRef<HTMLInputElement>(null);

  const advanceToProfiles = React.useCallback(() => {
    setSplashFading(true);
    setTimeout(() => {
      setPhase((prev) => (prev === 'splash' ? 'profiles' : prev));
    }, 320);
  }, []);

  React.useEffect(() => {
    if (phase !== 'splash') return;
    if (!chimedRef.current) {
      chimedRef.current = true;
      // Delay slightly so prefs load & chime lines up with the wordmark bloom
      const tChime = setTimeout(() => {
        if (getPlaybackPrefs().introChime) playIntroChime();
      }, 180);
      const tFade = setTimeout(() => setSplashFading(true), 1400);
      const tNext = setTimeout(() => setPhase('profiles'), 1740);
      return () => {
        clearTimeout(tChime);
        clearTimeout(tFade);
        clearTimeout(tNext);
      };
    }
    const tFade = setTimeout(() => setSplashFading(true), 1400);
    const tNext = setTimeout(() => setPhase('profiles'), 1740);
    return () => {
      clearTimeout(tFade);
      clearTimeout(tNext);
    };
  }, [phase]);

  const enterApp = React.useCallback(() => {
    setPhase('leaving');
    setTimeout(() => {
      setPhase('done');
      onEnter();
    }, 280);
  }, [onEnter]);

  // Focus the name input and open the TV keyboard as soon as "Create profile" appears.
  React.useEffect(() => {
    if (!adding) {
      // The picker itself has no text box, so make sure no keyboard is left open.
      hideNativeKeyboard();
      return;
    }
    nameInputRef.current?.focus({ preventScroll: true });
    const t1 = window.setTimeout(() => {
      if (nameInputRef.current) openInputKeyboard(nameInputRef.current);
    }, 300);
    return () => window.clearTimeout(t1);
  }, [adding]);

  // "Ask who's watching" is off in Settings: go straight into the last used profile.
  React.useEffect(() => {
    if (phase === 'profiles' && !adding && !getPlaybackPrefs().askProfile) enterApp();
  }, [phase, adding, enterApp]);

  const pick = (id: string) => {
    switchProfile(id);
    enterApp();
  };

  const add = () => {
    const created = createProfile(name, color);
    if (!created) return;
    setName('');
    setAdding(false);
    enterApp();
  };

  if (phase === 'done') return null;

  if (phase === 'splash') {
    return (
      <div
        onClick={advanceToProfiles}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
            e.preventDefault();
            advanceToProfiles();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label="Skip intro"
        className={`fixed inset-0 z-[70] bg-[var(--lt-bg-base)] flex flex-col items-center justify-center overflow-hidden transition-opacity duration-300 ${
          splashFading ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-[460px] h-[260px] rounded-full animate-splash-glow"
          style={{
            background:
              'radial-gradient(ellipse at center, var(--lt-accent-muted) 0%, rgba(8,9,13,0) 70%)',
          }}
        />
        <div className="relative flex flex-col items-center">
          <div className="font-display text-[clamp(2.4rem,5.2vw,4.2rem)] font-extrabold leading-none text-white animate-splash-logo select-none">
            Laura<span className="text-[var(--lt-accent)]">TV</span>
          </div>
          <div
            aria-hidden="true"
            className="mt-3.5 h-[2px] w-28 rounded-full origin-center animate-splash-line"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, var(--lt-accent) 50%, transparent 100%)',
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      data-focus-trap="true"
      className={`fixed inset-0 z-[70] bg-[var(--lt-bg-base)] flex flex-col items-center justify-center p-8 overflow-hidden transition-opacity duration-300 ${
        phase === 'leaving' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 65% 45% at 50% 0%, var(--lt-accent-muted) 0%, rgba(8,9,13,0) 72%)',
        }}
      />

      <div className="relative w-full max-w-[780px] flex flex-col items-center animate-profile-in">
        <div className="font-display text-[20px] font-extrabold tracking-tight text-white mb-6">
          Laura<span className="text-[var(--lt-accent)]">TV</span>
        </div>

        <h1 className="font-display text-white text-[clamp(1.7rem,3vw,2.5rem)] font-bold tracking-tight mb-2">
          {adding ? 'Create profile' : 'Who’s watching?'}
        </h1>
        <p className="text-[#8b92a1] text-[13px] mb-10 text-center max-w-[420px]">
          {adding
            ? 'Give this profile a name and color. Its history stays separate on this TV.'
            : 'Choose a profile to load your Continue Watching and My List.'}
        </p>

        {adding ? (
          <div className="w-full max-w-[360px] space-y-5">
            <div className="flex justify-center">
              <ProfileMedallion
                initial={(name.trim() || 'P').slice(0, 1).toUpperCase()}
                color={color}
                size="lg"
                focused
              />
            </div>

            <input
              ref={nameInputRef}
              type="text"
              autoFocus
              autoComplete="off"
              enterKeyHint="done"
              data-focusable="true"
              data-row-id="launch-prof-name"
              data-zone="modal"
              maxLength={18}
              value={name}
              placeholder="Kids, Alex, Mom… (press OK to type)"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setAdding(false);
                if (e.key === 'Enter' && e.isTrusted && name.trim()) add();
              }}
              className="w-full h-11 px-4 rounded-full bg-white/[0.07] text-white text-[14px] ring-1 ring-white/15 focus:ring-2 focus:ring-[var(--lt-accent)] focus:bg-white/[0.12] outline-none text-center"
            />

            <div className="flex items-center justify-center gap-3">
              {PROFILE_COLORS.map((hex) => (
                <Focusable
                  key={hex}
                  zone="modal"
                  rowId="launch-prof-colors"
                  onPress={() => setColor(hex)}
                  grow={1.12}
                  className={`w-8 h-8 rounded-full ${color === hex ? 'ring-2 ring-white' : 'opacity-70'}`}
                  focusedClassName="!ring-2 !ring-white !opacity-100"
                >
                  <span className="block w-full h-full rounded-full" style={{ backgroundColor: hex }} />
                </Focusable>
              ))}
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              <Focusable
                zone="modal"
                rowId="launch-prof-add"
                onPress={add}
                grow={1.04}
                className="h-10 px-6 rounded-full bg-[var(--lt-accent)] text-[#08090d] text-[13px] font-semibold flex items-center"
                focusedClassName="!ring-2 !ring-white"
              >
                Save &amp; Watch
              </Focusable>
              <Focusable
                zone="modal"
                rowId="launch-prof-add"
                onPress={() => setAdding(false)}
                grow={1.04}
                className="h-10 px-5 rounded-full bg-white/[0.08] text-[#e5e7eb] text-[13px] font-medium flex items-center"
                focusedClassName="!ring-2 !ring-white !bg-white/[0.16]"
              >
                Cancel
              </Focusable>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-start justify-center gap-8">
            {profiles.map((p) => {
              const isActive = p.id === activeId;
              const isDefault = p.id === DEFAULT_PROFILE_ID;
              return (
                <Focusable
                  key={p.id}
                  zone="modal"
                  rowId="launch-profiles"
                  preferred={isActive}
                  onPress={() => pick(p.id)}
                  grow={1.07}
                  className="w-[128px] flex flex-col items-center gap-3.5 bg-transparent border-0 p-1"
                >
                  {(f) => (
                    <>
                      <ProfileMedallion
                        initial={p.name.slice(0, 1).toUpperCase()}
                        color={p.color}
                        size="lg"
                        focused={f}
                        active={isActive}
                      />
                      <div className="text-center">
                        <div
                          className={`text-[14.5px] font-semibold truncate max-w-[124px] ${
                            f ? 'text-white' : 'text-[#c8cdd6]'
                          }`}
                        >
                          {p.name}
                        </div>
                        <div className="text-[11px] text-[#6b7280] mt-0.5">
                          {isDefault ? 'Synced' : 'Local'}
                        </div>
                      </div>
                    </>
                  )}
                </Focusable>
              );
            })}

            {canAdd ? (
              <Focusable
                zone="modal"
                rowId="launch-profiles"
                onPress={() => {
                  setColor(PROFILE_COLORS[profiles.length % PROFILE_COLORS.length]);
                  setAdding(true);
                }}
                grow={1.07}
                className="w-[128px] flex flex-col items-center gap-3.5 bg-transparent border-0 p-1"
              >
                {(f) => (
                  <>
                    <div
                      className={`w-[108px] h-[108px] rounded-full p-[4px] transition-colors duration-150 ${
                        f ? 'ring-[2.5px] ring-white' : 'ring-1 ring-dashed ring-white/25'
                      }`}
                    >
                      <div
                        className={`w-full h-full rounded-full flex items-center justify-center text-[36px] font-light transition-colors duration-150 ${
                          f ? 'bg-white/[0.12] text-white' : 'bg-white/[0.03] text-[#9ca3af]'
                        }`}
                      >
                        +
                      </div>
                    </div>
                    <div className="text-center">
                      <div
                        className={`text-[14.5px] font-medium ${
                          f ? 'text-white' : 'text-[#9ca3af]'
                        }`}
                      >
                        Add profile
                      </div>
                      <div className="text-[11px] text-[#6b7280] mt-0.5">Family</div>
                    </div>
                  </>
                )}
              </Focusable>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

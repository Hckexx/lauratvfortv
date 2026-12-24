import React from 'react';
import { useBackHandler } from './nav';
import { nativeTap } from './native-input';
import { usePlaybackPrefs, type CursorSpeed } from '../features/player/subtitle-audio-pref';

type CursorContextValue = {
  enabled: boolean;
  setEnabled: (v: boolean) => void;
  toggle: () => void;
};

const CursorContext = React.createContext<CursorContextValue>({
  enabled: false,
  setEnabled: () => {},
  toggle: () => {},
});

const recalled = new Map<string, string>();
let cursorEnabledGlobal = false;
let fallbackClick: ((x: number, y: number) => void) | null = null;
let spatialNavigationPaused = false;

export function setSpatialNavigationPaused(paused: boolean) {
  spatialNavigationPaused = paused;
}

export function recalledFocus(scope: string): string | null {
  return recalled.get(scope) ?? null;
}

export function isCursorOn(): boolean {
  return cursorEnabledGlobal;
}

export function setCursorFallback(fn: ((x: number, y: number) => void) | null) {
  fallbackClick = fn;
}

export function triggerCursorFallback(x: number, y: number) {
  fallbackClick?.(x, y);
}

export function useTvCursor() {
  return React.useContext(CursorContext);
}

/**
 * Pointer speed as a fraction of the screen width per second, so it feels the same on any TV.
 * It starts slow (a tap moves a few pixels, good for precision) and speeds up the longer an arrow is held.
 */
const SPEED_PROFILE: Record<CursorSpeed, { base: number; max: number; accel: number }> = {
  slow: { base: 0.09, max: 0.28, accel: 0.22 },
  normal: { base: 0.14, max: 0.44, accel: 0.36 },
  fast: { base: 0.21, max: 0.68, accel: 0.55 },
};

let menuKeyClaimed = false;
/**
 * The player screen owns the remote's Menu button (it opens the player drawer). While claimed, Menu no longer
 * toggles the pointer, so the drawer and the pointer can never open together.
 */
export function claimMenuKey(claimed: boolean) {
  menuKeyClaimed = claimed;
}

function isVisibleElement(el: HTMLElement): boolean {
  if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
  const r = el.getBoundingClientRect();
  return r.width > 2 && r.height > 2;
}

function getActiveFocusRoot(): ParentNode {
  const traps = Array.from(document.querySelectorAll<HTMLElement>('[data-focus-trap="true"]')).filter(
    isVisibleElement,
  );
  return traps.length ? traps[traps.length - 1] : document;
}

/**
 * Geometric 2D TV D-pad spatial focus engine.
 * Finds the best candidate in the pressed direction with same-row affinity and smooth scrollIntoView.
 */
function moveSpatialFocus(dir: 'left' | 'right' | 'up' | 'down'): boolean {
  const root = getActiveFocusRoot();
  const candidates = Array.from(root.querySelectorAll<HTMLElement>('[data-focusable="true"]')).filter(
    isVisibleElement,
  );
  if (!candidates.length) return false;

  const active = document.activeElement as HTMLElement | null;
  const current = active && candidates.includes(active) ? active : null;

  if (!current) {
    const pref = candidates.find((c) => c.dataset.preferred === 'true') ?? candidates[0];
    pref.focus({ preventScroll: true });
    pref.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    return true;
  }

  const cr = current.getBoundingClientRect();
  const cx = cr.left + cr.width / 2;
  const cy = cr.top + cr.height / 2;
  const curRow = current.dataset.rowId;
  const curZone = current.dataset.zone;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const dx = x - cx;
    const dy = y - cy;

    let primary = 0;
    let perp = 0;

    if (dir === 'right') {
      if (dx <= 6) continue;
      primary = dx;
      perp = Math.abs(dy);
    } else if (dir === 'left') {
      if (dx >= -6) continue;
      primary = -dx;
      perp = Math.abs(dy);
    } else if (dir === 'down') {
      if (dy <= 6) continue;
      primary = dy;
      perp = Math.abs(dx);
    } else {
      if (dy >= -6) continue;
      primary = -dy;
      perp = Math.abs(dx);
    }

    const targetRow = el.dataset.rowId;
    const targetZone = el.dataset.zone;
    if ((dir === 'left' || dir === 'right') && curRow && targetRow && curRow !== targetRow) {
      continue;
    }

    const perpWeight = dir === 'left' || dir === 'right' ? 4.2 : 2.1;
    let score = primary + perp * perpWeight;

    if (curRow && targetRow === curRow) score *= 0.72;
    if (dir === 'left' && curZone !== 'rail' && targetZone === 'rail' && el.dataset.activeTab === 'true') {
      score *= 0.55;
    }
    if (dir === 'right' && curZone === 'rail' && targetZone !== 'rail') {
      score *= 0.8;
    }

    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  if (!best) return false;

  // Rule 1: moving up or down into a different row always lands on that row's first item
  // (or its marked entry item, such as the selected season), never on whatever sits closest sideways.
  // Grids and on-screen keyboards keep the column instead, because there the column is the point.
  if (dir === 'up' || dir === 'down') {
    const b: HTMLElement = best;
    const row = b.dataset.rowId;
    const zone = b.dataset.zone;
    if (row && row !== curRow && zone !== 'grid' && zone !== 'modal' && zone !== 'rail' && !row.startsWith('kbd')) {
      const inRow = candidates.filter((c) => c.dataset.rowId === row);
      best = inRow.find((c) => c.dataset.entry === 'true') ?? inRow[0] ?? best;
    }
  }
  // Rule 2: Left from the first item of a row goes to the first tab, not the nearest one.
  if (dir === 'left' && (best as HTMLElement).dataset.zone === 'rail') {
    best = candidates.find((c) => c.dataset.zone === 'rail') ?? best;
  }

  best.focus({ preventScroll: true });
  best.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  return true;
}

export function TvCursorProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabledState] = React.useState(false);
  const [clicking, setClicking] = React.useState(false);
  const [idleDim, setIdleDim] = React.useState(false);
  const prefs = usePlaybackPrefs();

  const posRef = React.useRef({ x: 640, y: 360 });
  const dotRef = React.useRef<HTMLDivElement>(null);
  const heldRef = React.useRef({ left: false, right: false, up: false, down: false });
  const holdStartRef = React.useRef(0);
  const idleTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const speedRef = React.useRef<CursorSpeed>(prefs.cursorSpeed);
  speedRef.current = prefs.cursorSpeed;

  const pokeCursor = React.useCallback(() => {
    setIdleDim(false);
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => setIdleDim(true), 2200);
  }, []);

  const setEnabled = React.useCallback(
    (v: boolean) => {
      cursorEnabledGlobal = v;
      setEnabledState(v);
      if (v && typeof window !== 'undefined') {
        posRef.current = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
        heldRef.current = { left: false, right: false, up: false, down: false };
        pokeCursor();
      } else if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }
    },
    [pokeCursor],
  );

  const toggle = React.useCallback(() => {
    setEnabled(!cursorEnabledGlobal);
  }, [setEnabled]);

  React.useEffect(
    () => () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    },
    [],
  );

  useBackHandler(() => {
    if (!cursorEnabledGlobal) return false;
    setEnabled(false);
    return true;
  }, true);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';

      if ((e.key === 'ContextMenu' || (e.key === 'c' && e.altKey)) && !isInput) {
        e.preventDefault();
        if (e.key === 'ContextMenu' && menuKeyClaimed) return;
        toggle();
        return;
      }

      if (cursorEnabledGlobal) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (!heldRef.current.left) holdStartRef.current = performance.now();
          heldRef.current.left = true;
          pokeCursor();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          if (!heldRef.current.right) holdStartRef.current = performance.now();
          heldRef.current.right = true;
          pokeCursor();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (!heldRef.current.up) holdStartRef.current = performance.now();
          heldRef.current.up = true;
          pokeCursor();
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (!heldRef.current.down) holdStartRef.current = performance.now();
          heldRef.current.down = true;
          pokeCursor();
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          pokeCursor();
          const { x, y } = posRef.current;
          setClicking(true);
          setTimeout(() => setClicking(false), 140);
          const hit = document.elementFromPoint(x, y) as HTMLElement | null;
          if (hit && hit.tagName !== 'IFRAME') {
            hit.focus?.();
            hit.click?.();
          } else {
            const fx = x / window.innerWidth;
            const fy = y / window.innerHeight;
            void nativeTap(fx, fy).then((ok) => {
              if (!ok) triggerCursorFallback(fx, fy);
            });
          }
        }
        return;
      }

      // Synthetic Enter from Android TV D-pad bridge activates the focused control
      if (e.key === 'Enter' && !isInput && !e.isTrusted) {
        const a = document.activeElement as HTMLElement | null;
        if (
          a &&
          a !== document.body &&
          (a.tagName === 'BUTTON' || a.tagName === 'A' || a.getAttribute('role') === 'button')
        ) {
          e.preventDefault();
          a.click();
          return;
        }
      }

      if (spatialNavigationPaused) return;
      if (isInput && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;

      if (e.key === 'ArrowLeft') {
        if (moveSpatialFocus('left')) e.preventDefault();
      } else if (e.key === 'ArrowRight') {
        if (moveSpatialFocus('right')) e.preventDefault();
      } else if (e.key === 'ArrowUp') {
        if (moveSpatialFocus('up')) e.preventDefault();
      } else if (e.key === 'ArrowDown') {
        if (moveSpatialFocus('down')) e.preventDefault();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') heldRef.current.left = false;
      if (e.key === 'ArrowRight') heldRef.current.right = false;
      if (e.key === 'ArrowUp') heldRef.current.up = false;
      if (e.key === 'ArrowDown') heldRef.current.down = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [toggle, pokeCursor]);

  React.useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const h = heldRef.current;
      let vx = (h.right ? 1 : 0) - (h.left ? 1 : 0);
      let vy = (h.down ? 1 : 0) - (h.up ? 1 : 0);

      if (vx !== 0 || vy !== 0) {
        const len = Math.hypot(vx, vy);
        vx /= len;
        vy /= len;
        const holdSec = Math.max(0, (now - holdStartRef.current) / 1000);
        const profile = SPEED_PROFILE[speedRef.current] ?? SPEED_PROFILE.normal;
        const w = window.innerWidth;
        // first 0.2 s at about half speed: a quick tap is a precise nudge
        const fine = holdSec < 0.2 ? 0.55 : 1;
        const speed = Math.min(profile.max, profile.base + holdSec * profile.accel) * w * fine;
        posRef.current.x = Math.max(8, Math.min(window.innerWidth - 8, posRef.current.x + vx * speed * dt));
        posRef.current.y = Math.max(8, Math.min(window.innerHeight - 8, posRef.current.y + vy * speed * dt));
      }

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${posRef.current.x}px, ${posRef.current.y}px, 0)`;
      }
      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [enabled]);

  const value = React.useMemo(() => ({ enabled, setEnabled, toggle }), [enabled, setEnabled, toggle]);

  return (
    <CursorContext.Provider value={value}>
      {children}
      {enabled ? (
        <div
          ref={dotRef}
          className={`pointer-events-none fixed top-0 left-0 z-[130] will-change-transform transition-opacity duration-300 ${
            idleDim ? 'opacity-25' : 'opacity-100'
          }`}
          style={{
            transform: `translate3d(${posRef.current.x}px, ${posRef.current.y}px, 0)`,
          }}
        >
          <div
            className={`-ml-2.5 -mt-2.5 w-5 h-5 rounded-full border-[1.5px] border-[var(--lt-accent)] bg-black/35 shadow-[0_2px_10px_rgba(0,0,0,0.65)] flex items-center justify-center transition-transform duration-100 ${
              clicking ? 'scale-75 bg-[var(--lt-accent)]/50' : 'scale-100'
            }`}
          >
            <div className="w-1.5 h-1.5 rounded-full bg-white" />
          </div>
        </div>
      ) : null}
    </CursorContext.Provider>
  );
}

export function Focusable({
  children,
  onPress,
  onLongPress,
  onFocus,
  scope,
  fid,
  rowId,
  zone,
  activeTab,
  preferred,
  entry,
  className = '',
  focusedClassName = '',
  grow = 1.04,
  title,
}: {
  children: React.ReactNode | ((focused: boolean) => React.ReactNode);
  onPress?: () => void;
  onLongPress?: () => void;
  onFocus?: () => void;
  scope?: string;
  fid?: string;
  rowId?: string;
  zone?: 'rail' | 'hero' | 'row' | 'grid' | 'modal';
  activeTab?: boolean;
  preferred?: boolean;
  /** When D-pad focus enters this row from above or below, land here instead of on the first item. */
  entry?: boolean;
  className?: string;
  focusedClassName?: string;
  grow?: number;
  title?: string;
}) {
  const [focused, setFocused] = React.useState(false);
  const btnRef = React.useRef<HTMLButtonElement>(null);
  const holdTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPress = React.useRef(false);

  React.useEffect(() => {
    if (preferred && btnRef.current) {
      btnRef.current.focus({ preventScroll: true });
    }
  }, [preferred]);

  React.useEffect(() => {
    return () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
    };
  }, []);

  const handleFocus = () => {
    setFocused(true);
    if (scope && fid) recalled.set(scope, fid);
    onFocus?.();
  };

  const handleBlur = () => {
    setFocused(false);
  };

  const startHold = () => {
    if (!onLongPress) return;
    didLongPress.current = false;
    holdTimer.current = setTimeout(() => {
      didLongPress.current = true;
      onLongPress();
    }, 650);
  };

  const cancelHold = () => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };

  const handleClick = () => {
    if (didLongPress.current) {
      didLongPress.current = false;
      return;
    }
    onPress?.();
  };

  return (
    <button
      ref={btnRef}
      type="button"
      title={title}
      data-focusable="true"
      data-row-id={rowId}
      data-zone={zone}
      data-active-tab={activeTab ? 'true' : undefined}
      data-preferred={preferred ? 'true' : undefined}
      data-entry={entry ? 'true' : undefined}
      onClick={handleClick}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onMouseEnter={() => {
        setFocused(true);
        if (scope && fid) recalled.set(scope, fid);
        onFocus?.();
      }}
      onMouseLeave={() => setFocused(false)}
      onMouseDown={startHold}
      onMouseUp={cancelHold}
      onContextMenu={
        onLongPress
          ? (e) => {
              e.preventDefault();
              onLongPress();
            }
          : undefined
      }
      style={focused && grow !== 1 ? { transform: `scale3d(${grow}, ${grow}, 1)` } : undefined}
      className={`cursor-pointer select-none text-left outline-none will-change-transform transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] ${className} ${
        focused ? focusedClassName : ''
      }`}
    >
      {typeof children === 'function' ? children(focused) : children}
    </button>
  );
}

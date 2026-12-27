import React from 'react';
import { useBackHandler } from './nav';
import { nativeTap, openInputKeyboard } from './native-input';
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

function focusElement(el: HTMLElement): true {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  return true;
}

const ENTRY_ROWS = new Set([
  'title-seasons',
  'title-episodes',
  'title-anime-ranges',
  'title-anime-eps',
]);

function pickGroupEntry(rowId: string | undefined, els: HTMLElement[]): HTMLElement {
  if (rowId && ENTRY_ROWS.has(rowId)) {
    return els.find((c) => c.dataset.entry === 'true') ?? els[0];
  }
  return els[0];
}

/**
 * Splits a DOM-ordered list of focusables into visual rows based on vertical position.
 */
function clusterVisualRows(els: HTMLElement[]): HTMLElement[][] {
  const rows: { top: number; els: HTMLElement[] }[] = [];
  for (const el of els) {
    const top = el.getBoundingClientRect().top;
    const hit = rows.find((r) => Math.abs(r.top - top) < 28);
    if (hit) {
      hit.els.push(el);
    } else {
      rows.push({ top, els: [el] });
    }
  }
  return rows.map((r) => r.els);
}

/**
 * Groups elements by rowId in strict DOM appearance order.
 */
function buildGroups(els: HTMLElement[]): { key: string; rowId?: string; els: HTMLElement[] }[] {
  const groups: { key: string; rowId?: string; els: HTMLElement[] }[] = [];
  const byRow = new Map<string, { key: string; rowId?: string; els: HTMLElement[] }>();
  let anon = 0;
  for (const el of els) {
    const rowId = el.dataset.rowId;
    if (rowId) {
      let g = byRow.get(rowId);
      if (!g) {
        g = { key: rowId, rowId, els: [] };
        byRow.set(rowId, g);
        groups.push(g);
      }
      g.els.push(el);
    } else {
      groups.push({ key: `__anon_${anon++}`, els: [el] });
    }
  }
  return groups;
}

/**
 * Unified strict sequential DOM-order TV D-pad focus engine applied app-wide:
 * - Left / Right walk strictly in DOM order (wrapping cleanly across multi-row grids & chips).
 * - Up / Down step strictly by visual column inside multi-row grids & keyboards.
 * - Crossing into a different row/grid lands on its first item (or resume entry for title episodes).
 * - Left from the first item returns to the on-screen keyboard (Search) or the left Rail.
 */
let lastKbdKey: HTMLElement | null = null;

function moveSpatialFocus(dir: 'left' | 'right' | 'up' | 'down'): boolean {
  const root = getActiveFocusRoot();
  const inModal = root !== document;
  const candidates = Array.from(root.querySelectorAll<HTMLElement>('[data-focusable="true"]')).filter(
    isVisibleElement,
  );
  if (!candidates.length) return false;

  const active = document.activeElement as HTMLElement | null;
  const current = active && candidates.includes(active) ? active : null;

  if (!current) {
    const pref = candidates.find((c) => c.dataset.preferred === 'true') ?? candidates[0];
    return focusElement(pref);
  }

  const rail = inModal ? [] : candidates.filter((c) => c.dataset.zone === 'rail');
  const kbd = inModal ? [] : candidates.filter((c) => c.dataset.rowId?.startsWith('kbd-'));
  const main = inModal
    ? candidates
    : candidates.filter((c) => c.dataset.zone !== 'rail' && !c.dataset.rowId?.startsWith('kbd-'));

  const isRail = !inModal && current.dataset.zone === 'rail';
  const isKbd = !inModal && !!current.dataset.rowId?.startsWith('kbd-');
  if (isKbd) lastKbdKey = current;
  const backToKeyboard = (): boolean => {
    const key = lastKbdKey && kbd.includes(lastKbdKey) ? lastKbdKey : kbd[0];
    return key ? focusElement(key) : false;
  };

  // 1. Left Rail: strictly sequential vertical navigation, Right enters active screen.
  if (isRail) {
    const idx = rail.indexOf(current);
    if (idx < 0) return false;
    if (dir === 'down') {
      const next = rail[idx + 1];
      return next ? focusElement(next) : false;
    }
    if (dir === 'up') {
      const prev = rail[idx - 1];
      return prev ? focusElement(prev) : false;
    }
    if (dir === 'right') {
      const target =
        kbd.find((c) => c.dataset.preferred === 'true') ??
        main.find((c) => c.dataset.preferred === 'true') ??
        kbd[0] ??
        main[0];
      return target ? focusElement(target) : false;
    }
    return false;
  }

  // 2. Search on-screen keyboard: strict grid order, Left edge -> Rail, Right edge -> Main results.
  if (isKbd) {
    const vRows = clusterVisualRows(kbd);
    const rIdx = vRows.findIndex((r) => r.includes(current));
    if (rIdx < 0) return false;
    const row = vRows[rIdx];
    const cIdx = row.indexOf(current);

    if (dir === 'right') {
      if (cIdx < row.length - 1) return focusElement(row[cIdx + 1]);
      const target =
        main.find((c) => c.dataset.preferred === 'true') ??
        main.find((c) => c.dataset.rowId === 'search-results') ??
        main[0];
      return target ? focusElement(target) : false;
    }
    if (dir === 'left') {
      if (cIdx > 0) return focusElement(row[cIdx - 1]);
      return rail[0] ? focusElement(rail[0]) : false;
    }
    if (dir === 'down') {
      if (rIdx + 1 < vRows.length) {
        const nextRow = vRows[rIdx + 1];
        return focusElement(nextRow[Math.min(cIdx, nextRow.length - 1)]);
      }
      return false;
    }
    if (dir === 'up') {
      if (rIdx - 1 >= 0) {
        const prevRow = vRows[rIdx - 1];
        return focusElement(prevRow[Math.min(cIdx, prevRow.length - 1)]);
      }
      return false;
    }
  }

  // 3. Main content & modals: strict sequential order within each row/grid + ordered vertical row stepping.
  const groups = buildGroups(main);
  const gIdx = groups.findIndex((g) => g.els.includes(current));
  if (gIdx < 0) return false;

  const group = groups[gIdx];
  const curRow = group.rowId;
  const idx = group.els.indexOf(current);

  if (dir === 'right') {
    if (idx + 1 < group.els.length) {
      return focusElement(group.els[idx + 1]);
    }
    if (curRow === 'anime-seasons') {
      const yrs = groups.find((g) => g.rowId === 'anime-years');
      if (yrs?.els.length) return focusElement(yrs.els[0]);
    }
    return false;
  }

  if (dir === 'left') {
    // Search: every card in the first column steps back to the keyboard, not to the end of the row above.
    if (kbd.length) {
      const vr = clusterVisualRows(group.els);
      const row = vr.find((r) => r.includes(current));
      if (row && row[0] === current) return backToKeyboard();
    }
    if (idx > 0) {
      return focusElement(group.els[idx - 1]);
    }
    if (curRow === 'anime-years') {
      const seasons = groups.find((g) => g.rowId === 'anime-seasons');
      if (seasons?.els.length) return focusElement(seasons.els[seasons.els.length - 1]);
    }
    if (kbd.length) return backToKeyboard();
    if (!inModal && rail.length) return focusElement(rail[0]);
    return false;
  }

  // Vertical stepping inside multi-row grids / wrapped chip rows
  const vRows = clusterVisualRows(group.els);
  const rIdx = vRows.findIndex((r) => r.includes(current));
  const cIdx = rIdx >= 0 ? vRows[rIdx].indexOf(current) : 0;

  if (dir === 'down') {
    if (rIdx >= 0 && rIdx + 1 < vRows.length) {
      const nextRow = vRows[rIdx + 1];
      return focusElement(nextRow[Math.min(cIdx, nextRow.length - 1)]);
    }
    if (curRow === 'anime-seasons' || curRow === 'anime-years') {
      const grid = groups.find((g) => g.rowId === 'anime-season-grid');
      if (grid?.els.length) return focusElement(grid.els[0]);
    }
    const curTop = current.getBoundingClientRect().top;
    for (let k = gIdx + 1; k < groups.length; k += 1) {
      const target = groups[k];
      if (!target.els.length) continue;
      const tTop = target.els[0].getBoundingClientRect().top;
      if (tTop >= curTop - 4 && Math.abs(tTop - curTop) >= 24) {
        return focusElement(pickGroupEntry(target.rowId, target.els));
      }
    }
    return false;
  }

  if (dir === 'up') {
    if (rIdx > 0) {
      const prevRow = vRows[rIdx - 1];
      return focusElement(prevRow[Math.min(cIdx, prevRow.length - 1)]);
    }
    if (curRow === 'anime-years') {
      const mode = groups.find((g) => g.rowId === 'anime-mode');
      if (mode?.els.length) return focusElement(mode.els[0]);
    }
    const curTop = current.getBoundingClientRect().top;
    for (let k = gIdx - 1; k >= 0; k -= 1) {
      const target = groups[k];
      if (!target.els.length) continue;
      const tTop = target.els[0].getBoundingClientRect().top;
      if (tTop <= curTop + 4 && Math.abs(tTop - curTop) >= 24) {
        return focusElement(pickGroupEntry(target.rowId, target.els));
      }
    }
    return false;
  }

  return false;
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
            if (hit.tagName === 'INPUT' || hit.tagName === 'TEXTAREA') {
              openInputKeyboard(hit as HTMLInputElement | HTMLTextAreaElement);
            } else {
              hit.focus?.();
              hit.click?.();
            }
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

      // OK on a focused text box: the D-pad bridge sends a synthetic Enter, so Android never opens
      // the keyboard by itself. Trigger a real touch tap on the box and keep DOM focus pinned.
      const activeEl = document.activeElement as HTMLElement | null;
      const focusedInput = (isInput ? target : activeEl) as HTMLInputElement | HTMLTextAreaElement | null;
      const onTextBox =
        !!focusedInput &&
        (focusedInput.tagName === 'INPUT' || focusedInput.tagName === 'TEXTAREA') &&
        !focusedInput.readOnly &&
        !focusedInput.disabled;
      if (e.key === 'Enter' && !e.isTrusted && onTextBox && focusedInput) {
        e.preventDefault();
        openInputKeyboard(focusedInput);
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
      if (activeEl?.dataset.scrub === 'true' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;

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

type NativeBridge = {
  tap?: (fx: number, fy: number) => void;
  exitApp?: () => void;
  legacyStorage?: () => string;
  appVersion?: () => string;
  showKeyboard?: () => void;
  hideKeyboard?: () => void;
  promptText?: (id: string, title: string, initial: string, hint: string, maxLen: number, kind: string) => void;
};

/** Installed versionCode / versionName straight from Android, or null outside the TV shell. */
export function nativeAppVersion(): { code: number; name: string } | null {
  try {
    const raw = (window as unknown as { LauraTVNative?: { appVersion?: () => string } }).LauraTVNative?.appVersion?.();
    if (!raw) return null;
    const [c, n] = raw.split('|');
    const code = Number.parseInt(c, 10);
    return Number.isFinite(code) ? { code, name: n || '' } : null;
  } catch {
    return null;
  }
}

function bridge(): NativeBridge | undefined {
  return (window as unknown as { LauraTVNative?: NativeBridge }).LauraTVNative;
}

/** True when running inside the Android TV shell (real touch injection available). */
export function hasNativeTap(): boolean {
  return typeof bridge()?.tap === 'function';
}

/** Real touch tap at a screen fraction (0..1). Works inside cross-origin player iframes. */
export async function nativeTap(fx: number, fy: number): Promise<boolean> {
  try {
    const b = bridge();
    if (!b?.tap) return false;
    b.tap(Math.max(0, Math.min(1, fx)), Math.max(0, Math.min(1, fy)));
    return true;
  } catch {
    return false;
  }
}

/**
 * One-time import of data saved by the old React-Native build (continue watching, watchlist,
 * settings). The native shell returns it once, then never again. Existing keys are never overwritten.
 */
export function migrateLegacyStorage(): void {
  try {
    const raw = bridge()?.legacyStorage?.();
    if (!raw) return;
    const data = JSON.parse(raw) as Record<string, unknown>;
    for (const key of Object.keys(data)) {
      if (window.localStorage.getItem(key) === null && typeof data[key] === 'string') {
        window.localStorage.setItem(key, data[key] as string);
      }
    }
  } catch {
    // ignore
  }
}

/** Open the Android on-screen keyboard for the focused text box (needs the native shell from 1.10.4 on). */
export function showNativeKeyboard(): boolean {
  try {
    const b = bridge();
    if (!b?.showKeyboard) return false;
    b.showKeyboard();
    return true;
  } catch {
    return false;
  }
}

export function hideNativeKeyboard(): void {
  try {
    bridge()?.hideKeyboard?.();
  } catch {
    // ignore
  }
}

/** True when the shell can show its own native text box (from TV 1.12.0). */
export function hasNativePrompt(): boolean {
  return typeof bridge()?.promptText === 'function';
}

const pending = new Map<string, (text: string | null) => void>();
let promptSeq = 0;
let promptOpen = false;

if (typeof window !== 'undefined') {
  (window as unknown as { __nativeTextResult?: (id: string, text: string | null) => void }).__nativeTextResult = (id, text) => {
    const done = pending.get(id);
    pending.delete(id);
    done?.(text);
  };
}

/** Asks Android for a line of text in a native dialog. Resolves null when cancelled or unavailable. */
export function promptNativeText(opts: { title: string; initial?: string; hint?: string; maxLength?: number; kind?: string }): Promise<string | null> {
  const b = bridge();
  if (!b?.promptText) return Promise.resolve(null);
  const id = `p${++promptSeq}`;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    try {
      b.promptText!(id, opts.title, opts.initial ?? '', opts.hint ?? '', opts.maxLength ?? 0, opts.kind ?? 'text');
    } catch {
      pending.delete(id);
      resolve(null);
    }
  });
}

function setNativeValue(box: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const proto = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  // React tracks the value itself, so go through the real setter and then fire a normal input event.
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(box, text);
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Edits a text box on the TV. With the 1.12.0 shell this opens a native Android text dialog, which
 * works with any remote. Older shells fall back to tapping the box so the WebView keyboard opens.
 */
export function openInputKeyboard(box: HTMLInputElement | HTMLTextAreaElement): void {
  if (hasNativePrompt()) {
    if (promptOpen) return;
    promptOpen = true;
    const label =
      box.getAttribute('aria-label') || box.getAttribute('placeholder') || box.name || 'Type here';
    const kind = box instanceof HTMLInputElement ? box.type : 'text';
    void promptNativeText({
      title: label,
      initial: box.value,
      hint: box.getAttribute('placeholder') ?? '',
      maxLength: box.maxLength > 0 ? box.maxLength : 0,
      kind,
    }).then((text) => {
      promptOpen = false;
      if (text !== null && box.isConnected) setNativeValue(box, text);
      if (box.isConnected) box.focus({ preventScroll: true });
    });
    return;
  }
  openWebViewKeyboard(box);
}

/**
 * Opens the TV on-screen keyboard for a text input without losing DOM focus.
 * Uses a real touchscreen tap on the input bounds so Chromium creates a valid InputConnection,
 * and falls back to showNativeKeyboard() only when native tap isn't available (avoids older
 * shells calling requestFocusFromTouch() which can drop input focus).
 */
function openWebViewKeyboard(box: HTMLInputElement | HTMLTextAreaElement): void {
  box.focus({ preventScroll: true });
  const r = box.getBoundingClientRect();
  const canTap =
    hasNativeTap() &&
    r.width > 2 &&
    r.height > 2 &&
    typeof window !== 'undefined' &&
    window.innerWidth > 0 &&
    window.innerHeight > 0;

  if (canTap) {
    const fx = (r.left + r.width / 2) / window.innerWidth;
    const fy = (r.top + r.height / 2) / window.innerHeight;
    void nativeTap(fx, fy);
    window.setTimeout(() => {
      if (box.isConnected && document.activeElement !== box) {
        box.focus({ preventScroll: true });
      }
    }, 180);
    return;
  }

  showNativeKeyboard();
  window.setTimeout(() => {
    if (box.isConnected && document.activeElement !== box) {
      box.focus({ preventScroll: true });
    }
  }, 120);
}

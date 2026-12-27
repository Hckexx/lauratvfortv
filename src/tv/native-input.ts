type NativeBridge = {
  tap?: (fx: number, fy: number) => void;
  exitApp?: () => void;
  legacyStorage?: () => string;
  appVersion?: () => string;
  showKeyboard?: () => void;
  hideKeyboard?: () => void;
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

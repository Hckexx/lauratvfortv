import { NativeModules } from 'react-native';

/**
 * Real screen taps (see modules/tv-input). Returns false when the native part is not in this build,
 * so callers can fall back to a script click.
 */
const mod: { tap?: (x: number, y: number) => Promise<boolean> } | undefined = (NativeModules as any).TvInput;

export const hasNativeTap = (): boolean => typeof mod?.tap === 'function';

export async function nativeTap(fx: number, fy: number): Promise<boolean> {
  try {
    if (!mod?.tap) return false;
    return !!(await mod.tap(fx, fy));
  } catch {
    return false;
  }
}

import { supabaseHeaders } from '../utils/supabase-headers';
import { nativeAppVersion } from './native-input';

const URL_BASE = (
  import.meta.env.VITE_RELEASES_SUPABASE_URL ||
  import.meta.env.EXPO_PUBLIC_RELEASES_SUPABASE_URL
)?.trim();
const KEY = (
  import.meta.env.VITE_RELEASES_SUPABASE_ANON_KEY ||
  import.meta.env.EXPO_PUBLIC_RELEASES_SUPABASE_ANON_KEY
)?.trim();

export type TvRelease = {
  versionCode: number;
  versionName: string;
  notes: string | null;
  link: string | null;
  mandatory: boolean;
};

const BUILT_IN = { code: 13, name: '1.7.0' };
export const installedVersion = () => nativeAppVersion() ?? BUILT_IN;

/**
 * Looks for the newest row with platform "tv" in the releases table.
 * No row (or no Supabase configured) simply means "no update info".
 */
export async function fetchLatestTvRelease(): Promise<TvRelease | null> {
  if (!URL_BASE || !KEY) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const origin = new URL(URL_BASE).origin;
    const res = await fetch(
      `${origin}/rest/v1/app_releases?select=*&platform=eq.tv&is_active=eq.true&order=version_code.desc&limit=1`,
      { headers: supabaseHeaders(KEY, { Accept: 'application/json' }), signal: ctrl.signal },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as any[];
    const r = Array.isArray(rows) ? rows[0] : null;
    if (!r || typeof r.version_code !== 'number' || typeof r.version_name !== 'string') return null;
    return {
      versionCode: r.version_code,
      versionName: r.version_name,
      notes: typeof r.release_notes === 'string' ? r.release_notes : null,
      link:
        typeof r.apk_path === 'string' &&
        /^https:\/\//i.test(r.apk_path) &&
        !/LauraTV\.apk$/i.test(r.apk_path.split('?')[0]) // never offer the phone build to a TV
          ? r.apk_path
          : null,
      mandatory: r.is_mandatory === true,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

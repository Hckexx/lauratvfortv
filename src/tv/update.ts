import * as Application from 'expo-application';
import { supabaseHeaders } from '../utils/supabase-headers';

const URL_BASE = process.env.EXPO_PUBLIC_RELEASES_SUPABASE_URL?.trim();
const KEY = process.env.EXPO_PUBLIC_RELEASES_SUPABASE_ANON_KEY?.trim();

export type TvRelease = {
  versionCode: number;
  versionName: string;
  notes: string | null;
  link: string | null;
  mandatory: boolean;
};

export const installedVersion = () => ({
  code: Number(Application.nativeBuildVersion) || 0,
  name: Application.nativeApplicationVersion ?? '1.0.0',
});

/**
 * Looks for the newest row with platform "tv" in your releases table. The phone app only ever reads "android"
 * rows, so TV and phone releases never mix. No row (or no Supabase set up) simply means "no update info".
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
      link: typeof r.apk_path === 'string' && /^https:\/\//i.test(r.apk_path) ? r.apk_path : null,
      mandatory: r.is_mandatory === true,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

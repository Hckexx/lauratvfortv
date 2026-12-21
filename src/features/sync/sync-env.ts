// TV app (Vite): VITE_* or EXPO_PUBLIC_* from .env, same names as the presence heartbeat.
export const syncEnv = () => ({
  url: (import.meta.env.VITE_RELEASES_SUPABASE_URL || import.meta.env.EXPO_PUBLIC_RELEASES_SUPABASE_URL || '').trim(),
  key: (import.meta.env.VITE_RELEASES_SUPABASE_ANON_KEY || import.meta.env.EXPO_PUBLIC_RELEASES_SUPABASE_ANON_KEY || '').trim(),
});
export const SYNC_PLATFORM = 'tv';

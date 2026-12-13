/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_RELEASES_SUPABASE_URL?: string;
  readonly VITE_RELEASES_SUPABASE_ANON_KEY?: string;
  readonly EXPO_PUBLIC_API_BASE_URL?: string;
  readonly EXPO_PUBLIC_RELEASES_SUPABASE_URL?: string;
  readonly EXPO_PUBLIC_RELEASES_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

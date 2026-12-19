import { supabaseHeaders } from '../utils/supabase-headers';
import { installedVersion } from './update';

// Anonymous "active users" heartbeat for LauraAdmin: random per-install id, platform "tv", build number. No personal data.
const URL_BASE = (
  import.meta.env.VITE_RELEASES_SUPABASE_URL || import.meta.env.EXPO_PUBLIC_RELEASES_SUPABASE_URL
)?.trim();
const KEY = (
  import.meta.env.VITE_RELEASES_SUPABASE_ANON_KEY || import.meta.env.EXPO_PUBLIC_RELEASES_SUPABASE_ANON_KEY
)?.trim();
const ID_KEY = 'lauratv.presence.deviceId';
const INTERVAL_MS = 2 * 60 * 1000;

function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function deviceId(): string {
  try {
    const existing = window.localStorage.getItem(ID_KEY);
    if (existing) return existing;
    const id = uuid();
    window.localStorage.setItem(ID_KEY, id);
    return id;
  } catch {
    return uuid();
  }
}

async function beat(): Promise<void> {
  if (!URL_BASE || !KEY) return;
  try {
    const origin = new URL(URL_BASE).origin;
    await fetch(`${origin}/rest/v1/rpc/app_heartbeat`, {
      method: 'POST',
      headers: supabaseHeaders(KEY, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ p_device: deviceId(), p_platform: 'tv', p_version: installedVersion().code }),
    });
  } catch {
    // never let analytics affect the app
  }
}

export function startPresence(): () => void {
  void beat();
  const t = setInterval(() => void beat(), INTERVAL_MS);
  return () => clearInterval(t);
}

/**
 * Headers for Supabase REST calls.
 * Legacy anon keys are JWTs and go in both `apikey` and `Authorization: Bearer`.
 * The newer `sb_publishable_...` keys are NOT JWTs and must only be sent as `apikey`.
 * This lets either key work, so switching before the legacy keys retire needs no code change.
 */
export function supabaseHeaders(key: string, extra: Record<string, string> = {}): Record<string, string> {
  const isJwt = /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(key);
  return { apikey: key, ...(isJwt ? { Authorization: `Bearer ${key}` } : {}), ...extra };
}

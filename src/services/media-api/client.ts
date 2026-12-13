import { config } from '../../config/env';
import { trackServerRequest } from './server-status';

// Render's free tier can need ~30s to wake up, so be patient before giving up.
const TIMEOUT_MS = 45_000;

/** GET a path on the LauraTV server and return the parsed JSON. Retries once on network errors. */
export async function serverRequest<T = any>(path: string, attempt = 0): Promise<T> {
  return trackServerRequest(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${config.apiBaseUrl}${path}`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`API error: ${response.status} from ${path}`);
      return (await response.json()) as T;
    } catch (error) {
      if (attempt < 1 && error instanceof TypeError) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        return serverRequest<T>(path, attempt + 1);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  });
}

/** Like serverRequest but hands back non-2xx answers (status + body) instead of throwing. Network errors still throw. */
export async function serverRequestWithStatus(path: string): Promise<{ status: number; json: any }> {
  return trackServerRequest(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${config.apiBaseUrl}${path}`, { headers: { Accept: 'application/json' }, signal: controller.signal });
      let json: any = null;
      try { json = await response.json(); } catch { /* empty or non-JSON body */ }
      return { status: response.status, json };
    } finally {
      clearTimeout(timer);
    }
  });
}

export const fetchFromAPI = serverRequest;

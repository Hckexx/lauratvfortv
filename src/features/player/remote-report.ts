import { supabaseHeaders } from '../../utils/supabase-headers';
import { SYNC_PLATFORM, syncEnv } from '../sync/sync-env';
import { deviceId } from '../sync/sync-service';
import { installedVersion } from '../../tv/update';
import type { StreamIssueReport } from './report-store';

/** Sends the TV's "Report" to LauraAdmin (Reports screen). Title, server and reason only, with a random install id. */
export async function sendRemoteReport(r: Omit<StreamIssueReport, 'id' | 'createdAt'>): Promise<void> {
  const { url, key } = syncEnv();
  if (!url || !key) return;
  try {
    await fetch(`${new URL(url).origin}/rest/v1/rpc/app_report`, {
      method: 'POST',
      headers: supabaseHeaders(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        p_device: await deviceId(),
        p_platform: SYNC_PLATFORM,
        p_version: installedVersion().code,
        p_title: r.title.slice(0, 160),
        p_subtitle: r.season !== undefined && r.episode !== undefined ? `S${r.season} E${r.episode}` : r.episode !== undefined ? `Episode ${r.episode}` : '',
        p_media_type: r.mediaType,
        p_media_id: String(r.mediaId),
        p_server: r.providerId,
        p_reason: r.reason,
        p_message: '',
      }),
    });
  } catch {
    // reporting must never break playback
  }
}

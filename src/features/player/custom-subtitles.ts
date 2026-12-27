export type SubtitleCue = {
  start: number;
  end: number;
  lines: string[];
};

export type StoredCustomSub = {
  name: string;
  offsetSec: number;
  enabled: boolean;
  cues: SubtitleCue[];
};

const STORAGE_PREFIX = 'lauratv:customsub:v1:';
const MAX_STORED_BYTES = 350_000;

function parseTimestamp(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  const parts = s.split(':');
  if (parts.length === 3) {
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const sec = Number(parts[2]);
    if (Number.isFinite(h) && Number.isFinite(m) && Number.isFinite(sec)) {
      return h * 3600 + m * 60 + sec;
    }
  } else if (parts.length === 2) {
    const m = Number(parts[0]);
    const sec = Number(parts[1]);
    if (Number.isFinite(m) && Number.isFinite(sec)) {
      return m * 60 + sec;
    }
  }
  return null;
}

function cleanCueLine(line: string): string {
  return line
    // Remove ASS/SSA override tags like {\an8} or {\pos(x,y)}
    .replace(/\{\\[^}]*\}/g, '')
    // Remove WebVTT/HTML inline formatting tags (rendered safely as plain text)
    .replace(/<\/?(?:i|b|u|c|v|ruby|rt|lang|font|span)(?:\.[^>\s]+)?(?:\s+[^>]*)?>/gi, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim();
}

/**
 * Parses standard .srt and .vtt subtitle text into sorted, plain-text SubtitleCue items.
 * Handles UTF-8 BOM, CRLF line endings, WEBVTT headers, NOTE/STYLE blocks, and cue IDs.
 */
export function parseSubtitleText(raw: string): SubtitleCue[] {
  if (!raw || !raw.trim()) return [];
  const normalized = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    if (!lines.length) continue;

    const first = lines[0].trim();
    if (
      first.startsWith('WEBVTT') ||
      first.startsWith('NOTE') ||
      first.startsWith('STYLE') ||
      first.startsWith('REGION')
    ) {
      continue;
    }

    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1) continue;

    const timeLine = lines[timeIdx];
    const arrowParts = timeLine.split('-->');
    if (arrowParts.length < 2) continue;

    const start = parseTimestamp(arrowParts[0].trim().split(/\s+/)[0] ?? '');
    const end = parseTimestamp(arrowParts[1].trim().split(/\s+/)[0] ?? '');
    if (start === null || end === null || end <= start) continue;

    const textLines = lines
      .slice(timeIdx + 1)
      .map(cleanCueLine)
      .filter((l) => l.length > 0);
    if (!textLines.length) continue;

    cues.push({ start, end, lines: textLines });
  }

  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return cues;
}

/**
 * Fast lookup of all cues active at `timeSec` (supports overlapping cues).
 */
export function getActiveCueLines(cues: SubtitleCue[], timeSec: number): string[] {
  if (!cues.length || !Number.isFinite(timeSec) || timeSec < 0) return [];

  // Binary search for the first cue whose start is <= timeSec + window
  let lo = 0;
  let hi = cues.length - 1;
  let first = cues.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].end >= timeSec) {
      first = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }

  const active: string[] = [];
  for (let i = first; i < cues.length; i += 1) {
    const c = cues[i];
    if (c.start > timeSec) break;
    if (timeSec >= c.start && timeSec <= c.end) {
      active.push(...c.lines);
    }
  }
  return active;
}

export function customSubKey(
  kind: string,
  id: number | string,
  season?: number,
  episode?: number,
): string {
  return `${STORAGE_PREFIX}${kind}:${id}:${season ?? ''}:${episode ?? ''}`;
}

export function loadStoredCustomSub(key: string): StoredCustomSub | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredCustomSub>;
    if (!parsed || !Array.isArray(parsed.cues) || typeof parsed.name !== 'string') return null;
    return {
      name: parsed.name,
      offsetSec: typeof parsed.offsetSec === 'number' && Number.isFinite(parsed.offsetSec) ? parsed.offsetSec : 0,
      enabled: parsed.enabled !== false,
      cues: parsed.cues,
    };
  } catch {
    return null;
  }
}

export function saveStoredCustomSub(key: string, sub: StoredCustomSub | null): void {
  try {
    if (!sub) {
      localStorage.removeItem(key);
      return;
    }
    const encoded = JSON.stringify(sub);
    if (encoded.length > MAX_STORED_BYTES) return;
    localStorage.setItem(key, encoded);
  } catch {
    // Ignore quota errors on low-storage TV devices
  }
}

import type { MediaItem } from '../types/media';
import type { AnimeItem } from '../services/jikan/types';
import type { ContinueWatchingRecord } from '../features/progress/types';
import { getPosterUrl } from '../services/media-api/helpers';
import { config } from '../config/env';

export type Kind = 'movie' | 'tv' | 'mal';

/** One thing you can focus and open, whatever it came from. */
export type TvItem = {
  key: string;
  kind: Kind;
  id: number;
  title: string;
  poster: string | null;
  backdrop: string | null;
  overview?: string;
  rating?: number;
  year?: string;
  /** Small accent line under the title, e.g. "S2 E5 · 2 days ago" on the New episodes row. */
  badge?: string;
  /** Continue Watching extras */
  resume?: { season?: number; episode?: number; label: string; percent?: number; timeLeft?: string };
};

export const tmdbBackdrop = (path?: string | null) => (path ? `${config.tmdbBackdropBase}${path}` : null);

export function fromMedia(m: MediaItem, forced?: Kind): TvItem | null {
  const kind: Kind = forced ?? (m.media_type === 'tv' ? 'tv' : 'movie');
  const title = m.title || m.name;
  if (!title || !m.id) return null;
  const date = m.release_date || m.first_air_date || '';
  return {
    key: `${kind}:${m.id}`,
    kind,
    id: m.id,
    title,
    poster: getPosterUrl(m.poster_path),
    backdrop: tmdbBackdrop(m.backdrop_path),
    overview: m.overview,
    rating: m.vote_average && m.vote_average > 0 ? m.vote_average : undefined,
    year: date ? date.slice(0, 4) : undefined,
  };
}

export function fromAnime(a: AnimeItem): TvItem {
  return {
    key: `mal:${a.malId}`,
    kind: 'mal',
    id: a.malId,
    title: a.title,
    poster: a.posterUrl,
    backdrop: a.bannerUrl,
    overview: a.synopsis,
    rating: a.score && a.score > 0 ? a.score : undefined,
    year: a.year ? String(a.year) : undefined,
  };
}

export type ResumeInfo = {
  season?: number;
  episode?: number;
  label: string;
  percent?: number;
  timeLeft?: string;
};

export function fromRecord(r: ContinueWatchingRecord): TvItem {
  const label =
    r.mediaType === 'tv' && r.season !== undefined && r.episode !== undefined
      ? `S${r.season} · E${r.episode}`
      : r.mediaType === 'mal' && r.episode !== undefined
      ? `Ep ${r.episode}`
      : 'Resume';
  const percent =
    r.positionSeconds !== undefined && r.durationSeconds && r.durationSeconds > 0
      ? Math.min(1, r.positionSeconds / r.durationSeconds)
      : undefined;
  let timeLeft: string | undefined;
  if (
    r.positionSeconds !== undefined &&
    r.durationSeconds !== undefined &&
    r.durationSeconds > r.positionSeconds
  ) {
    const mins = Math.max(1, Math.round((r.durationSeconds - r.positionSeconds) / 60));
    timeLeft = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m left` : `${mins}m left`;
  }
  const rawBackdrop = r.backdropPath;
  const backdrop = rawBackdrop
    ? /^https?:\/\//.test(rawBackdrop)
      ? rawBackdrop
      : tmdbBackdrop(rawBackdrop)
    : null;
  return {
    key: `cw:${r.mediaType}:${r.mediaId}`,
    kind: r.mediaType,
    id: r.mediaId,
    title: r.title,
    poster: getPosterUrl(r.posterPath),
    backdrop,
    resume: { season: r.season, episode: r.episode, label, percent, timeLeft },
  };
}

export const dedupe = (items: (TvItem | null)[]): TvItem[] => {
  const seen = new Set<string>();
  const out: TvItem[] = [];
  for (const it of items) {
    if (it && !seen.has(it.key)) { seen.add(it.key); out.push(it); }
  }
  return out;
};

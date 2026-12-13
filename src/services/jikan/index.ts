import { serverRequest, serverRequestWithStatus } from '../media-api/client';
import type { AnimeEpisode, AnimeItem, AnimeSeason } from './types';

export * from './types';

/**
 * All anime data comes from the LauraTV server (cached, rate-limit safe, with an AniList backup
 * when Jikan is down). The phone never talks to Jikan directly.
 */
async function serverGet<T>(path: string): Promise<T> {
  const json = await serverRequest<{ success?: boolean; data?: T }>(`/anime${path}`);
  if (!json?.success) throw new Error('Unexpected server response');
  return json.data as T;
}

export type AnimeHome = {
  airing: AnimeItem[];
  season: AnimeItem[];
  top: AnimeItem[];
  popular: AnimeItem[];
  upcoming: AnimeItem[];
};

export type AnimeDay = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

/** Every row of the Anime tab in one request. */
export const fetchAnimeHome = () => serverGet<AnimeHome>('/home');
export const fetchAiringAnime = () => serverGet<AnimeItem[]>('/airing');
export const fetchTopAnime = () => serverGet<AnimeItem[]>('/top');
export const fetchPopularAnime = () => serverGet<AnimeItem[]>('/popular');
export const fetchUpcomingAnime = () => serverGet<AnimeItem[]>('/upcoming');
export const fetchSeasonAnime = (year: number, season: AnimeSeason) =>
  serverGet<AnimeItem[]>(`/season/${year}/${season}`);
export const fetchAnimeSchedule = (day: AnimeDay) => serverGet<AnimeItem[]>(`/schedule?day=${day}`);
export const searchAnime = (query: string) =>
  serverGet<AnimeItem[]>(`/search?query=${encodeURIComponent(query.slice(0, 100))}`);
export const fetchAnimeDetails = (malId: number) => serverGet<AnimeItem>(`/${malId}`);
export const fetchAnimeEpisodes = (malId: number) => serverGet<AnimeEpisode[]>(`/${malId}/episodes`);

export type AnimeTmdbPlayback = {
  tmdbId: number;
  mediaType: 'tv' | 'movie';
  season?: number;
  episode?: number;
  title: string;
};

export type AnimeTmdbResult =
  | { ok: true; playback: AnimeTmdbPlayback }
  | { ok: false; code: string; message: string; retryable: boolean };

/**
 * Which TMDB title/season/episode plays this MAL anime episode. The server does the matching and
 * refuses anything it cannot confirm, so "not ok" means "no stream source", never "wrong show".
 */
export async function fetchAnimeTmdb(malId: number, episode: number): Promise<AnimeTmdbResult> {
  const { status, json } = await serverRequestWithStatus(`/anime/${malId}/tmdb?episode=${episode}`);
  if (status === 200 && json?.success && json.data?.tmdbId) return { ok: true, playback: json.data as AnimeTmdbPlayback };
  const code: string = json?.error?.code ?? `HTTP_${status}`;
  const message: string = json?.error?.message ?? 'Could not find a stream source for this episode.';
  // 5xx and "list still loading" are worth another try; NO_MAPPING and friends are final answers.
  const retryable = status >= 500 || code === 'MAPPING_UNAVAILABLE';
  return { ok: false, code, message, retryable };
}

export const SEASONS: { id: AnimeSeason; label: string }[] = [
  { id: 'winter', label: 'Winter' },
  { id: 'spring', label: 'Spring' },
  { id: 'summer', label: 'Summer' },
  { id: 'fall', label: 'Fall' },
];

export const currentSeason = (date = new Date()): { year: number; season: AnimeSeason } => {
  const month = date.getMonth();
  const season: AnimeSeason = month <= 1 || month === 11 ? 'winter' : month <= 4 ? 'spring' : month <= 7 ? 'summer' : 'fall';
  return { year: date.getFullYear(), season };
};

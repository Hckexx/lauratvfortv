import { useQuery } from '@tanstack/react-query';
import {
  fetchMovieDetails, fetchTVDetails, fetchTVSeason,
  fetchSimilarMovies, fetchSimilarTVShows, fetchMovieCredits, fetchTVCredits,
  fetchMovieVideos, fetchTVVideos, getTrailerKey,
  fetchMovieImages, fetchTVImages, getLogoUrl,
  fetchTrendingMovies, fetchPopularMovies, fetchTopRatedMovies, fetchNowPlayingMovies, fetchUpcomingMovies,
  fetchTrendingTVShows, fetchPopularTVShows, fetchTopRatedTVShows, fetchAiringTodayTV,
  fetchMoviesByGenre, fetchTVShowsByGenre,
} from '../services/media-api';
import {
  fetchAnimeHome, fetchAnimeDetails, fetchAnimeEpisodes,
  fetchAnimeSchedule, fetchSeasonAnime,
  type AnimeDay, type AnimeHome, type AnimeSeason,
} from '../services/jikan';
import { getContinueWatching } from '../features/progress/storage';
import { getWatchlist } from '../services/storage/watchlist';
import { dedupe, fromAnime, fromMedia, fromRecord, tmdbBackdrop, type TvItem } from './types';
import { getPosterUrl, getProfileUrl } from '../services/media-api/helpers';
import type { MediaItem } from '../types/media';
import { loadNewEpisodes, type NewEpCandidate } from '../features/watch/new-episodes';

const THIRTY_MIN = 1000 * 60 * 30;

export const useMovie = (id: number, enabled = true) =>
  useQuery({ queryKey: ['movieDetails', id], queryFn: () => fetchMovieDetails(id), enabled: enabled && !!id, staleTime: THIRTY_MIN });

export const useShow = (id: number, enabled = true) =>
  useQuery({ queryKey: ['tvDetails', id], queryFn: () => fetchTVDetails(id), enabled: enabled && !!id, staleTime: THIRTY_MIN });

export const useSeason = (id: number, season: number | undefined, enabled = true) =>
  useQuery({
    queryKey: ['tvSeason', id, season],
    queryFn: () => fetchTVSeason(id, season!),
    enabled: enabled && !!id && season !== undefined,
    staleTime: THIRTY_MIN,
  });

export const useAnime = (id: number, enabled = true) =>
  useQuery({ queryKey: ['anime', 'detail', id], queryFn: () => fetchAnimeDetails(id), enabled: enabled && !!id, staleTime: THIRTY_MIN });

export const useAnimeEpisodes = (id: number, enabled = true) =>
  useQuery({ queryKey: ['anime', 'episodes', id], queryFn: () => fetchAnimeEpisodes(id), enabled: enabled && !!id, staleTime: THIRTY_MIN });

export const useTrailer = (kind: 'movie' | 'tv' | 'mal', id: number) =>
  useQuery({
    queryKey: ['trailer', kind, id],
    enabled: kind !== 'mal' && !!id,
    staleTime: THIRTY_MIN,
    queryFn: async (): Promise<string | null> => {
      const vids = kind === 'movie' ? await fetchMovieVideos(id) : await fetchTVVideos(id);
      return getTrailerKey(vids);
    },
  });

export const useTitleLogo = (kind: 'movie' | 'tv' | 'mal', id: number) =>
  useQuery({
    queryKey: ['logo', kind, id],
    enabled: kind !== 'mal' && !!id,
    staleTime: THIRTY_MIN * 2,
    retry: 0,
    queryFn: async (): Promise<string | null> => {
      try {
        const imgs = kind === 'movie' ? await fetchMovieImages(id) : await fetchTVImages(id);
        return getLogoUrl(imgs?.logos);
      } catch {
        return null;
      }
    },
  });

export const useTitleBackdrop = (kind: 'movie' | 'tv' | 'mal', id: number, enabled = true) =>
  useQuery({
    queryKey: ['backdrop', kind, id],
    enabled: enabled && kind !== 'mal' && !!id,
    staleTime: THIRTY_MIN * 2,
    retry: 0,
    queryFn: async (): Promise<{ backdrop: string | null; overview?: string; year?: string; rating?: number }> => {
      try {
        if (kind === 'movie') {
          const d = await fetchMovieDetails(id);
          return {
            backdrop: tmdbBackdrop(d.backdrop_path),
            overview: d.overview || undefined,
            year: d.release_date?.slice(0, 4) || undefined,
            rating: d.vote_average > 0 ? d.vote_average : undefined,
          };
        }
        const d = await fetchTVDetails(id);
        return {
          backdrop: tmdbBackdrop(d.backdrop_path),
          overview: d.overview || undefined,
          year: d.first_air_date?.slice(0, 4) || undefined,
          rating: d.vote_average > 0 ? d.vote_average : undefined,
        };
      } catch {
        return { backdrop: null };
      }
    },
  });

export const useAnimeScheduleDay = (day: AnimeDay, enabled = true) =>
  useQuery({
    queryKey: ['anime', 'schedule', day],
    enabled,
    staleTime: THIRTY_MIN,
    queryFn: async (): Promise<TvItem[]> => dedupe((await fetchAnimeSchedule(day)).map(fromAnime)),
  });

export const useAnimeSeasonList = (year: number, season: AnimeSeason, enabled = true) =>
  useQuery({
    queryKey: ['anime', 'season', year, season],
    enabled,
    staleTime: THIRTY_MIN,
    queryFn: async (): Promise<TvItem[]> =>
      dedupe((await fetchSeasonAnime(year, season)).map(fromAnime)),
  });

const animeHome = () => fetchAnimeHome();
export const ANIME_HOME_KEY = ['anime', 'home'];

const media = (list: MediaItem[], kind: 'movie' | 'tv') => dedupe(list.map((m) => fromMedia(m, kind)));
const animeList = (key: keyof AnimeHome) => async () => dedupe((await animeHome())[key].map(fromAnime));

const mixGenre = (movieGenreId: number, tvGenreId: number) => async (): Promise<TvItem[]> => {
  const [m, t] = await Promise.all([
    fetchMoviesByGenre(movieGenreId).catch(() => []),
    fetchTVShowsByGenre(tvGenreId).catch(() => []),
  ]);
  const out: (TvItem | null)[] = [];
  const max = Math.max(m.length, t.length);
  for (let i = 0; i < max; i++) {
    if (m[i]) out.push(fromMedia(m[i], 'movie'));
    if (t[i]) out.push(fromMedia(t[i], 'tv'));
  }
  return dedupe(out).slice(0, 20);
};

export type RowDef = {
  id: string;
  title: string;
  load: () => Promise<TvItem[]>;
  volatile?: boolean;
  emptyText?: string;
  removable?: 'continue' | 'list';
};

export const continueRow: RowDef = {
  id: 'continue',
  title: 'Continue watching',
  volatile: true,
  removable: 'continue',
  load: async () => {
    const items = (await getContinueWatching()).map(fromRecord);
    const missing = items.filter((it) => !it.backdrop && it.kind !== 'mal').slice(0, 10);
    if (!missing.length) return items;
    const enriched = new Map<string, { backdrop: string | null; overview?: string; year?: string; rating?: number }>();
    await Promise.all(
      missing.map(async (it) => {
        try {
          if (it.kind === 'movie') {
            const d = await fetchMovieDetails(it.id);
            enriched.set(it.key, {
              backdrop: tmdbBackdrop(d.backdrop_path),
              overview: d.overview || undefined,
              year: d.release_date?.slice(0, 4) || undefined,
              rating: d.vote_average > 0 ? d.vote_average : undefined,
            });
          } else {
            const d = await fetchTVDetails(it.id);
            enriched.set(it.key, {
              backdrop: tmdbBackdrop(d.backdrop_path),
              overview: d.overview || undefined,
              year: d.first_air_date?.slice(0, 4) || undefined,
              rating: d.vote_average > 0 ? d.vote_average : undefined,
            });
          }
        } catch {
          // keep fallback poster if details fetch fails
        }
      }),
    );
    return items.map((it) => {
      const extra = enriched.get(it.key);
      if (!extra) return it;
      return {
        ...it,
        backdrop: extra.backdrop ?? it.backdrop,
        overview: it.overview ?? extra.overview,
        year: it.year ?? extra.year,
        rating: it.rating ?? extra.rating,
      };
    });
  },
};

export const listRow: RowDef = {
  id: 'mylist',
  title: 'My list',
  volatile: true,
  removable: 'list',
  emptyText: 'Nothing here yet. Open any movie, series, or anime and choose “Add to My List”.',
  load: async () =>
    (await getWatchlist()).map((w): TvItem => ({
      key: `${w.mediaType}:${w.id}`,
      kind: w.mediaType,
      id: w.id,
      title: w.title,
      poster: getPosterUrl(w.posterPath),
      backdrop: null,
      rating: w.rating,
      year: w.year,
    })),
};

/** Shows you follow (Continue Watching and My List) that aired a new episode in the last two weeks. */
export const newEpisodesRow: RowDef = {
  id: 'new-eps',
  title: 'New episodes',
  volatile: true,
  load: async () => {
    const [cw, list] = await Promise.all([getContinueWatching(), getWatchlist()]);
    const follow: NewEpCandidate[] = [
      ...cw.filter((r) => r.mediaType === 'tv').map((r) => ({ id: r.mediaId, title: r.title, posterPath: r.posterPath, seenSeason: r.season, seenEpisode: r.episode })),
      ...list.filter((w) => w.mediaType === 'tv').map((w) => ({ id: w.id, title: w.title, posterPath: w.posterPath ?? null })),
    ];
    const eps = await loadNewEpisodes(follow, fetchTVDetails);
    return eps.map((ep): TvItem => {
      const f = follow.find((x) => x.id === ep.id);
      return { key: `tv:${ep.id}`, kind: 'tv', id: ep.id, title: f?.title ?? 'New episode', poster: getPosterUrl(f?.posterPath ?? null), backdrop: null, badge: ep.label };
    });
  },
};

/** Recommendations based on your most recently watched movie or series (hidden when history is empty). */
export const becauseRow: RowDef = {
  id: 'because',
  title: 'Because you watched',
  volatile: true,
  load: async () => {
    const cw = await getContinueWatching();
    const recent = cw.find((r) => r.mediaType === 'movie' || r.mediaType === 'tv');
    if (!recent) return [];
    const seen = new Set(cw.map((r) => `${r.mediaType}:${r.mediaId}`));
    try {
      const recs =
        recent.mediaType === 'movie'
          ? media(await fetchSimilarMovies(recent.mediaId), 'movie')
          : media(await fetchSimilarTVShows(recent.mediaId), 'tv');
      return recs.filter((it) => it.poster && !seen.has(it.key)).slice(0, 16);
    } catch {
      return [];
    }
  },
};

// Home combines core trending rows + mobile curated mood categories
export const HOME_ROWS: RowDef[] = [
  continueRow,
  newEpisodesRow,
  becauseRow,
  { id: 'trend-movies', title: 'Trending movies', load: async () => media(await fetchTrendingMovies(), 'movie') },
  { id: 'trend-tv', title: 'Trending series', load: async () => media(await fetchTrendingTVShows(), 'tv') },
  { id: 'airing-anime', title: 'Anime airing now', load: animeList('airing') },
  { id: 'mood-comedy', title: 'Need a good laugh?', load: mixGenre(35, 35) },
  { id: 'mood-scifi', title: 'Sci-Fi & beyond', load: mixGenre(878, 10765) },
  { id: 'mood-thrills', title: 'Late-night thrills', load: mixGenre(27, 9648) },
  { id: 'pop-movies', title: 'Popular movies', load: async () => media(await fetchPopularMovies(), 'movie') },
  { id: 'pop-tv', title: 'Popular series', load: async () => media(await fetchPopularTVShows(), 'tv') },
];

export const MOVIE_ROWS: RowDef[] = [
  { id: 'm-trend', title: 'Trending', load: async () => media(await fetchTrendingMovies(), 'movie') },
  { id: 'm-now', title: 'Fresh releases', load: async () => media(await fetchNowPlayingMovies(), 'movie') },
  { id: 'm-pop', title: 'Popular', load: async () => media(await fetchPopularMovies(), 'movie') },
  { id: 'm-top', title: 'Top rated', load: async () => media(await fetchTopRatedMovies(), 'movie') },
  { id: 'm-action', title: 'Big screen energy', load: async () => media(await fetchMoviesByGenre(28), 'movie') },
  { id: 'm-soon', title: 'Coming soon', load: async () => media(await fetchUpcomingMovies(), 'movie') },
];

export const SHOW_ROWS: RowDef[] = [
  { id: 't-trend', title: 'Trending', load: async () => media(await fetchTrendingTVShows(), 'tv') },
  { id: 't-air', title: 'Airing today', load: async () => media(await fetchAiringTodayTV(), 'tv') },
  { id: 't-pop', title: 'Popular', load: async () => media(await fetchPopularTVShows(), 'tv') },
  { id: 't-top', title: 'Top rated', load: async () => media(await fetchTopRatedTVShows(), 'tv') },
  { id: 't-drama', title: 'Drama done right', load: async () => media(await fetchTVShowsByGenre(18), 'tv') },
];

export const ANIME_ROWS: RowDef[] = [
  { id: 'a-air', title: 'Airing now', load: animeList('airing') },
  { id: 'a-season', title: 'This season', load: animeList('season') },
  { id: 'a-top', title: 'Top anime', load: animeList('top') },
  { id: 'a-pop', title: 'Popular', load: animeList('popular') },
  { id: 'a-soon', title: 'Upcoming', load: animeList('upcoming') },
];

export const LIBRARY_ROWS: RowDef[] = [continueRow, listRow];

export const useMoreLike = (kind: 'movie' | 'tv' | 'mal', id: number) =>
  useQuery({
    queryKey: ['more-like', kind, id],
    staleTime: THIRTY_MIN,
    queryFn: async (): Promise<TvItem[]> => {
      if (kind === 'movie') return media(await fetchSimilarMovies(id), 'movie').filter((x) => x.poster).slice(0, 20);
      if (kind === 'tv') return media(await fetchSimilarTVShows(id), 'tv').filter((x) => x.poster).slice(0, 20);
      return dedupe((await animeHome()).popular.map(fromAnime)).filter((x) => x.id !== id).slice(0, 20);
    },
  });

export type CastCard = { id: number; name: string; role: string; photo: string | null };
export const useCast = (kind: 'movie' | 'tv' | 'mal', id: number) =>
  useQuery({
    queryKey: ['cast', kind, id],
    enabled: kind !== 'mal',
    staleTime: THIRTY_MIN,
    queryFn: async (): Promise<CastCard[]> => {
      const res = kind === 'movie' ? await fetchMovieCredits(id) : await fetchTVCredits(id);
      return (res.cast ?? []).slice(0, 16).map((c) => ({ id: c.id, name: c.name, role: c.character, photo: getProfileUrl(c.profile_path) }));
    },
  });

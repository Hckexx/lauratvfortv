import { useQuery } from '@tanstack/react-query';
import {
  fetchMovieDetails, fetchTVDetails, fetchTVSeason,
  fetchSimilarMovies, fetchSimilarTVShows, fetchMovieCredits, fetchTVCredits,
  fetchTrendingMovies, fetchPopularMovies, fetchTopRatedMovies, fetchNowPlayingMovies, fetchUpcomingMovies,
  fetchTrendingTVShows, fetchPopularTVShows, fetchTopRatedTVShows, fetchAiringTodayTV,
} from '../services/media-api';
import { fetchAnimeHome, fetchAnimeDetails, fetchAnimeEpisodes, type AnimeHome } from '../services/jikan';
import { getContinueWatching } from '../features/progress/storage';
import { getWatchlist } from '../services/storage/watchlist';
import { dedupe, fromAnime, fromMedia, fromRecord, type TvItem } from './types';
import { getPosterUrl, getProfileUrl } from '../services/media-api/helpers';
import type { MediaItem } from '../types/media';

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

/** One shared request for all five anime rows, so opening the Anime tab costs one call, not five. */
const animeHome = () => fetchAnimeHome();
export const ANIME_HOME_KEY = ['anime', 'home'];

const media = (list: MediaItem[], kind: 'movie' | 'tv') => dedupe(list.map((m) => fromMedia(m, kind)));
const animeList = (key: keyof AnimeHome) => async () => dedupe((await animeHome())[key].map(fromAnime));

export type RowDef = {
  id: string;
  title: string;
  load: () => Promise<TvItem[]>;
  /** Saved-on-device rows are re-read every time the screen is shown. */
  volatile?: boolean;
  /** Text shown when the row is empty (rows without it simply disappear). */
  emptyText?: string;
  /** Press and hold OK on a card in this row to remove it. */
  removable?: 'continue' | 'list';
};

export const continueRow: RowDef = {
  id: 'continue',
  title: 'Continue watching',
  volatile: true,
  removable: 'continue',
  load: async () => (await getContinueWatching()).map(fromRecord),
};

export const listRow: RowDef = {
  id: 'mylist',
  title: 'My list',
  volatile: true,
  removable: 'list',
  emptyText: 'Nothing here yet. Open a title and choose “Add to my list”.',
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

export const HOME_ROWS: RowDef[] = [
  continueRow,
  { id: 'trend-movies', title: 'Trending movies', load: async () => media(await fetchTrendingMovies(), 'movie') },
  { id: 'trend-tv', title: 'Trending series', load: async () => media(await fetchTrendingTVShows(), 'tv') },
  { id: 'airing-anime', title: 'Anime airing now', load: animeList('airing') },
  { id: 'pop-movies', title: 'Popular movies', load: async () => media(await fetchPopularMovies(), 'movie') },
  { id: 'pop-tv', title: 'Popular series', load: async () => media(await fetchPopularTVShows(), 'tv') },
];

export const MOVIE_ROWS: RowDef[] = [
  { id: 'm-trend', title: 'Trending', load: async () => media(await fetchTrendingMovies(), 'movie') },
  { id: 'm-pop', title: 'Popular', load: async () => media(await fetchPopularMovies(), 'movie') },
  { id: 'm-top', title: 'Top rated', load: async () => media(await fetchTopRatedMovies(), 'movie') },
  { id: 'm-now', title: 'In cinemas', load: async () => media(await fetchNowPlayingMovies(), 'movie') },
  { id: 'm-soon', title: 'Coming soon', load: async () => media(await fetchUpcomingMovies(), 'movie') },
];

export const SHOW_ROWS: RowDef[] = [
  { id: 't-trend', title: 'Trending', load: async () => media(await fetchTrendingTVShows(), 'tv') },
  { id: 't-pop', title: 'Popular', load: async () => media(await fetchPopularTVShows(), 'tv') },
  { id: 't-top', title: 'Top rated', load: async () => media(await fetchTopRatedTVShows(), 'tv') },
  { id: 't-air', title: 'Airing today', load: async () => media(await fetchAiringTodayTV(), 'tv') },
];

export const ANIME_ROWS: RowDef[] = [
  { id: 'a-air', title: 'Airing now', load: animeList('airing') },
  { id: 'a-season', title: 'This season', load: animeList('season') },
  { id: 'a-top', title: 'Top anime', load: animeList('top') },
  { id: 'a-pop', title: 'Popular', load: animeList('popular') },
  { id: 'a-soon', title: 'Upcoming', load: animeList('upcoming') },
];

export const LIBRARY_ROWS: RowDef[] = [continueRow, listRow];

/** "More like this": similar titles from TMDB, or popular anime for anime pages. */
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

export { fetchFromAPI } from './client';

export {
  fetchTrendingMovies,
  fetchPopularMovies,
  fetchTopRatedMovies,
  fetchUpcomingMovies,
  fetchNowPlayingMovies,
  fetchMovieDetails,
  fetchMovieCredits,
  fetchSimilarMovies,
  fetchMovieVideos,
  fetchMovieGenres,
  fetchMoviesByGenre,
  fetchMovieImages,
} from './movies';

export {
  fetchTrendingTVShows,
  fetchPopularTVShows,
  fetchTopRatedTVShows,
  fetchAiringTodayTV,
  fetchTVDetails,
  fetchTVCredits,
  fetchSimilarTVShows,
  fetchTVVideos,
  fetchTVSeason,
  fetchTVGenres,
  fetchTVShowsByGenre,
  fetchTVImages,
} from './tv';

export {
  searchMovies,
  searchTVShows,
  searchMulti,
} from './search';

export {
  getPosterUrl,
  getBackdropUrl,
  getProfileUrl,
  getStillUrl,
  getTrailerKey,
  getLogoUrl,
} from './helpers';

export {
  providers,
  animeProviders,
  defaultProvider,
  getProvider,
} from './providers';

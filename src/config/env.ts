export const config = {
  apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL || 'https://ibrax-server.onrender.com/api/v1',

  tmdbImageBase: 'https://image.tmdb.org/t/p/w342',
  // w1280 is plenty for a 1080p TV and a lot lighter than "original".
  tmdbBackdropBase: 'https://image.tmdb.org/t/p/w1280',
  tmdbProfileBase: 'https://image.tmdb.org/t/p/w185',
  tmdbStillBase: 'https://image.tmdb.org/t/p/w300',
} as const;

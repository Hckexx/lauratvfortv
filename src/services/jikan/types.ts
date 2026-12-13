export type AnimeItem = {
  malId: number;
  title: string;
  titleJapanese?: string;
  posterUrl: string | null;
  bannerUrl: string | null;
  score?: number;
  year?: number;
  type?: string;
  status?: string;
  episodes?: number | null;
  synopsis?: string;
  genres: string[];
  season?: string;
  rating?: string;
  duration?: string;
};

export type AnimeEpisode = {
  number: number;
  title: string;
  aired?: string;
  filler?: boolean;
  recap?: boolean;
};

export type AnimeSeason = 'winter' | 'spring' | 'summer' | 'fall';

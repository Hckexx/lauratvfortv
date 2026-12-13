export type ProviderId = 'vidbolt' | 'embedmaster' | 'vidlink' | 'poseidon' | 'zeus' | 'hades' | 'erebus' | 'cinesrc' | 'bingeapi' | 'iris';

export type AnimeAudio = 'sub' | 'dub';

export interface Provider {
  id: ProviderId;
  name: string;
  baseDomain: string;
  getUrl: (mediaId: number, mediaType: string, season?: number, episode?: number) => string;
  /** Players that can play anime straight from a MAL id (no TMDB mapping needed). */
  animeUrl?: (malId: number, episode: number, audio: AnimeAudio) => string;
}

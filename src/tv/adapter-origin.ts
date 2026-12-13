import type { ProviderId } from '../types/provider';

/**
 * Extra hosts each server's player may load from (besides its own domain).
 * Same list the phone app uses for navigation checks; unknown servers just use their own domain.
 */
const ORIGINS: Partial<Record<ProviderId, string>> = {
  poseidon: 'https://www.vidking.net',
  zeus: 'https://vidsrc.sbs',
  hades: 'https://vidnest.fun',
  erebus: 'https://vidcore.org',
  cinesrc: 'https://cinesrc.st',
  bingeapi: 'https://bingeapi.st',
  iris: 'https://vidly.pro',
  embedmaster: 'https://embdmstrplayer.com',
  vidlink: 'https://vidlink.pro',
};

export const playerAdapterOrigin = (id: ProviderId): string | undefined => ORIGINS[id];

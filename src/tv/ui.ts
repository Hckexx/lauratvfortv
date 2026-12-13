import { colors } from '../theme/colors';

const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
const SCALE = Math.min(1.35, Math.max(0.85, width / 1280));
export const u = (n: number) => Math.round(n * SCALE);

export const C = {
  ...colors,
  scrim: 'rgba(13, 15, 18, 0.86)',
};

export const SIZE = {
  rail: 184,
  pad: 44,
  poster: 142,
  posterH: 213,
  still: 224,
  stillH: 126,
};

export const FONT = {
  hero: 34,
  h1: 26,
  h2: 20,
  body: 16,
  small: 13,
};

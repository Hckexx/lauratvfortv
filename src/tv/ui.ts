import { Dimensions } from 'react-native';
import { colors } from '../theme/colors';

/**
 * Everything is designed for a 1280 x 720 dp screen (what Fire TV and most Android TVs report) and scaled
 * from there, so it looks the same on a 4K TV that reports a different density.
 */
const width = Dimensions.get('window').width;
const SCALE = Math.min(2, Math.max(0.75, width / 1280));
export const u = (n: number) => Math.round(n * SCALE);

export const C = {
  ...colors,
  scrim: 'rgba(13, 15, 18, 0.86)',
};

export const SIZE = {
  rail: u(176),
  pad: u(44),
  poster: u(132),
  posterH: u(198),
  still: u(214),
  stillH: u(120),
};

export const FONT = {
  hero: u(34),
  h1: u(26),
  h2: u(20),
  body: u(16),
  small: u(13),
};

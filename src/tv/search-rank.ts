import type { TvItem } from './types';

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Same idea as the phone app and the website: movies, series and anime are mixed so the best of each kind comes
 * first (instead of 20 movies, then series, then anime), then exact and "starts with" title matches are lifted
 * to the top. Items without a poster sink a little. The sort is stable, so each source keeps its own relevance order.
 */
export function rankResults(query: string, movies: TvItem[], shows: TvItem[], anime: TvItem[]): TvItem[] {
  const q = norm(query);
  const mixed: TvItem[] = [];
  const longest = Math.max(movies.length, shows.length, anime.length);
  for (let i = 0; i < longest; i += 1) {
    for (const list of [movies, shows, anime]) if (list[i]) mixed.push(list[i]);
  }

  const seen = new Set<string>();
  const unique = mixed.filter((it) => (seen.has(it.key) ? false : (seen.add(it.key), true)));

  const score = (it: TvItem): number => {
    const t = norm(it.title);
    let s = 3;
    if (!q) s = 3;
    else if (t === q) s = 0;
    else if (t.startsWith(`${q} `) || t.startsWith(q)) s = 1;
    else if (` ${t} `.includes(` ${q} `)) s = 2;
    return s + (it.poster ? 0 : 0.5);
  };

  return unique
    .map((it, i) => ({ it, i, s: score(it) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.it);
}

export type SearchScope = 'all' | 'movie' | 'tv' | 'mal';
export const SCOPE_LABEL: Record<SearchScope, string> = { all: 'All', movie: 'Movies', tv: 'Series', mal: 'Anime' };
export const SCOPES: SearchScope[] = ['all', 'movie', 'tv', 'mal'];

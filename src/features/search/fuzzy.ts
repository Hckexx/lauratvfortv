/**
 * Typo-tolerant helpers for search. When a search finds (almost) nothing, we try a few likely
 * spellings of the query, then keep only the titles that really look like what was typed.
 */

export const normalizeTitle = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

const ratio = (a: string, b: string): number => {
  const longest = Math.max(a.length, b.length);
  return longest ? 1 - levenshtein(a, b) / longest : 1;
};

/** 0..1 — how close a title is to what was typed (whole title, its start, or any single word). */
export function similarity(query: string, title: string): number {
  const q = normalizeTitle(query);
  const t = normalizeTitle(title);
  if (!q || !t) return 0;
  let best = ratio(q, t);
  best = Math.max(best, ratio(q, t.slice(0, q.length + 1)));
  if (!q.includes(' ')) {
    for (const w of t.split(' ')) best = Math.max(best, ratio(q, w));
  }
  return best;
}

/** A handful of likely spellings (missing doubled vowels first: "akasamlo" -> "aakasamlo"). */
export function spellingVariants(query: string, max = 8): string[] {
  const q = normalizeTitle(query);
  if (q.length < 4) return [];
  const out: string[] = [];
  const add = (v: string) => {
    if (v && v !== q && !out.includes(v)) out.push(v);
  };
  for (let i = 0; i < q.length; i += 1) if ('aeiou'.includes(q[i])) add(q.slice(0, i) + q[i] + q.slice(i));
  for (let i = 1; i < q.length; i += 1) if (q[i] === q[i - 1] && q[i] !== ' ') add(q.slice(0, i) + q.slice(i + 1));
  for (let i = 0; i < q.length - 1; i += 1) {
    if (q[i] !== q[i + 1]) add(q.slice(0, i) + q[i + 1] + q[i] + q.slice(i + 2));
  }
  for (let i = 1; i < q.length; i += 1) if (q[i] !== ' ') add(q.slice(0, i) + q.slice(i + 1));
  return out.slice(0, max);
}

export const FUZZY_MIN_SIMILARITY = 0.62;

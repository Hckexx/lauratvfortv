/**
 * "New episodes": shows you follow (My List or Continue Watching) that aired a new episode in the last two weeks
 * and you have not watched yet. Built from TMDB's `last_episode_to_air`, so no extra server is needed.
 * This file has no imports on purpose: the phone, TV and website all use the same logic.
 */
export type NewEpCandidate = {
  id: number;
  title: string;
  posterPath: string | null;
  /** What you watched last (from Continue Watching), if anything. */
  seenSeason?: number;
  seenEpisode?: number;
};
export type NewEp = { id: number; season: number; episode: number; airDate: string; daysAgo: number; label: string };

const DAY = 86_400_000;
const cache = new Map<number, { at: number; latest: { season: number; episode: number; airDate: string } | null }>();

type Latest = { season: number; episode: number; airDate: string };
export function latestAired(details: unknown): Latest | null {
  const e = (details as { last_episode_to_air?: Record<string, unknown> | null } | null)?.last_episode_to_air;
  if (!e || typeof e.season_number !== 'number' || typeof e.episode_number !== 'number') return null;
  const airDate = typeof e.air_date === 'string' ? e.air_date : '';
  return airDate ? { season: e.season_number, episode: e.episode_number, airDate } : null;
}

export function toNewEp(latest: Latest | null, c: NewEpCandidate, now = Date.now(), maxDays = 14): NewEp | null {
  if (!latest || latest.season < 1) return null; // ignore specials
  const t = Date.parse(`${latest.airDate.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(t)) return null;
  const daysAgo = Math.floor((now - t) / DAY);
  if (daysAgo < 0 || daysAgo > maxDays) return null;
  if (c.seenSeason !== undefined && c.seenEpisode !== undefined) {
    if (c.seenSeason > latest.season || (c.seenSeason === latest.season && c.seenEpisode >= latest.episode)) return null;
  }
  const when = daysAgo <= 0 ? 'today' : daysAgo === 1 ? 'yesterday' : `${daysAgo} days ago`;
  return { id: c.id, season: latest.season, episode: latest.episode, airDate: latest.airDate, daysAgo, label: `S${latest.season} E${latest.episode} · ${when}` };
}

/** Looks at up to 12 followed shows (details are cached for 6 hours). Newest first. */
export async function loadNewEpisodes(
  candidates: NewEpCandidate[],
  fetchDetails: (id: number) => Promise<unknown>,
  now = Date.now(),
): Promise<NewEp[]> {
  const seen = new Set<number>();
  const list = candidates.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true))).slice(0, 12);
  const found = await Promise.all(
    list.map(async (c) => {
      const hit = cache.get(c.id);
      let latest: Latest | null;
      if (hit && now - hit.at < 6 * 3_600_000) latest = hit.latest;
      else {
        try {
          latest = latestAired(await fetchDetails(c.id));
        } catch {
          return null;
        }
        cache.set(c.id, { at: now, latest });
      }
      return toNewEp(latest, c, now);
    }),
  );
  return found.filter((x): x is NewEp => x !== null).sort((a, b) => a.daysAgo - b.daysAgo);
}

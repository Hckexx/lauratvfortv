import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Focusable } from './focus';
import { Poster, SectionTitle } from './components';
import { useNav } from './nav';
import { fromAnime, fromMedia, type TvItem } from './types';
import { rankResults, SCOPE_LABEL, SCOPES, type SearchScope } from './search-rank';
import { fetchTrendingMovies, fetchTrendingTVShows, searchMovies, searchTVShows } from '../services/media-api';
import { searchAnime } from '../services/jikan';
import { FUZZY_MIN_SIMILARITY, similarity, spellingVariants } from '../features/search/fuzzy';
import {
  addSearchHistory,
  clearSearchHistory,
  removeSearchHistory,
  useSearchHistory,
} from '../features/search/search-history';

const KEYS = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('');

function Key({
  label,
  onPress,
  preferred,
  rowId,
}: {
  label: string;
  onPress: () => void;
  preferred?: boolean;
  rowId: string;
}) {
  return (
    <Focusable
      onPress={onPress}
      preferred={preferred}
      rowId={rowId}
      zone="grid"
      grow={1.06}
      className="h-9 rounded-lg bg-white/[0.06] flex items-center justify-center ring-1 ring-white/[0.07] text-[#f3f4f6] text-[12px] font-semibold"
      focusedClassName="!ring-2 !ring-white !bg-[var(--lt-accent)] !text-[#08090d]"
    >
      <span className="w-full text-center">{label}</span>
    </Focusable>
  );
}

export function SearchScreen({ active }: { active: boolean }) {
  const nav = useNav();
  const [q, setQ] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const recent = useSearchHistory();

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);

  const trendingQuery = useQuery({
    queryKey: ['search-trending-items'],
    staleTime: 1000 * 60 * 30,
    queryFn: async (): Promise<TvItem[]> => {
      const [movies, shows] = await Promise.all([
        fetchTrendingMovies().catch(() => []),
        fetchTrendingTVShows().catch(() => []),
      ]);
      const m = movies.slice(0, 8).map((x) => fromMedia(x, 'movie'));
      const t = shows.slice(0, 8).map((x) => fromMedia(x, 'tv'));
      const out: TvItem[] = [];
      for (let i = 0; i < 8; i += 1) {
        if (m[i]) out.push(m[i] as TvItem);
        if (t[i]) out.push(t[i] as TvItem);
      }
      return out;
    },
  });

  const results = useQuery({
    queryKey: ['tv-search-v3', debounced],
    enabled: debounced.length >= 2,
    staleTime: 1000 * 60 * 5,
    queryFn: async (): Promise<{ items: TvItem[]; fuzzy: boolean }> => {
      // Same three searches as the phone app and the website, mixed and ranked the same way.
      const [movies, shows, anime] = await Promise.all([
        searchMovies(debounced).catch(() => []),
        searchTVShows(debounced).catch(() => []),
        searchAnime(debounced).catch(() => []),
      ]);
      const toItems = (ms: typeof movies, ss: typeof shows, an: typeof anime) =>
        rankResults(
          debounced,
          ms.map((m) => fromMedia(m, 'movie')).filter((x): x is TvItem => !!x),
          ss.map((m) => fromMedia(m, 'tv')).filter((x): x is TvItem => !!x),
          an.slice(0, 12).map(fromAnime),
        ).slice(0, 60);
      const direct = toItems(movies, shows, anime);
      if (direct.length >= 3) return { items: direct, fuzzy: false };

      // Few or no results: try likely spellings ("akasamlo" -> "aakasamlo") and keep only close matches.
      const variants = spellingVariants(debounced);
      const found = new Map<string, TvItem>();
      for (let i = 0; i < variants.length; i += 4) {
        const batch = variants.slice(i, i + 4);
        const lists = await Promise.all(
          batch.map(async (v) => {
            const [m, t] = await Promise.all([searchMovies(v).catch(() => []), searchTVShows(v).catch(() => [])]);
            return [
              ...m.map((x) => fromMedia(x, 'movie')),
              ...t.map((x) => fromMedia(x, 'tv')),
            ].filter((x): x is TvItem => !!x);
          }),
        );
        for (const it of lists.flat()) if (!found.has(it.key)) found.set(it.key, it);
        const good = [...found.values()].filter((it) => similarity(debounced, it.title) >= FUZZY_MIN_SIMILARITY);
        if (good.length >= 3) break;
      }
      const close = [...found.values()]
        .map((it) => ({ it, s: similarity(debounced, it.title) }))
        .filter((x) => x.s >= FUZZY_MIN_SIMILARITY)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.it);
      const seen = new Set(direct.map((d) => d.key));
      const merged = [...direct, ...close.filter((c) => !seen.has(c.key))].slice(0, 60);
      return { items: merged, fuzzy: close.length > 0 };
    },
  });

  const open = React.useCallback(
    (it: TvItem) => {
      if (debounced.length >= 2) addSearchHistory(debounced);
      nav.open({ name: 'title', kind: it.kind, id: it.id });
    },
    [debounced, nav],
  );

  const pickSuggestion = (term: string) => {
    setQ(term);
    setDebounced(term);
    addSearchHistory(term);
  };

  const type = (ch: string) => setQ((prev) => (prev.length < 40 ? prev + ch : prev));

  const [scope, setScope] = React.useState<SearchScope>('all');
  React.useEffect(() => setScope('all'), [debounced]);
  const all = results.data?.items ?? [];
  const fuzzy = !!results.data?.fuzzy;
  const counts = React.useMemo(
    () => ({
      all: all.length,
      movie: all.filter((i) => i.kind === 'movie').length,
      tv: all.filter((i) => i.kind === 'tv').length,
      mal: all.filter((i) => i.kind === 'mal').length,
    }),
    [all],
  );
  const items = scope === 'all' ? all : all.filter((i) => i.kind === scope);
  const searching = debounced.length >= 2 && (results.isLoading || results.isFetching) && !all.length;
  const trendingItems = trendingQuery.data ?? [];
  const trending = trendingItems.map((t) => t.title).filter((t) => t.length <= 32).slice(0, 8);

  return (
    <div className="flex h-full w-full bg-[var(--lt-bg-base)] pl-7 overflow-hidden">
      {/* Compact left keyboard column */}
      <div className="w-[258px] shrink-0 pt-6 pr-5 border-r border-white/[0.06]">
        <div className="h-10 rounded-xl bg-white/[0.06] flex items-center px-3 mb-3 ring-1 ring-white/10 focus-within:ring-2 focus-within:ring-[var(--lt-accent)]">
          <span aria-hidden="true" className="mr-2 text-[13px] text-[var(--lt-accent)]">⌕</span>
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value.slice(0, 40))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && q.trim().length >= 2) {
                addSearchHistory(q.trim());
                setDebounced(q.trim());
              }
            }}
            placeholder="Search movies, series, anime"
            className="w-full bg-transparent text-[#f3f4f6] placeholder-[#6b7280] text-[12.5px] outline-none"
          />
          {q ? (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Clear query"
              onClick={() => setQ('')}
              className="text-[#8b92a1] hover:text-white text-xs px-1 cursor-pointer"
            >
              ×
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-6 gap-1">
          {KEYS.map((k, idx) => (
            <Key
              key={k}
              label={k.toUpperCase()}
              rowId={`kbd-r${Math.floor(idx / 6)}`}
              onPress={() => type(k)}
              preferred={active && idx === 0 && !q}
            />
          ))}
        </div>

        <div className="grid grid-cols-12 gap-1 mt-1">
          <div className="col-span-6">
            <Focusable
              onPress={() => type(' ')}
              rowId="kbd-actions"
              zone="grid"
              grow={1.04}
              className="w-full h-9 rounded-md bg-[var(--lt-bg-surface)] flex items-center justify-center ring-1 ring-white/[0.08] text-[#f3f4f6] text-[11px] font-semibold"
              focusedClassName="!ring-2 !ring-white !bg-[var(--lt-accent)] !text-[#08090d]"
            >
              SPACE
            </Focusable>
          </div>
          <div className="col-span-3">
            <Focusable
              onPress={() => setQ((p) => p.slice(0, -1))}
              rowId="kbd-actions"
              zone="grid"
              grow={1.04}
              className="w-full h-9 rounded-md bg-[var(--lt-bg-surface)] flex items-center justify-center ring-1 ring-white/[0.08] text-[#f3f4f6] text-[13px] font-semibold"
              focusedClassName="!ring-2 !ring-white !bg-[var(--lt-accent)] !text-[#08090d]"
            >
              ⌫
            </Focusable>
          </div>
          <div className="col-span-3">
            <Focusable
              onPress={() => setQ('')}
              rowId="kbd-actions"
              zone="grid"
              grow={1.04}
              className="w-full h-9 rounded-md bg-[var(--lt-bg-surface)] flex items-center justify-center ring-1 ring-white/[0.08] text-[#f3f4f6] text-[10.5px] font-semibold"
              focusedClassName="!ring-2 !ring-white !bg-[var(--lt-accent)] !text-[#08090d]"
            >
              CLR
            </Focusable>
          </div>
        </div>
      </div>

      {/* Right discovery / results panel */}
      <div className="flex-1 pl-6 pr-7 overflow-y-auto no-scrollbar py-6">
        {debounced.length < 2 ? (
          <div className="space-y-6">
            {recent.length > 0 ? (
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <SectionTitle>Recent searches</SectionTitle>
                  <Focusable
                    onPress={clearSearchHistory}
                    rowId="recent-header"
                    zone="grid"
                    grow={1.03}
                    className="px-3 py-1 rounded-full text-[11px] font-medium text-[#8b92a1] bg-white/[0.05]"
                    focusedClassName="!ring-2 !ring-white !text-white"
                  >
                    Clear all
                  </Focusable>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recent.map((term) => (
                    <Focusable
                      key={term}
                      onPress={() => pickSuggestion(term)}
                      onLongPress={() => removeSearchHistory(term)}
                      rowId="recent-chips"
                      zone="grid"
                      grow={1.03}
                      className="h-8 px-3.5 rounded-full bg-white/[0.06] ring-1 ring-white/[0.08] text-[#d1d5db] text-[12px] font-medium flex items-center"
                      focusedClassName="!ring-2 !ring-white !bg-white/15 !text-white"
                    >
                      <span className="truncate max-w-[180px]">{term}</span>
                    </Focusable>
                  ))}
                </div>
              </div>
            ) : null}

            {trending.length > 0 ? (
              <div>
                <SectionTitle>Trending searches</SectionTitle>
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  {trending.map((title, idx) => (
                    <Focusable
                      key={title}
                      onPress={() => pickSuggestion(title)}
                      rowId="trend-searches"
                      zone="grid"
                      grow={1.03}
                      className="h-8 pl-2.5 pr-3.5 rounded-full bg-white/[0.06] ring-1 ring-white/[0.07] flex items-center gap-2 text-left"
                      focusedClassName="!ring-2 !ring-white !bg-white/15"
                    >
                      {(f) => (
                        <>
                          <span className={`text-[10.5px] font-bold tabular-nums ${f ? 'text-[var(--lt-accent)]' : 'text-[#6b7280]'}`}>
                            {idx + 1}
                          </span>
                          <span className={`text-[12px] font-medium truncate max-w-[170px] ${f ? 'text-white' : 'text-[#c8cdd6]'}`}>
                            {title}
                          </span>
                        </>
                      )}
                    </Focusable>
                  ))}
                </div>
              </div>
            ) : null}

            {trendingItems.length > 0 ? (
              <div>
                <SectionTitle>Popular right now</SectionTitle>
                <div className="flex flex-wrap gap-y-4 mt-3 pb-10">
                  {trendingItems.slice(0, 10).map((item) => (
                    <Poster
                      key={item.key}
                      item={item}
                      scope="search-trend"
                      fid={item.key}
                      rowId="search-trending-grid"
                      zone="grid"
                      onPress={open}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[#6b7280] text-[12.5px]">Type or use the on-screen keys to find movies, series and anime.</p>
            )}
          </div>
        ) : all.length ? (
          <div>
            <div className="flex items-center justify-between mb-3.5 gap-4">
              <div className="flex items-center">
                {SCOPES.map((sc) => (
                  <Focusable
                    key={sc}
                    onPress={() => setScope(sc)}
                    rowId="search-scopes"
                    zone="grid"
                    grow={1.04}
                    className={`h-8 px-3.5 mr-2 rounded-full text-[12px] font-semibold flex items-center gap-1.5 shrink-0 ${
                      scope === sc
                        ? 'bg-[var(--lt-accent)] text-[#08090d]'
                        : 'bg-white/[0.06] text-[#d1d5db] ring-1 ring-white/[0.08]'
                    }`}
                    focusedClassName="!ring-2 !ring-white"
                  >
                    {SCOPE_LABEL[sc]}
                    <span className={`text-[10.5px] tabular-nums ${scope === sc ? 'text-[#08090d]/70' : 'text-[#8b92a1]'}`}>{counts[sc]}</span>
                  </Focusable>
                ))}
              </div>
              <span className="text-[11.5px] text-[#8b92a1] truncate">
                {fuzzy ? `Showing similar titles for “${debounced}”` : `for “${debounced}”`}
              </span>
            </div>

            {items.length ? (
              <div className="flex flex-wrap gap-y-4 pb-12">
                {items.map((item) => (
                  <Poster
                    key={item.key}
                    item={item}
                    scope="search"
                    fid={item.key}
                    rowId="search-results"
                    zone="grid"
                    onPress={open}
                  />
                ))}
              </div>
            ) : (
              <p className="text-[#8b92a1] text-[13px] pt-4">
                No {SCOPE_LABEL[scope].toLowerCase()} matching “{debounced}”.
              </p>
            )}
          </div>
        ) : (
          <div className="h-full flex items-center justify-center">
            <p className="text-[#8b92a1] text-[14px] text-center">
              {searching
                ? 'Searching…'
                : results.isError
                ? 'Search failed. Check your connection and try again.'
                : `No results for “${debounced}”.`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

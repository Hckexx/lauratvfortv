import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Focusable } from './focus';
import { Meta, Poster } from './components';
import { useNav } from './nav';
import { fromAnime, fromMedia, type TvItem } from './types';
import { rankResults, SCOPE_LABEL, SCOPES, type SearchScope } from './search-rank';
import { fetchTrendingMovies, fetchTrendingTVShows, searchMovies, searchTVShows } from '../services/media-api';
import { searchAnime } from '../services/jikan';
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
    queryKey: ['tv-search-v2', debounced],
    enabled: debounced.length >= 2,
    staleTime: 1000 * 60 * 5,
    queryFn: async (): Promise<TvItem[]> => {
      // Same three searches as the phone app and the website, mixed and ranked the same way.
      const [movies, shows, anime] = await Promise.all([
        searchMovies(debounced).catch(() => []),
        searchTVShows(debounced).catch(() => []),
        searchAnime(debounced).catch(() => []),
      ]);
      return rankResults(
        debounced,
        movies.map((m) => fromMedia(m, 'movie')).filter((x): x is TvItem => !!x),
        shows.map((m) => fromMedia(m, 'tv')).filter((x): x is TvItem => !!x),
        anime.slice(0, 12).map(fromAnime),
      ).slice(0, 60);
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
  const all = results.data ?? [];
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
  const top = items[0] ?? null;
  const rest = items.slice(1);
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
                      rowId={`trend-s-${Math.floor(idx / 4)}`}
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
                    <Poster key={item.key} item={item} scope="search-trend" fid={item.key} onPress={open} />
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
              <span className="text-[11.5px] text-[#8b92a1] truncate">for “{debounced}”</span>
            </div>

            {top ? <TopResult item={top} onPress={open} /> : null}

            {rest.length ? (
              <div className="mt-6">
                <SectionTitle>More results</SectionTitle>
                <div className="flex flex-wrap gap-y-4 mt-3 pb-12">
                  {rest.map((item) => (
                    <Poster key={item.key} item={item} scope="search" fid={item.key} onPress={open} />
                  ))}
                </div>
              </div>
            ) : null}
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

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 font-display text-[14.5px] font-semibold text-white">
      <span className="w-[3px] h-[14px] rounded-full bg-[var(--lt-accent)]" />
      {children}
    </h2>
  );
}

/** The best match, shown large so it is the first thing you land on. */
function TopResult({ item, onPress }: { item: TvItem; onPress: (it: TvItem) => void }) {
  const bg = item.backdrop ?? item.poster;
  return (
    <Focusable
      onPress={() => onPress(item)}
      zone="grid"
      grow={1.012}
      className="relative block w-full h-[148px] rounded-2xl overflow-hidden bg-[var(--lt-bg-surface)] ring-1 ring-white/10"
      focusedClassName="!ring-2 !ring-white shadow-[0_18px_44px_rgba(0,0,0,0.65)]"
    >
      {(f) => (
        <>
          {bg ? (
            <img
              src={bg}
              alt=""
              referrerPolicy="no-referrer"
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover object-top"
            />
          ) : null}
          <div
            className="absolute inset-0"
            style={{ background: 'linear-gradient(90deg, rgba(8,9,13,0.96) 0%, rgba(8,9,13,0.82) 42%, rgba(8,9,13,0.25) 100%)' }}
          />
          <div className="absolute inset-0 flex flex-col justify-center px-5 max-w-[60%]">
            <span className="text-[10.5px] font-bold tracking-[0.14em] uppercase text-[var(--lt-accent)] mb-1">Top result</span>
            <Meta item={item} />
            <span className="font-display text-[21px] font-bold leading-tight text-white mt-1 truncate">{item.title}</span>
            {item.overview ? (
              <span className="text-[11.5px] leading-snug text-[#c8cdd6] mt-1 line-clamp-2">{item.overview}</span>
            ) : null}
            <span className={`mt-2 text-[11px] font-semibold ${f ? 'text-white' : 'text-[#8b92a1]'}`}>Press OK for details</span>
          </div>
        </>
      )}
    </Focusable>
  );
}

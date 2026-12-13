import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Focusable } from './focus';
import { Poster } from './components';
import { useNav } from './nav';
import { dedupe, fromAnime, fromMedia, type TvItem } from './types';
import { fetchTrendingMovies, fetchTrendingTVShows, searchMulti } from '../services/media-api';
import { fetchAnimeHome, searchAnime } from '../services/jikan';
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
      className="h-9 rounded-md bg-[var(--lt-bg-surface)] flex items-center justify-center ring-1 ring-white/[0.08] text-[#f3f4f6] text-[12px] font-semibold"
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
    queryKey: ['search-trending-suggestions'],
    staleTime: 1000 * 60 * 30,
    queryFn: async (): Promise<string[]> => {
      const [movies, shows, anime] = await Promise.all([
        fetchTrendingMovies().catch(() => []),
        fetchTrendingTVShows().catch(() => []),
        fetchAnimeHome().catch(() => null),
      ]);
      const names = [
        ...movies.slice(0, 5).map((m) => m.title || m.name || ''),
        ...shows.slice(0, 4).map((s) => s.name || s.title || ''),
        ...(anime?.airing ?? []).slice(0, 3).map((a) => a.title),
      ]
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && s.length <= 32);
      return Array.from(new Set(names)).slice(0, 10);
    },
  });

  const results = useQuery({
    queryKey: ['tv-search', debounced],
    enabled: debounced.length >= 2,
    staleTime: 1000 * 60 * 5,
    queryFn: async (): Promise<TvItem[]> => {
      const [multi, anime] = await Promise.all([
        searchMulti(debounced).catch(() => ({ results: [] })),
        searchAnime(debounced).catch(() => []),
      ]);
      return dedupe([...multi.results.map((m) => fromMedia(m)), ...anime.map(fromAnime)]).slice(0, 40);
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

  const items = results.data ?? [];
  const searching = debounced.length >= 2 && (results.isLoading || results.isFetching) && !items.length;
  const trending = trendingQuery.data ?? [];

  return (
    <div className="flex h-full w-full bg-[var(--lt-bg-base)] pl-7 overflow-hidden">
      {/* Compact left keyboard column */}
      <div className="w-[258px] shrink-0 pt-6 pr-5 border-r border-white/[0.06]">
        <div className="h-9 rounded-md bg-[var(--lt-bg-surface)] flex items-center px-3 mb-3 ring-1 ring-white/10 focus-within:ring-2 focus-within:ring-[var(--lt-accent)]">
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
          <div className="max-w-2xl space-y-6">
            {recent.length > 0 ? (
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h2 className="font-display text-[14.5px] font-semibold text-white">
                    Recent searches
                  </h2>
                  <Focusable
                    onPress={clearSearchHistory}
                    rowId="recent-header"
                    zone="grid"
                    grow={1.03}
                    className="px-2.5 py-1 rounded-md text-[11px] font-medium text-[#8b92a1] hover:text-white bg-white/[0.05]"
                    focusedClassName="!ring-2 !ring-white !text-white"
                  >
                    Clear all
                  </Focusable>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recent.map((term) => (
                    <div key={term} className="inline-flex items-center group">
                      <Focusable
                        onPress={() => pickSuggestion(term)}
                        onLongPress={() => removeSearchHistory(term)}
                        rowId="recent-chips"
                        zone="grid"
                        grow={1.03}
                        className="h-8 px-3 rounded-md bg-[var(--lt-bg-surface)] ring-1 ring-white/[0.09] text-[#d1d5db] text-[12px] font-medium flex items-center gap-1.5"
                        focusedClassName="!ring-2 !ring-white !bg-white/15 !text-white"
                      >
                        <span className="truncate max-w-[180px]">{term}</span>
                      </Focusable>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div>
              <h2 className="font-display text-[14.5px] font-semibold text-white mb-2.5">
                Trending searches
              </h2>
              {trending.length > 0 ? (
                <div className="grid grid-cols-2 gap-2">
                  {trending.map((title, idx) => (
                    <Focusable
                      key={title}
                      onPress={() => pickSuggestion(title)}
                      rowId={`trend-s-${Math.floor(idx / 2)}`}
                      zone="grid"
                      grow={1.02}
                      className="h-9 px-3 rounded-md bg-[var(--lt-bg-surface)] ring-1 ring-white/[0.07] flex items-center gap-2.5 text-left"
                      focusedClassName="!ring-2 !ring-white !bg-white/12"
                    >
                      {(f) => (
                        <>
                          <span
                            className={`text-[11.5px] font-semibold tabular-nums w-4 ${
                              f ? 'text-[var(--lt-accent)]' : 'text-[#6b7280]'
                            }`}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span
                            className={`text-[12.5px] font-medium truncate ${
                              f ? 'text-white' : 'text-[#c8cdd6]'
                            }`}
                          >
                            {title}
                          </span>
                        </>
                      )}
                    </Focusable>
                  ))}
                </div>
              ) : (
                <p className="text-[#6b7280] text-[12.5px]">
                  Type or use the on-screen keys to find movies, series, and anime.
                </p>
              )}
            </div>
          </div>
        ) : items.length ? (
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="font-display text-[15px] font-semibold text-white">
                Results for “{debounced}”
              </h2>
              <span className="text-[11.5px] text-[#8b92a1] tabular-nums">
                {items.length} titles
              </span>
            </div>
            <div className="flex flex-wrap gap-y-4 pb-12">
              {items.map((item) => (
                <Poster
                  key={item.key}
                  item={item}
                  scope="search"
                  fid={item.key}
                  onPress={open}
                />
              ))}
            </div>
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

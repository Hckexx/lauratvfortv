import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Chip, Poster } from './components';
import { useNav } from './nav';
import {
  fetchMovieGenres,
  fetchMoviesByGenre,
  fetchTVGenres,
  fetchTVShowsByGenre,
} from '../services/media-api';
import { dedupe, fromMedia, type TvItem } from './types';

export function BrowseScreen({
  active,
  initialKind,
  initialGenreId,
  selectionToken,
}: {
  active: boolean;
  initialKind?: 'movie' | 'tv';
  initialGenreId?: number | null;
  selectionToken?: number;
}) {
  const nav = useNav();
  const [kind, setKind] = React.useState<'movie' | 'tv'>(initialKind ?? 'movie');
  const [genreId, setGenreId] = React.useState<number | null>(initialGenreId ?? null);

  React.useEffect(() => {
    if (selectionToken === undefined) return;
    if (initialKind) setKind(initialKind);
    setGenreId(initialGenreId ?? null);
  }, [initialKind, initialGenreId, selectionToken]);

  const genresQuery = useQuery({
    queryKey: ['browse-genres', kind],
    staleTime: 1000 * 60 * 60,
    queryFn: () => (kind === 'movie' ? fetchMovieGenres() : fetchTVGenres()),
  });

  const genres = genresQuery.data ?? [];
  const activeGenre = genreId ?? genres[0]?.id ?? null;

  const switchKind = (next: 'movie' | 'tv') => {
    if (next === kind) return;
    setKind(next);
    setGenreId(null);
  };

  const itemsQuery = useQuery({
    queryKey: ['browse-genre-items', kind, activeGenre],
    enabled: activeGenre !== null,
    staleTime: 1000 * 60 * 15,
    queryFn: async (): Promise<TvItem[]> => {
      if (activeGenre === null) return [];
      const list =
        kind === 'movie'
          ? await fetchMoviesByGenre(activeGenre)
          : await fetchTVShowsByGenre(activeGenre);
      return dedupe(list.map((m) => fromMedia(m, kind)));
    },
  });

  const open = React.useCallback(
    (it: TvItem) => nav.open({ name: 'title', kind: it.kind, id: it.id }),
    [nav],
  );

  const items = itemsQuery.data ?? [];
  const selectedName = genres.find((g) => g.id === activeGenre)?.name ?? 'All';

  return (
    <div className="flex flex-col h-full w-full bg-[var(--lt-bg-base)] overflow-hidden">
      <div className="px-7 pt-5 pb-3 border-b border-white/[0.06] shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
          <div className="flex items-baseline gap-3">
            <h1 className="flex items-center gap-2.5 font-display text-white text-[22px] font-extrabold tracking-tight leading-tight">
              <span aria-hidden="true" className="w-[4px] h-[20px] rounded-full bg-[var(--lt-accent)]" />
              Browse
            </h1>
            <span className="text-[#8b92a1] text-[12px]">
              {selectedName} {kind === 'movie' ? 'Movies' : 'Series'}
              {items.length ? ` · ${items.length}` : ''}
            </span>
          </div>
          <div className="flex items-center">
            <Chip
              rowId="browse-kind"
              label="Movies"
              selected={kind === 'movie'}
              preferred={active}
              onPress={() => switchKind('movie')}
            />
            <Chip
              rowId="browse-kind"
              label="Series"
              selected={kind === 'tv'}
              onPress={() => switchKind('tv')}
            />
          </div>
        </div>

        <div className="flex overflow-x-auto no-scrollbar py-0.5">
          {genres.map((g) => (
            <Chip
              key={g.id}
              rowId="browse-genres"
              label={g.name}
              selected={g.id === activeGenre}
              onPress={() => setGenreId(g.id)}
            />
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar px-7 py-4 pb-12">
        {itemsQuery.isLoading || genresQuery.isLoading ? (
          <div className="flex flex-wrap gap-y-4">
            {Array.from({ length: 14 }).map((_, i) => (
              <div
                key={i}
                className="w-[128px] xl:w-[140px] h-[192px] xl:h-[210px] rounded-[10px] bg-white/[0.04] shrink-0 mr-3 animate-pulse"
              />
            ))}
          </div>
        ) : itemsQuery.isError ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-[#8b92a1] text-[13px]">
            <span>Couldn’t load {selectedName}.</span>
          </div>
        ) : items.length ? (
          <div className="flex flex-wrap gap-y-4">
            {items.map((item) => (
              <Poster
                key={item.key}
                item={item}
                scope="browse"
                fid={item.key}
                rowId="browse-grid"
                zone="grid"
                onPress={open}
              />
            ))}
          </div>
        ) : (
          <div className="h-full flex items-center justify-center text-[#6b7280] text-[13px]">
            No titles found in this genre.
          </div>
        )}
      </div>
    </div>
  );
}

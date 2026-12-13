import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Chip, Poster, Spinner } from './components';
import { useNav } from './nav';
import {
  fetchMovieGenres,
  fetchMoviesByGenre,
  fetchTVGenres,
  fetchTVShowsByGenre,
} from '../services/media-api';
import { dedupe, fromMedia, type TvItem } from './types';

export function BrowseScreen({ active }: { active: boolean }) {
  const nav = useNav();
  const [kind, setKind] = React.useState<'movie' | 'tv'>('movie');
  const [genreId, setGenreId] = React.useState<number | null>(null);

  const genresQuery = useQuery({
    queryKey: ['browse-genres', kind],
    staleTime: 1000 * 60 * 60,
    queryFn: () => (kind === 'movie' ? fetchMovieGenres() : fetchTVGenres()),
  });

  const genres = genresQuery.data ?? [];
  const activeGenre = genreId ?? genres[0]?.id ?? null;

  React.useEffect(() => {
    setGenreId(null);
  }, [kind]);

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
      <div className="px-10 pt-8 pb-4 border-b border-white/6 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h1 className="font-display text-white text-[32px] font-bold leading-tight">
              Browse by Genre
            </h1>
            <p className="text-[#9ca3af] text-[14px] mt-1">
              Explore {kind === 'movie' ? 'movies' : 'series'} by mood and category.
            </p>
          </div>
          <div className="flex items-center">
            <Chip
              rowId="browse-kind"
              label="Movies"
              selected={kind === 'movie'}
              preferred={active}
              onPress={() => setKind('movie')}
            />
            <Chip
              rowId="browse-kind"
              label="Series"
              selected={kind === 'tv'}
              onPress={() => setKind('tv')}
            />
          </div>
        </div>

        <div className="flex overflow-x-auto no-scrollbar py-1">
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

      <div className="flex-1 overflow-y-auto no-scrollbar px-10 py-6 pb-16">
        {itemsQuery.isLoading || genresQuery.isLoading ? (
          <Spinner text={`Loading ${selectedName}…`} />
        ) : itemsQuery.isError ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-[#9ca3af]">
            <span>Couldn’t load {selectedName}.</span>
          </div>
        ) : items.length ? (
          <>
            <div className="flex items-baseline justify-between mb-4">
              <h2 className="font-display text-[20px] font-semibold text-white">
                {selectedName} {kind === 'movie' ? 'Movies' : 'Series'}
              </h2>
              <span className="text-[13px] text-[#9ca3af] tabular-nums">
                {items.length} titles
              </span>
            </div>
            <div className="flex flex-wrap gap-y-5">
              {items.map((item) => (
                <Poster
                  key={item.key}
                  item={item}
                  scope="browse"
                  fid={item.key}
                  onPress={open}
                />
              ))}
            </div>
          </>
        ) : (
          <div className="h-full flex items-center justify-center text-[#6b7280] text-[16px]">
            No titles found in this genre.
          </div>
        )}
      </div>
    </div>
  );
}

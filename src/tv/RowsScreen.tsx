import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, FadeBottom, Meta, Poster, Scrim, WideCard } from './components';
import { Focusable, recalledFocus } from './focus';
import { useBackHandler, useNav } from './nav';
import { useTitleBackdrop, useTitleLogo, type RowDef } from './data';
import type { TvItem } from './types';
import { removeContinueWatching } from '../features/progress/storage';
import {
  isInWatchlist,
  removeFromWatchlist,
  toggleWatchlist,
} from '../services/storage/watchlist';

type Bus = { listeners: Set<(it: TvItem) => void>; emit: (it: TvItem) => void };
const makeBus = (): Bus => {
  const listeners = new Set<(it: TvItem) => void>();
  return { listeners, emit: (it) => listeners.forEach((l) => l(it)) };
};

const RANKED_ROWS = new Set(['trend-movies', 'trend-tv', 'm-trend', 't-trend', 'a-top']);

export type HubTarget =
  | { kind: 'movie' | 'tv'; genreId: number | null }
  | { kind: 'anime' };

const HOME_HUBS: { id: string; label: string; target: HubTarget }[] = [
  { id: 'action', label: 'Action', target: { kind: 'movie', genreId: 28 } },
  { id: 'scifi', label: 'Sci-Fi', target: { kind: 'movie', genreId: 878 } },
  { id: 'drama', label: 'Drama', target: { kind: 'movie', genreId: 18 } },
  { id: 'comedy', label: 'Comedy', target: { kind: 'movie', genreId: 35 } },
  { id: 'thriller', label: 'Thriller', target: { kind: 'movie', genreId: 53 } },
  { id: 'horror', label: 'Horror', target: { kind: 'movie', genreId: 27 } },
  { id: 'anime', label: 'Anime', target: { kind: 'anime' } },
  { id: 'all', label: 'All Genres', target: { kind: 'movie', genreId: null } },
];

type ActionTarget = {
  item: TvItem;
  removable?: 'continue' | 'list';
  onRemoved: () => void;
};

function PosterRow({
  row,
  scope,
  restore,
  isDefault,
  isActiveRow,
  bus,
  onLoaded,
  refreshToken,
  onUserFocus,
  onRowActive,
  onAction,
}: {
  row: RowDef;
  scope: string;
  restore: string | 'default' | null;
  isDefault: boolean;
  isActiveRow: boolean;
  bus: Bus;
  onLoaded: (id: string, items: TvItem[]) => void;
  refreshToken: number;
  onUserFocus: () => void;
  onRowActive: (rowId: string) => void;
  onAction: (target: ActionTarget) => void;
}) {
  const nav = useNav();
  const [bump, setBump] = React.useState(0);
  const [activeIdx, setActiveIdx] = React.useState(0);
  const scrollerRef = React.useRef<HTMLDivElement>(null);

  const isContinue = row.id === 'continue';

  const q = useQuery({
    queryKey: ['tv-row', row.id, row.volatile ? refreshToken + bump : 0],
    queryFn: row.load,
    staleTime: row.volatile ? 0 : 1000 * 60 * 10,
    retry: 1,
  });
  const items = q.data ?? [];

  React.useEffect(() => {
    if (q.data) onLoaded(row.id, q.data);
  }, [q.data, row.id, onLoaded]);

  const open = React.useCallback(
    (it: TvItem) => {
      nav.open(
        it.resume
          ? {
              name: 'watch',
              kind: it.kind,
              id: it.id,
              title: it.title,
              poster: it.poster,
              backdrop: it.backdrop,
              season: it.resume.season,
              episode: it.resume.episode,
            }
          : { name: 'title', kind: it.kind, id: it.id },
      );
    },
    [nav],
  );

  const triggerAction = React.useCallback(
    (it: TvItem) => {
      onAction({
        item: it,
        removable: row.removable,
        onRemoved: () => setBump((n) => n + 1),
      });
    },
    [onAction, row.removable],
  );

  const focusTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (focusTimer.current) clearTimeout(focusTimer.current);
    },
    [],
  );

  const onFocusItem = React.useCallback(
    (it: TvItem, idx: number) => {
      onUserFocus();
      onRowActive(row.id);
      setActiveIdx(idx);
      if (focusTimer.current) clearTimeout(focusTimer.current);
      focusTimer.current = setTimeout(() => bus.emit(it), 90);
    },
    [bus, onRowActive, onUserFocus, row.id],
  );

  const scrollBy = (dx: number) => {
    scrollerRef.current?.scrollBy({ left: dx, behavior: 'smooth' });
  };

  if (!q.data && q.isLoading) {
    return (
      <div className="mb-2 tv-row-perf">
        <div className="text-[#8b92a1] font-display text-[15px] font-semibold px-7 mt-1.5">
          {row.title}
        </div>
        <div className="flex px-7 py-2.5 overflow-hidden">
          {Array.from({ length: isContinue ? 6 : 10 }).map((_, i) => (
            <div
              key={i}
              className={
                isContinue
                  ? 'w-[216px] xl:w-[238px] h-[122px] xl:h-[134px] rounded-[9px] bg-white/[0.04] shrink-0 mr-3.5 animate-pulse'
                  : 'w-[128px] xl:w-[140px] h-[192px] xl:h-[210px] rounded-[10px] bg-white/[0.04] shrink-0 mr-3 animate-pulse'
              }
            />
          ))}
        </div>
      </div>
    );
  }

  if (q.isError && !items.length) {
    return (
      <div className="mb-2 px-7">
        <div className="text-[#8b92a1] font-display text-[15px] font-semibold mt-1.5">{row.title}</div>
        <div className="flex items-center py-2 gap-3">
          <span className="text-[#8b92a1] text-[12.5px]">Couldn’t load this row.</span>
          <Button small label="Retry" rowId={row.id} onPress={() => void q.refetch()} />
        </div>
      </div>
    );
  }

  if (!items.length) {
    if (!row.emptyText) return null;
    return (
      <div className="mb-2 px-7">
        <div className="text-[#f3f4f6] font-display text-[15px] font-semibold mt-1.5">{row.title}</div>
        <div className="text-[#6b7280] text-[12.5px] mt-1">{row.emptyText}</div>
      </div>
    );
  }

  const showRanks = RANKED_ROWS.has(row.id);

  return (
    <section className="mb-2 group/row relative tv-row-perf">
      <div className="flex items-center justify-between px-7 pt-2 pb-0.5">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`w-[3px] h-[14px] rounded-full transition-colors duration-150 ${
              isActiveRow ? 'bg-[var(--lt-accent)]' : 'bg-[var(--lt-accent)]/35'
            }`}
          />
          <h3
            className={`font-display text-[16px] font-bold tracking-tight m-0 transition-colors duration-150 ${
              isActiveRow ? 'text-white' : 'text-[#9ca3af]'
            }`}
          >
            {row.title}
          </h3>
          {isActiveRow ? (
            <span className="text-[11px] font-medium text-[var(--lt-accent)] tabular-nums">
              {activeIdx + 1} / {items.length}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1 opacity-0 group-hover/row:opacity-100 transition-opacity duration-150">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Scroll ${row.title} left`}
            onClick={() => scrollBy(-520)}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white text-sm flex items-center justify-center cursor-pointer"
          >
            ‹
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Scroll ${row.title} right`}
            onClick={() => scrollBy(520)}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white text-sm flex items-center justify-center cursor-pointer"
          >
            ›
          </button>
        </div>
      </div>

      <div className="relative">
        <div
          ref={scrollerRef}
          className="flex overflow-x-auto no-scrollbar px-7 py-2.5 scroll-smooth"
        >
          {items.map((item, index) => {
            const fid = `${row.id}|${item.key}`;
            const preferred = restore === 'default' ? isDefault && index === 0 : restore === fid;
            return isContinue ? (
              <WideCard
                key={item.key}
                item={item}
                scope={scope}
                fid={fid}
                rowId={row.id}
                preferred={preferred}
                onFocus={(it) => onFocusItem(it, index)}
                onPress={open}
                onLongPress={triggerAction}
              />
            ) : (
              <Poster
                key={item.key}
                item={item}
                scope={scope}
                fid={fid}
                rowId={row.id}
                preferred={preferred}
                rank={showRanks && index < 10 ? index + 1 : undefined}
                onFocus={(it) => onFocusItem(it, index)}
                onPress={open}
                onLongPress={triggerAction}
              />
            );
          })}
        </div>

        {/* Lightweight static edge fades so scrolling cards melt cleanly at viewport borders */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 left-0 w-7"
          style={{
            background: 'linear-gradient(90deg, var(--lt-bg-base) 0%, rgba(8,9,13,0) 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 right-0 w-10"
          style={{
            background: 'linear-gradient(270deg, var(--lt-bg-base) 0%, rgba(8,9,13,0) 100%)',
          }}
        />
      </div>
    </section>
  );
}

/**
 * Dual-layer GPU crossfading Hero banner with auto-rotation, official TMDB title logos,
 * and clean scrollable TV proportions.
 */
export function Hero({
  bus,
  initial,
  pool = [],
  rotate = false,
}: {
  bus: Bus;
  initial: TvItem | null;
  pool?: TvItem[];
  rotate?: boolean;
}) {
  const nav = useNav();
  const [item, setItem] = React.useState<TvItem | null>(null);
  const [currBg, setCurrBg] = React.useState<string | null>(null);
  const [currReady, setCurrReady] = React.useState(true);
  const [logoFailed, setLogoFailed] = React.useState(false);

  const lastFocusAt = React.useRef(0);
  const poolIdx = React.useRef(0);
  React.useEffect(() => {
    const onItem = (it: TvItem) => {
      lastFocusAt.current = Date.now();
      setItem(it);
    };
    bus.listeners.add(onItem);
    return () => {
      bus.listeners.delete(onItem);
    };
  }, [bus]);

  // Cycle featured titles when idle on Home.
  React.useEffect(() => {
    if (!rotate || pool.length < 2) return;
    const t = setInterval(() => {
      if (Date.now() - lastFocusAt.current < 9000) return;
      const a = document.activeElement as HTMLElement | null;
      if (a?.closest('[data-zone="row"]')) return;
      poolIdx.current = (poolIdx.current + 1) % pool.length;
      setItem(pool[poolIdx.current]);
    }, 8000);
    return () => clearInterval(t);
  }, [rotate, pool]);

  const rawShown = item ?? initial;
  const needsBackdrop = !!rawShown && !rawShown.backdrop && rawShown.kind !== 'mal';
  const backdropQuery = useTitleBackdrop(
    rawShown?.kind ?? 'movie',
    rawShown?.id ?? 0,
    needsBackdrop,
  );
  const fetchedArt = needsBackdrop ? backdropQuery.data : undefined;
  const shown = React.useMemo(() => {
    if (!rawShown) return null;
    if (!fetchedArt) return rawShown;
    return {
      ...rawShown,
      backdrop: fetchedArt.backdrop ?? rawShown.backdrop,
      overview: rawShown.overview ?? fetchedArt.overview,
      year: rawShown.year ?? fetchedArt.year,
      rating: rawShown.rating ?? fetchedArt.rating,
    };
  }, [rawShown, fetchedArt]);

  const nextBg = shown?.backdrop ?? shown?.poster ?? null;
  const hasBackdrop = !!shown?.backdrop;
  const logoQuery = useTitleLogo(shown?.kind ?? 'movie', shown?.id ?? 0);
  const logoUrl = shown && shown.kind !== 'mal' ? logoQuery.data ?? null : null;

  React.useEffect(() => {
    setLogoFailed(false);
  }, [shown?.key]);

  React.useEffect(() => {
    if (nextBg === currBg) return;
    setCurrBg(nextBg);
    setCurrReady(false);
  }, [nextBg, currBg]);

  const openWatch = () => {
    if (!shown) return;
    if (shown.resume || shown.kind === 'movie') {
      nav.open({
        name: 'watch',
        kind: shown.kind,
        id: shown.id,
        title: shown.title,
        poster: shown.poster,
        backdrop: shown.backdrop,
        season: shown.resume?.season,
        episode: shown.resume?.episode,
      });
    } else {
      nav.open({ name: 'title', kind: shown.kind, id: shown.id });
    }
  };

  const openDetails = () => {
    if (!shown) return;
    nav.open({ name: 'title', kind: shown.kind, id: shown.id });
  };

  return (
    <div className="relative h-[44vh] min-h-[220px] max-h-[348px] shrink-0 bg-[#0b0d13] overflow-hidden">
      {currBg ? (
        <img
          key={currBg}
          src={currBg}
          alt={shown?.title ?? ''}
          referrerPolicy="no-referrer"
          decoding="async"
          onLoad={() => setCurrReady(true)}
          className={`absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-300 ease-out ${
            currReady ? (hasBackdrop ? 'opacity-100' : 'opacity-40') : 'opacity-0'
          }`}
        />
      ) : null}

      <Scrim />
      <FadeBottom height={140} />

      {rotate && pool.length > 1 ? (
        <div className="absolute right-7 bottom-5 z-10 flex items-center gap-1.5" aria-hidden="true">
          {pool.map((p) => (
            <span
              key={p.key}
              className={`h-[4px] rounded-full transition-all duration-300 ${
                shown?.key === p.key ? 'w-5 bg-[var(--lt-accent)]' : 'w-[4px] bg-white/35'
              }`}
            />
          ))}
        </div>
      ) : null}

      {shown ? (
        <div className="absolute left-7 bottom-4 max-w-[500px] z-10">
          <Meta item={shown} />
          {logoUrl && !logoFailed ? (
            <img
              key={logoUrl}
              src={logoUrl}
              alt={shown.title}
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="mt-2 mb-2 max-h-[58px] max-w-[300px] w-auto object-contain object-left drop-shadow-[0_4px_14px_rgba(0,0,0,0.75)]"
            />
          ) : (
            <h1 className="font-display text-[clamp(1.5rem,2.6vw,2.45rem)] leading-[1.08] font-extrabold tracking-tight text-white mt-1.5 mb-1.5 text-balance line-clamp-2 drop-shadow-[0_3px_12px_rgba(0,0,0,0.65)]">
              {shown.title}
            </h1>
          )}
          {shown.resume ? (
            <div className="text-[var(--lt-accent)] text-[11.5px] font-semibold mb-1">
              Continue · {shown.resume.label}
              {shown.resume.timeLeft ? ` · ${shown.resume.timeLeft}` : ''}
            </div>
          ) : null}
          {shown.overview ? (
            <p className="text-[#c8cdd6] text-[12.5px] leading-[1.5] line-clamp-2 max-w-[50ch]">
              {shown.overview}
            </p>
          ) : null}
          <div className="flex items-center mt-3">
            <Button
              primary
              small
              rowId="hero-actions"
              zone="hero"
              label={shown.resume ? '▶  Resume' : shown.kind === 'movie' ? '▶  Watch Now' : '▶  Watch'}
              onPress={openWatch}
            />
            <Button
              small
              rowId="hero-actions"
              zone="hero"
              label="More Info"
              onPress={openDetails}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function QuickHubStrip({
  onOpenHub,
  onSurprise,
}: {
  onOpenHub: (target: HubTarget) => void;
  onSurprise?: () => void;
}) {
  return (
    <div className="px-7 pt-2 pb-1 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
      {onSurprise ? (
        <Focusable
          rowId="home-hubs"
          zone="row"
          grow={1.03}
          onPress={onSurprise}
          className="h-8 px-3.5 rounded-full bg-[var(--lt-accent-muted)] ring-1 ring-[var(--lt-accent-border)] text-[var(--lt-accent)] text-[12px] font-semibold whitespace-nowrap shrink-0 flex items-center justify-center transition-colors duration-150"
          focusedClassName="!bg-[var(--lt-accent)] !text-[#08090d] !ring-2 !ring-white"
        >
          <span>Surprise Me</span>
        </Focusable>
      ) : null}
      {HOME_HUBS.map((hub) => (
        <Focusable
          key={hub.id}
          rowId="home-hubs"
          zone="row"
          grow={1.03}
          onPress={() => onOpenHub(hub.target)}
          className="h-8 px-3.5 rounded-full bg-white/[0.05] ring-1 ring-white/[0.09] text-[#d1d5db] text-[12px] font-medium whitespace-nowrap shrink-0 flex items-center justify-center transition-colors duration-150"
          focusedClassName="!bg-[var(--lt-accent)] !text-[#08090d] !ring-2 !ring-white font-semibold"
        >
          <span>{hub.label}</span>
        </Focusable>
      ))}
    </div>
  );
}

function SurpriseModal({
  item,
  onClose,
  onReroll,
}: {
  item: TvItem | null;
  onClose: () => void;
  onReroll: () => void;
}) {
  const nav = useNav();

  useBackHandler(() => {
    if (!item) return false;
    onClose();
    return true;
  }, true);

  if (!item) return null;

  const play = () => {
    onClose();
    if (item.resume || item.kind === 'movie') {
      nav.open({
        name: 'watch',
        kind: item.kind,
        id: item.id,
        title: item.title,
        poster: item.poster,
        backdrop: item.backdrop,
        season: item.resume?.season,
        episode: item.resume?.episode,
      });
    } else {
      nav.open({ name: 'title', kind: item.kind, id: item.id });
    }
  };

  const details = () => {
    onClose();
    nav.open({ name: 'title', kind: item.kind, id: item.id });
  };

  return (
    <div
      data-focus-trap="true"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/82 flex items-center justify-center p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] rounded-2xl overflow-hidden bg-[var(--lt-bg-surface)] ring-1 ring-white/15 shadow-2xl"
      >
        {item.backdrop ? (
          <div className="relative h-[160px] bg-[#0c0e14] overflow-hidden">
            <img
              src={item.backdrop}
              alt={item.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
            <FadeBottom height={90} />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close surprise pick"
              className="absolute top-3 right-3 w-7 h-7 rounded-full bg-black/75 hover:bg-white/20 text-white text-sm flex items-center justify-center cursor-pointer"
            >
              ×
            </button>
          </div>
        ) : null}

        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--lt-accent)] mb-1">
                Tonight’s Pick
              </div>
              <div className="font-display text-white text-[20px] font-extrabold leading-tight line-clamp-2">
                {item.title}
              </div>
              <div className="mt-1">
                <Meta item={item} />
              </div>
            </div>
            {!item.backdrop ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close surprise pick"
                className="w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white text-sm flex items-center justify-center shrink-0 cursor-pointer"
              >
                ×
              </button>
            ) : null}
          </div>

          {item.overview ? (
            <p className="text-[#c8cdd6] text-[12.5px] leading-[1.55] mt-2.5 line-clamp-3">
              {item.overview}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center mt-4">
            <Button
              small
              primary
              preferred
              zone="modal"
              rowId="surp-actions"
              label={item.kind === 'movie' ? '▶  Watch Now' : '▶  Open & Play'}
              onPress={play}
            />
            <Button small zone="modal" rowId="surp-actions" label="Details" onPress={details} />
            <Button small zone="modal" rowId="surp-actions" label="Pick Another" onPress={onReroll} />
          </div>
        </div>
      </div>
    </div>
  );
}

function QuickActionSheet({
  target,
  onClose,
  onListChanged,
}: {
  target: ActionTarget | null;
  onClose: () => void;
  onListChanged: () => void;
}) {
  const nav = useNav();
  const [saved, setSaved] = React.useState(false);

  useBackHandler(() => {
    if (!target) return false;
    onClose();
    return true;
  }, true);

  React.useEffect(() => {
    if (!target) return;
    let alive = true;
    void isInWatchlist(target.item.id, target.item.kind).then((v) => {
      if (alive) setSaved(v);
    });
    return () => {
      alive = false;
    };
  }, [target]);

  if (!target) return null;
  const { item, removable, onRemoved } = target;

  const play = () => {
    onClose();
    if (item.resume || item.kind === 'movie') {
      nav.open({
        name: 'watch',
        kind: item.kind,
        id: item.id,
        title: item.title,
        poster: item.poster,
        backdrop: item.backdrop,
        season: item.resume?.season,
        episode: item.resume?.episode,
      });
    } else {
      nav.open({ name: 'title', kind: item.kind, id: item.id });
    }
  };

  const details = () => {
    onClose();
    nav.open({ name: 'title', kind: item.kind, id: item.id });
  };

  const toggleList = async () => {
    const res = await toggleWatchlist({
      id: item.id,
      mediaType: item.kind,
      title: item.title,
      posterPath: item.poster,
      rating: item.rating,
      year: item.year,
      addedAt: new Date().toISOString(),
    });
    setSaved(res.added);
    if (removable === 'list' && !res.added) onRemoved();
    onListChanged();
    onClose();
  };

  const removeItem = async () => {
    if (removable === 'continue') await removeContinueWatching(item.id, item.kind);
    else if (removable === 'list') await removeFromWatchlist(item.id, item.kind);
    onRemoved();
    onListChanged();
    onClose();
  };

  return (
    <div
      data-focus-trap="true"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/78 flex items-center justify-center p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] rounded-xl bg-[var(--lt-bg-surface)] ring-1 ring-white/15 p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            {item.poster ? (
              <img
                src={item.poster}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="w-11 h-16 rounded object-cover shrink-0 bg-[#161922]"
              />
            ) : null}
            <div className="min-w-0">
              <div className="font-display text-white text-[15px] font-bold truncate">
                {item.title}
              </div>
              <div className="text-[#8b92a1] text-[12px] mt-0.5">
                {item.kind === 'movie' ? 'Movie' : item.kind === 'tv' ? 'Series' : 'Anime'}
                {item.year ? ` · ${item.year}` : ''}
                {item.rating ? ` · ★ ${item.rating.toFixed(1)}` : ''}
              </div>
              {item.resume ? (
                <div className="text-[var(--lt-accent)] text-[11.5px] font-medium mt-0.5">
                  {item.resume.label}
                  {item.resume.timeLeft ? ` · ${item.resume.timeLeft}` : ''}
                </div>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close options"
            className="w-7 h-7 rounded-md bg-white/[0.08] hover:bg-white/[0.16] text-white text-sm flex items-center justify-center shrink-0 cursor-pointer"
          >
            ×
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <Focusable
            zone="modal"
            rowId="qa-1"
            preferred
            onPress={play}
            grow={1.02}
            className="w-full h-10 px-4 rounded-lg bg-[#f5f6f8] text-[#08090d] text-[13px] font-semibold flex items-center justify-between"
            focusedClassName="!bg-[var(--lt-accent)] !text-[#08090d] ring-2 ring-white"
          >
            <span>{item.resume ? '▶  Resume' : item.kind === 'movie' ? '▶  Play Movie' : '▶  Open & Play'}</span>
          </Focusable>

          <Focusable
            zone="modal"
            rowId="qa-2"
            onPress={details}
            grow={1.02}
            className="w-full h-10 px-4 rounded-lg bg-white/[0.07] text-[#e5e7eb] text-[13px] font-medium flex items-center justify-between"
            focusedClassName="!bg-white/[0.16] !text-white ring-2 ring-white"
          >
            <span>View Details</span>
          </Focusable>

          <Focusable
            zone="modal"
            rowId="qa-3"
            onPress={() => void toggleList()}
            grow={1.02}
            className="w-full h-10 px-4 rounded-lg bg-white/[0.07] text-[#e5e7eb] text-[13px] font-medium flex items-center justify-between"
            focusedClassName="!bg-white/[0.16] !text-white ring-2 ring-white"
          >
            <span>{saved ? '✓  Remove from My List' : '+  Add to My List'}</span>
          </Focusable>

          {removable === 'continue' ? (
            <Focusable
              zone="modal"
              rowId="qa-4"
              onPress={() => void removeItem()}
              grow={1.02}
              className="w-full h-10 px-4 rounded-lg bg-[#ef4444]/15 text-[#fca5a5] text-[13px] font-medium flex items-center justify-between"
              focusedClassName="!bg-[#ef4444] !text-white ring-2 ring-white"
            >
              <span>Remove from Continue Watching</span>
            </Focusable>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function RowsScreen({
  scope,
  rows,
  active,
  onOpenHub,
}: {
  scope: string;
  rows: RowDef[];
  active: boolean;
  onOpenHub?: (target: HubTarget) => void;
}) {
  const nav = useNav();
  const bus = React.useMemo(makeBus, []);
  const [loaded, setLoaded] = React.useState<Record<string, TvItem[]>>({});
  const [activeRowId, setActiveRowId] = React.useState<string | null>(null);
  const [restore, setRestore] = React.useState<string | 'default' | null>(null);
  const [actionTarget, setActionTarget] = React.useState<ActionTarget | null>(null);
  const [surpriseItem, setSurpriseItem] = React.useState<TvItem | null>(null);
  const [localRefresh, setLocalRefresh] = React.useState(0);
  const restoreRef = React.useRef<typeof restore>(null);
  restoreRef.current = restore;

  const pickSurprise = React.useCallback(() => {
    const pool = new Map<string, TvItem>();
    for (const row of rows) {
      if (row.id === 'continue' || row.id === 'list') continue;
      for (const it of loaded[row.id] ?? []) {
        if (!pool.has(it.key)) pool.set(it.key, it);
      }
    }
    const list = Array.from(pool.values());
    if (!list.length) return;
    const candidates = surpriseItem && list.length > 1
      ? list.filter((x) => x.key !== surpriseItem.key)
      : list;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    setSurpriseItem(chosen);
  }, [loaded, rows, surpriseItem]);

  React.useEffect(() => {
    if (!active) {
      setRestore(null);
      return;
    }
    setRestore(recalledFocus(scope) ?? 'default');
    const t = setTimeout(() => setRestore(null), 2000);
    return () => clearTimeout(t);
  }, [active, scope]);

  const onUserFocus = React.useCallback(() => {
    if (restoreRef.current !== null) setRestore(null);
  }, []);

  const onLoaded = React.useCallback((id: string, items: TvItem[]) => {
    setLoaded((prev) => (prev[id] === items ? prev : { ...prev, [id]: items }));
  }, []);

  const defaultRow = rows.find((r) => (loaded[r.id]?.length ?? 0) > 0)?.id;
  const firstItem = defaultRow ? loaded[defaultRow][0] : null;
  const highlightedRow = activeRowId ?? defaultRow ?? null;
  const heroPool = React.useMemo(() => {
    for (const row of rows) {
      const withArt = (loaded[row.id] ?? []).filter((i) => i.backdrop);
      if (withArt.length >= 2) return withArt.slice(0, 6);
    }
    return [];
  }, [rows, loaded]);

  return (
    <div className="h-full w-full bg-[var(--lt-bg-base)] overflow-hidden">
      {/* Scrollable container lets the Hero glide away so browsing shows 2-3 full rows */}
      <div className="h-full w-full overflow-y-auto no-scrollbar pb-10">
        <Hero bus={bus} initial={firstItem} pool={heroPool} rotate={active} />
        {scope === 'home' && onOpenHub ? (
          <QuickHubStrip onOpenHub={onOpenHub} onSurprise={pickSurprise} />
        ) : null}
        {rows.map((row) => (
          <PosterRow
            key={row.id}
            row={row}
            scope={scope}
            restore={restore}
            isDefault={defaultRow === row.id}
            isActiveRow={highlightedRow === row.id}
            bus={bus}
            onLoaded={onLoaded}
            refreshToken={nav.refreshToken + localRefresh}
            onUserFocus={onUserFocus}
            onRowActive={setActiveRowId}
            onAction={setActionTarget}
          />
        ))}
      </div>

      <QuickActionSheet
        target={actionTarget}
        onClose={() => setActionTarget(null)}
        onListChanged={() => setLocalRefresh((n) => n + 1)}
      />
      <SurpriseModal
        item={surpriseItem}
        onClose={() => setSurpriseItem(null)}
        onReroll={pickSurprise}
      />
    </div>
  );
}

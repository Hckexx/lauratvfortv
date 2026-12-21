import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, FadeBottom, MetaPills, Poster, Scrim } from './components';
import { recalledFocus } from './focus';
import { useNav } from './nav';
import type { RowDef } from './data';
import type { TvItem } from './types';
import { removeContinueWatching } from '../features/progress/storage';
import { removeFromWatchlist } from '../services/storage/watchlist';

type Bus = { listeners: Set<(it: TvItem) => void>; emit: (it: TvItem) => void };
const makeBus = (): Bus => {
  const listeners = new Set<(it: TvItem) => void>();
  return { listeners, emit: (it) => listeners.forEach((l) => l(it)) };
};

const RANKED_ROWS = new Set(['trend-movies', 'trend-tv', 'm-trend', 't-trend', 'a-top']);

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
}) {
  const nav = useNav();
  const [bump, setBump] = React.useState(0);
  const [activeIdx, setActiveIdx] = React.useState(0);
  const scrollerRef = React.useRef<HTMLDivElement>(null);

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
              season: it.resume.season,
              episode: it.resume.episode,
            }
          : { name: 'title', kind: it.kind, id: it.id },
      );
    },
    [nav],
  );

  const remove = React.useCallback(
    async (it: TvItem) => {
      if (row.removable === 'continue') await removeContinueWatching(it.id, it.kind);
      else if (row.removable === 'list') await removeFromWatchlist(it.id, it.kind);
      setBump((n) => n + 1);
    },
    [row.removable],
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
        <div className="text-[#8b92a1] font-display text-[14.5px] font-semibold px-7 mt-1.5">
          {row.title}
        </div>
        <div className="flex px-7 py-2.5 overflow-hidden">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="w-[114px] xl:w-[124px] h-[171px] xl:h-[186px] rounded-[11px] bg-white/[0.04] shrink-0 mr-3 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (q.isError && !items.length) {
    return (
      <div className="mb-2 px-7">
        <div className="text-[#8b92a1] font-display text-[14.5px] font-semibold mt-1.5">{row.title}</div>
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
        <div className="text-[#f3f4f6] font-display text-[14.5px] font-semibold mt-1.5">{row.title}</div>
        <div className="text-[#6b7280] text-[12.5px] mt-1">{row.emptyText}</div>
      </div>
    );
  }

  const showRanks = RANKED_ROWS.has(row.id);

  return (
    <section className="mb-1.5 group/row relative tv-row-perf">
      <div className="flex items-center justify-between px-7 pt-1.5 pb-0.5">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`w-[3px] h-[14px] rounded-full transition-colors duration-150 ${
              isActiveRow ? 'bg-[var(--lt-accent)]' : 'bg-[var(--lt-accent)]/35'
            }`}
          />
          <h3
            className={`font-display text-[14.5px] font-semibold tracking-tight m-0 transition-colors duration-150 ${
              isActiveRow ? 'text-white' : 'text-[#8b92a1]'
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

      <div
        ref={scrollerRef}
        className="flex overflow-x-auto no-scrollbar px-7 py-2.5 scroll-smooth"
      >
        {items.map((item, index) => {
          const fid = `${row.id}|${item.key}`;
          const preferred = restore === 'default' ? isDefault && index === 0 : restore === fid;
          return (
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
              onLongPress={row.removable ? remove : undefined}
            />
          );
        })}
      </div>
    </section>
  );
}

/**
 * Dual-layer GPU crossfading Hero banner scaled for medium TV viewport proportions.
 */
export function Hero({ bus, initial, pool = [], rotate = false }: { bus: Bus; initial: TvItem | null; pool?: TvItem[]; rotate?: boolean }) {
  const nav = useNav();
  const [item, setItem] = React.useState<TvItem | null>(null);
  const [prevBg, setPrevBg] = React.useState<string | null>(null);
  const [currBg, setCurrBg] = React.useState<string | null>(null);
  const [currReady, setCurrReady] = React.useState(true);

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

  // Nobody is browsing the rows (just opened, or focus is on the menu / hero buttons): cycle the featured titles.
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

  const shown = item ?? initial;
  const nextBg = shown?.backdrop ?? shown?.poster ?? null;

  React.useEffect(() => {
    if (!nextBg || nextBg === currBg) return;
    setPrevBg(currBg);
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
    <div className="relative h-[54vh] min-h-[250px] max-h-[430px] shrink-0 bg-[#0b0d13] overflow-hidden">
      {prevBg ? (
        <img
          src={prevBg}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-top"
        />
      ) : null}
      {currBg ? (
        <img
          key={currBg}
          src={currBg}
          alt={shown?.title ?? ''}
          referrerPolicy="no-referrer"
          decoding="async"
          onLoad={() => setCurrReady(true)}
          className={`absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-300 ease-out ${
            currReady ? 'opacity-100' : 'opacity-0'
          } ${!shown?.backdrop ? 'left-[50%] w-[50%] opacity-55' : ''}`}
        />
      ) : null}

      <Scrim />
      <FadeBottom height={170} />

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
        <div className="absolute left-7 bottom-5 max-w-[540px] z-10">
          <MetaPills item={shown} />
          <h1 className="font-display text-[clamp(1.7rem,3.1vw,2.9rem)] leading-[1.04] font-extrabold tracking-tight text-white mt-2.5 mb-2 text-balance line-clamp-2 drop-shadow-[0_3px_14px_rgba(0,0,0,0.7)]">
            {shown.title}
          </h1>
          {shown.resume ? (
            <div className="text-[var(--lt-accent)] text-[11.5px] font-semibold mb-1">
              Continue · {shown.resume.label}
            </div>
          ) : null}
          {shown.overview ? (
            <p className="text-[#d4d8df] text-[13px] leading-[1.55] line-clamp-3 max-w-[52ch]">
              {shown.overview}
            </p>
          ) : null}
          <div className="flex items-center mt-3.5">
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

export function RowsScreen({
  scope,
  rows,
  active,
}: {
  scope: string;
  rows: RowDef[];
  active: boolean;
}) {
  const nav = useNav();
  const bus = React.useMemo(makeBus, []);
  const [loaded, setLoaded] = React.useState<Record<string, TvItem[]>>({});
  const [activeRowId, setActiveRowId] = React.useState<string | null>(null);
  const [restore, setRestore] = React.useState<string | 'default' | null>(null);
  const restoreRef = React.useRef<typeof restore>(null);
  restoreRef.current = restore;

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
    <div className="flex flex-col h-full w-full bg-[var(--lt-bg-base)] overflow-hidden">
      <Hero bus={bus} initial={firstItem} pool={heroPool} rotate={active} />
      <div className="flex-1 overflow-y-auto no-scrollbar pb-10">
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
            refreshToken={nav.refreshToken}
            onUserFocus={onUserFocus}
            onRowActive={setActiveRowId}
          />
        ))}
      </div>
    </div>
  );
}

import React from 'react';
import { Chip, Poster } from './components';
import { RowsScreen } from './RowsScreen';
import { ANIME_ROWS, useAnimeScheduleDay, useAnimeSeasonList } from './data';
import { useNav } from './nav';
import { currentSeason, SEASONS, type AnimeDay, type AnimeSeason } from '../services/jikan';
import type { TvItem } from './types';

const DAYS: { id: AnimeDay; label: string }[] = [
  { id: 'monday', label: 'Mon' },
  { id: 'tuesday', label: 'Tue' },
  { id: 'wednesday', label: 'Wed' },
  { id: 'thursday', label: 'Thu' },
  { id: 'friday', label: 'Fri' },
  { id: 'saturday', label: 'Sat' },
  { id: 'sunday', label: 'Sun' },
];

function todayDay(): AnimeDay {
  const idx = new Date().getDay();
  return DAYS[(idx + 6) % 7].id;
}

type Mode = 'featured' | 'schedule' | 'seasons';

export function AnimeScreen({ active }: { active: boolean }) {
  const nav = useNav();
  const [mode, setMode] = React.useState<Mode>('featured');
  const [day, setDay] = React.useState<AnimeDay>(todayDay);
  const initialSeason = React.useMemo(() => currentSeason(), []);
  const [year, setYear] = React.useState(initialSeason.year);
  const [season, setSeason] = React.useState<AnimeSeason>(initialSeason.season);

  const years = React.useMemo(
    () => [initialSeason.year, initialSeason.year - 1, initialSeason.year - 2, initialSeason.year - 3],
    [initialSeason.year],
  );

  const scheduleQ = useAnimeScheduleDay(day, mode === 'schedule');
  const seasonQ = useAnimeSeasonList(year, season, mode === 'seasons');

  const open = React.useCallback(
    (it: TvItem) => nav.open({ name: 'title', kind: it.kind, id: it.id }),
    [nav],
  );

  return (
    <div className="relative flex flex-col h-full w-full bg-[var(--lt-bg-base)] overflow-hidden">
      <div className="flex items-center justify-between px-7 py-2.5 border-b border-white/[0.06] bg-[var(--lt-bg-base)] z-20 shrink-0">
        <div className="flex items-center">
          <Chip
            rowId="anime-mode"
            label="Featured"
            selected={mode === 'featured'}
            preferred={active && mode === 'featured'}
            onPress={() => setMode('featured')}
          />
          <Chip
            rowId="anime-mode"
            label="Airing Schedule"
            selected={mode === 'schedule'}
            onPress={() => setMode('schedule')}
          />
          <Chip
            rowId="anime-mode"
            label="Seasons"
            selected={mode === 'seasons'}
            onPress={() => setMode('seasons')}
          />
        </div>
        <span className="text-[11px] text-[#8b92a1] hidden sm:inline">
          Sub &amp; Dub remembered per title
        </span>
      </div>

      {mode === 'featured' ? (
        <div className="flex-1 overflow-hidden">
          <RowsScreen scope="anime" rows={ANIME_ROWS} active={active} />
        </div>
      ) : mode === 'schedule' ? (
        <div className="flex-1 flex flex-col overflow-hidden px-7 pt-4">
          <div className="flex overflow-x-auto no-scrollbar pb-2 shrink-0">
            {DAYS.map((d) => (
              <Chip
                key={d.id}
                rowId="anime-days"
                label={d.label}
                selected={d.id === day}
                onPress={() => setDay(d.id)}
              />
            ))}
          </div>
          <div className="flex-1 overflow-y-auto no-scrollbar py-2 pb-12">
            {scheduleQ.isLoading ? (
              <div className="flex flex-wrap gap-3">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="w-[128px] xl:w-[140px] h-[192px] xl:h-[210px] rounded-[10px] bg-white/[0.04] animate-pulse" />
                ))}
              </div>
            ) : (scheduleQ.data?.length ?? 0) > 0 ? (
              <div className="flex flex-wrap gap-y-4">
                {scheduleQ.data!.map((it) => (
                  <Poster
                    key={it.key}
                    item={it}
                    scope="anime-sched"
                    fid={it.key}
                    rowId="anime-schedule-grid"
                    zone="grid"
                    onPress={open}
                  />
                ))}
              </div>
            ) : (
              <div className="text-[#8b92a1] text-[13px] pt-6">
                No scheduled episodes listed for this day.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden px-7 pt-4">
          <div className="flex flex-wrap items-center gap-3 pb-2 shrink-0">
            <div className="flex items-center">
              {SEASONS.map((s) => (
                <Chip
                  key={s.id}
                  rowId="anime-seasons"
                  label={s.label}
                  selected={s.id === season}
                  onPress={() => setSeason(s.id)}
                />
              ))}
            </div>
            <div className="flex items-center">
              {years.map((y) => (
                <Chip
                  key={y}
                  rowId="anime-years"
                  label={String(y)}
                  selected={y === year}
                  onPress={() => setYear(y)}
                />
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto no-scrollbar py-2 pb-12">
            {seasonQ.isLoading ? (
              <div className="flex flex-wrap gap-3">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="w-[128px] xl:w-[140px] h-[192px] xl:h-[210px] rounded-[10px] bg-white/[0.04] animate-pulse" />
                ))}
              </div>
            ) : (seasonQ.data?.length ?? 0) > 0 ? (
              <div className="flex flex-wrap gap-y-4">
                {seasonQ.data!.map((it) => (
                  <Poster
                    key={it.key}
                    item={it}
                    scope="anime-season"
                    fid={it.key}
                    rowId="anime-season-grid"
                    zone="grid"
                    onPress={open}
                  />
                ))}
              </div>
            ) : (
              <div className="text-[#8b92a1] text-[13px] pt-6">
                No anime found for {season} {year}.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

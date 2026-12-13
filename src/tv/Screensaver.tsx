import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchTrendingMovies, fetchTrendingTVShows } from '../services/media-api';
import { fromMedia, type TvItem } from './types';

function formatClock(d: Date) {
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Lightweight ambient living-room screensaver cycling trending fanart backdrops
 * with slow GPU Ken Burns drift and a refined clock. Wakes immediately on any key or pointer action.
 */
export function AmbientScreensaver({
  active,
  onDismiss,
}: {
  active: boolean;
  onDismiss: () => void;
}) {
  const [index, setIndex] = React.useState(0);
  const [now, setNow] = React.useState(() => new Date());

  const slidesQuery = useQuery({
    queryKey: ['screensaver-slides'],
    enabled: active,
    staleTime: 1000 * 60 * 30,
    queryFn: async (): Promise<TvItem[]> => {
      const [m, t] = await Promise.all([
        fetchTrendingMovies().catch(() => []),
        fetchTrendingTVShows().catch(() => []),
      ]);
      const combined = [...m.map((x) => fromMedia(x, 'movie')), ...t.map((x) => fromMedia(x, 'tv'))]
        .filter((x): x is TvItem => !!x && !!x.backdrop);
      return combined.slice(0, 14);
    },
  });

  const slides = slidesQuery.data ?? [];

  React.useEffect(() => {
    if (!active || slides.length < 2) return;
    const t = setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, 12000);
    return () => clearInterval(t);
  }, [active, slides.length]);

  React.useEffect(() => {
    if (!active) return;
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, [active]);

  React.useEffect(() => {
    if (!active) return;
    const wake = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      onDismiss();
    };
    const arm = setTimeout(() => {
      window.addEventListener('keydown', wake, { capture: true, once: true });
      window.addEventListener('mousedown', wake, { capture: true, once: true });
    }, 280);
    return () => {
      clearTimeout(arm);
      window.removeEventListener('keydown', wake, { capture: true });
      window.removeEventListener('mousedown', wake, { capture: true });
    };
  }, [active, onDismiss]);

  if (!active) return null;

  const current = slides[index % Math.max(1, slides.length)];

  return (
    <div
      data-focus-trap="true"
      className="fixed inset-0 z-[100] bg-[#08090d] overflow-hidden select-none"
    >
      {current?.backdrop ? (
        <img
          key={current.key}
          src={current.backdrop}
          alt={current.title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover animate-ken-burns"
        />
      ) : null}

      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(8,9,13,0.32) 0%, rgba(8,9,13,0.16) 45%, rgba(8,9,13,0.92) 100%)',
        }}
      />

      <div className="absolute top-7 left-9">
        <span className="font-display text-[17px] font-bold tracking-tight text-white/85">
          Laura<span className="text-[var(--lt-accent)]">TV</span>
        </span>
      </div>

      <div className="absolute top-7 right-9 text-right">
        <div className="font-display text-[32px] leading-none font-semibold text-white/92 tabular-nums">
          {formatClock(now)}
        </div>
      </div>

      <div className="absolute left-9 bottom-9 right-9 flex items-end justify-between gap-6">
        <div className="max-w-xl">
          {current ? (
            <>
              <div className="flex items-center gap-2 text-[12px] text-[#c8cdd6] mb-1.5">
                <span className="text-[var(--lt-accent)] font-semibold">
                  {current.kind === 'movie' ? 'Movie' : 'Series'}
                </span>
                {current.year ? (
                  <>
                    <span className="text-white/25">·</span>
                    <span className="tabular-nums">{current.year}</span>
                  </>
                ) : null}
                {current.rating ? (
                  <>
                    <span className="text-white/25">·</span>
                    <span className="tabular-nums">★ {current.rating.toFixed(1)}</span>
                  </>
                ) : null}
              </div>
              <h2 className="font-display text-[28px] leading-tight font-bold text-white text-balance">
                {current.title}
              </h2>
            </>
          ) : (
            <h2 className="font-display text-[24px] font-bold text-white/80">Ambient mode</h2>
          )}
        </div>
        <div className="text-[11.5px] text-white/50 whitespace-nowrap">
          Press any key to resume
        </div>
      </div>
    </div>
  );
}

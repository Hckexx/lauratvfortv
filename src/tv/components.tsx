import React from 'react';
import { Focusable } from './focus';
import type { TvItem } from './types';

export const Poster = React.memo(function Poster({
  item,
  scope,
  fid,
  rowId,
  zone = 'row',
  preferred,
  rank,
  onFocus,
  onPress,
  onLongPress,
}: {
  item: TvItem;
  scope: string;
  fid: string;
  rowId?: string;
  zone?: 'rail' | 'hero' | 'row' | 'grid' | 'modal';
  preferred?: boolean;
  rank?: number;
  onFocus?: (item: TvItem) => void;
  onPress: (item: TvItem) => void;
  onLongPress?: (item: TvItem) => void;
}) {
  const [imgFailed, setImgFailed] = React.useState(false);

  const ranked = rank !== undefined;

  return (
    <div
      className={`relative shrink-0 mr-3 group flex items-end ${
        ranked ? 'w-[158px] xl:w-[172px]' : 'w-[128px] xl:w-[140px]'
      }`}
    >
      {ranked ? (
        <span
          aria-hidden="true"
          className="pointer-events-none select-none font-display font-black leading-[0.82] text-[72px] xl:text-[80px] tracking-[-0.06em] text-transparent -mr-3 mb-9 shrink-0 z-0 tabular-nums"
          style={{ WebkitTextStroke: '1.75px rgba(255,255,255,0.42)' }}
        >
          {rank}
        </span>
      ) : null}

      <div className="relative z-10 w-[128px] xl:w-[140px] shrink-0">
        <Focusable
          scope={scope}
          fid={fid}
          rowId={rowId}
          zone={zone}
          preferred={preferred}
          onFocus={() => onFocus?.(item)}
          onPress={() => onPress(item)}
          onLongPress={onLongPress ? () => onLongPress(item) : undefined}
          grow={1.06}
          className="w-[128px] xl:w-[140px] bg-transparent border-0 p-0 block"
        >
          {(f) => (
            <>
              <div
                className={`relative w-[128px] xl:w-[140px] h-[192px] xl:h-[210px] rounded-[10px] overflow-hidden bg-[var(--lt-bg-surface)] transition-colors duration-150 ${
                  f
                    ? 'ring-[2px] ring-white shadow-[0_12px_28px_rgba(0,0,0,0.82)]'
                    : 'ring-1 ring-white/[0.08]'
                }`}
              >
                {item.poster && !imgFailed ? (
                  <img
                    src={item.poster}
                    alt={item.title}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover block"
                  />
                ) : (
                  <div className="w-full h-full p-2.5 flex flex-col items-center justify-center bg-gradient-to-br from-[#161b26] to-[#0c0e14]">
                    <span className="text-[#c8cdd6] text-[11.5px] font-medium text-center line-clamp-3">
                      {item.title}
                    </span>
                  </div>
                )}

                {f || item.resume ? (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                ) : null}

                {item.rating && f ? (
                  <span className="pointer-events-none absolute right-2 bottom-1.5 text-[10.5px] font-bold text-[var(--lt-accent)] tabular-nums">
                    ★ {item.rating.toFixed(1)}
                  </span>
                ) : null}

                {item.resume ? (
                  <div className="absolute left-0 right-0 bottom-0 h-[3px] bg-white/20">
                    <div
                      className="h-full bg-[var(--lt-accent)]"
                      style={{ width: `${Math.round((item.resume.percent ?? 0.05) * 100)}%` }}
                    />
                  </div>
                ) : null}
              </div>

              <div
                className={`text-[11.5px] font-medium mt-1.5 px-0.5 truncate transition-colors duration-150 ${
                  f ? 'text-white' : 'text-[#9ca3af]'
                }`}
              >
                {item.title}
              </div>
              {item.resume ? (
                <div className="text-[var(--lt-accent)] text-[10.5px] mt-0.5 px-0.5 truncate">
                  {item.resume.label}
                </div>
              ) : item.badge ? (
                <div className="text-[var(--lt-accent)] text-[10px] font-semibold mt-0.5 px-0.5 truncate">
                  {item.badge}
                </div>
              ) : item.year ? (
                <div className="text-[#6b7280] text-[10px] mt-0.5 px-0.5 truncate tabular-nums">
                  {item.year} · {item.kind === 'movie' ? 'Movie' : item.kind === 'tv' ? 'Series' : 'Anime'}
                </div>
              ) : null}
            </>
          )}
        </Focusable>

        {onLongPress ? (
          <button
            type="button"
            title="Options"
            aria-label={`Options for ${item.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onLongPress(item);
            }}
            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/80 text-[#f5f6f8] text-xs font-semibold opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--lt-accent)] hover:text-[#08090d] transition-opacity flex items-center justify-center cursor-pointer"
          >
            ⋯
          </button>
        ) : null}
      </div>
    </div>
  );
});

/**
 * Wide 16:9 landscape card for Continue Watching rows (Apple TV+ / Netflix style).
 * Uses backdrop still when available or a lightweight dark gradient frame for posters
 * (no duplicate blurred image pass on low-RAM TV GPUs).
 */
export const WideCard = React.memo(function WideCard({
  item,
  scope,
  fid,
  rowId,
  preferred,
  onFocus,
  onPress,
  onLongPress,
}: {
  item: TvItem;
  scope: string;
  fid: string;
  rowId?: string;
  preferred?: boolean;
  onFocus?: (item: TvItem) => void;
  onPress: (item: TvItem) => void;
  onLongPress?: (item: TvItem) => void;
}) {
  const [imgFailed, setImgFailed] = React.useState(false);
  const src = item.backdrop ?? item.poster;
  const isBackdrop = !!item.backdrop;

  return (
    <div className="relative shrink-0 mr-3.5 w-[216px] xl:w-[238px] group">
      <Focusable
        scope={scope}
        fid={fid}
        rowId={rowId}
        zone="row"
        preferred={preferred}
        onFocus={() => onFocus?.(item)}
        onPress={() => onPress(item)}
        onLongPress={onLongPress ? () => onLongPress(item) : undefined}
        grow={1.04}
        className="w-[216px] xl:w-[238px] bg-transparent border-0 p-0 block"
      >
        {(f) => (
          <>
            <div
              className={`relative w-[216px] xl:w-[238px] h-[122px] xl:h-[134px] rounded-[9px] overflow-hidden bg-gradient-to-br from-[#161b26] to-[#0b0d13] transition-colors duration-150 ${
                f
                  ? 'ring-[2px] ring-white shadow-[0_12px_28px_rgba(0,0,0,0.82)]'
                  : 'ring-1 ring-white/[0.09]'
              }`}
            >
              {src && !imgFailed ? (
                <img
                  src={src}
                  alt={item.title}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className={`relative w-full h-full block ${
                    isBackdrop ? 'object-cover' : 'object-contain'
                  }`}
                />
              ) : (
                <div className="w-full h-full p-3 flex items-center justify-center">
                  <span className="text-[#c8cdd6] text-[12px] font-medium text-center line-clamp-2">
                    {item.title}
                  </span>
                </div>
              )}

              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />

              {item.resume ? (
                <div className="pointer-events-none absolute left-2.5 right-2.5 bottom-2 flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-semibold text-[var(--lt-accent)] truncate">
                    {item.resume.label}
                  </span>
                  {item.resume.timeLeft ? (
                    <span className="text-white/80 tabular-nums shrink-0">
                      {item.resume.timeLeft}
                    </span>
                  ) : null}
                </div>
              ) : null}

              {item.resume ? (
                <div className="absolute left-0 right-0 bottom-0 h-[3px] bg-white/20">
                  <div
                    className="h-full bg-[var(--lt-accent)]"
                    style={{ width: `${Math.round((item.resume.percent ?? 0.06) * 100)}%` }}
                  />
                </div>
              ) : null}
            </div>

            <div
              className={`text-[12px] font-medium mt-1.5 px-0.5 truncate transition-colors duration-150 ${
                f ? 'text-white' : 'text-[#c8cdd6]'
              }`}
            >
              {item.title}
            </div>
          </>
        )}
      </Focusable>

      {onLongPress ? (
        <button
          type="button"
          title="Options"
          aria-label={`Options for ${item.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onLongPress(item);
          }}
          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/80 text-[#f5f6f8] text-xs font-semibold opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--lt-accent)] hover:text-[#08090d] transition-opacity flex items-center justify-center cursor-pointer"
        >
          ⋯
        </button>
      ) : null}
    </div>
  );
});

export function Button({
  label,
  onPress,
  primary,
  preferred,
  onFocus,
  small,
  rowId,
  zone,
  entry,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  preferred?: boolean;
  entry?: boolean;
  onFocus?: () => void;
  small?: boolean;
  rowId?: string;
  zone?: 'rail' | 'hero' | 'row' | 'grid' | 'modal';
}) {
  return (
    <Focusable
      onPress={onPress}
      onFocus={onFocus}
      preferred={preferred}
      entry={entry}
      rowId={rowId}
      zone={zone}
      grow={1.03}
      className={`inline-flex items-center justify-center mr-2.5 mb-1.5 font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 ${
        small
          ? 'min-w-[78px] h-8 px-4 rounded-full text-[12px]'
          : 'min-w-[112px] h-9 px-5 rounded-full text-[12.5px]'
      } ${
        primary
          ? 'bg-[#f5f6f8] text-[#08090d] ring-1 ring-transparent'
          : 'bg-white/[0.08] text-[#f3f4f6] ring-1 ring-white/[0.12]'
      }`}
      focusedClassName={
        primary
          ? '!bg-[var(--lt-accent)] !text-[#08090d] !ring-2 !ring-white shadow-[0_6px_18px_rgba(0,0,0,0.45)]'
          : '!bg-white/[0.18] !text-white !ring-2 !ring-white'
      }
    >
      <span className="truncate">{label}</span>
    </Focusable>
  );
}

export function Chip({
  label,
  sublabel,
  selected,
  onPress,
  onFocus,
  preferred,
  rowId,
  zone,
  tone,
  entry,
}: {
  label: string;
  sublabel?: string;
  selected?: boolean;
  onPress: () => void;
  onFocus?: () => void;
  preferred?: boolean;
  rowId?: string;
  zone?: 'rail' | 'hero' | 'row' | 'grid' | 'modal';
  tone?: 'fast' | 'good' | 'slow' | 'unstable' | 'unknown';
  entry?: boolean;
}) {
  const toneClass =
    tone === 'fast'
      ? 'text-[#34d399]'
      : tone === 'unstable'
      ? 'text-[#f87171]'
      : tone === 'slow'
      ? 'text-[#fbbf24]'
      : 'text-[#9ca3af]';

  return (
    <Focusable
      onPress={onPress}
      onFocus={onFocus}
      preferred={preferred}
      entry={entry}
      rowId={rowId}
      zone={zone}
      grow={1.03}
      className={`inline-flex items-center justify-center gap-1.5 h-8 px-3.5 rounded-full mr-2 mb-1.5 text-[12px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
        selected
          ? 'bg-[var(--lt-accent-muted)] text-[var(--lt-accent)] ring-1 ring-[var(--lt-accent-border)]'
          : 'bg-[var(--lt-bg-surface)] text-[#d1d5db] ring-1 ring-white/[0.09]'
      }`}
      focusedClassName="!ring-2 !ring-white !bg-white/[0.16] !text-white"
    >
      <span className="truncate">{label}</span>
      {sublabel ? (
        <span className={`text-[10.5px] font-medium tabular-nums ${selected ? 'text-white' : toneClass}`}>
          {sublabel}
        </span>
      ) : null}
    </Focusable>
  );
}

export function Scrim() {
  return (
    <div
      className="pointer-events-none absolute inset-0"
      style={{
        background:
          'linear-gradient(90deg, var(--lt-bg-base) 0%, rgba(8,9,13,0.92) 28%, rgba(8,9,13,0.48) 58%, rgba(8,9,13,0.12) 100%)',
      }}
    />
  );
}

export function FadeBottom({ height }: { height: number }) {
  return (
    <div
      className="pointer-events-none absolute left-0 right-0 bottom-0"
      style={{
        height,
        background:
          'linear-gradient(180deg, rgba(8,9,13,0) 0%, rgba(8,9,13,0.82) 64%, var(--lt-bg-base) 100%)',
      }}
    />
  );
}

export function Meta({ item }: { item: Pick<TvItem, 'kind' | 'year' | 'rating'> }) {
  const kindLabel = item.kind === 'movie' ? 'Movie' : item.kind === 'tv' ? 'Series' : 'Anime';
  return (
    <div className="flex items-center gap-2 text-[12px] font-medium text-[#c8cdd6]">
      <span className="text-[var(--lt-accent)] font-semibold">{kindLabel}</span>
      {item.year ? (
        <>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span className="tabular-nums">{item.year}</span>
        </>
      ) : null}
      {item.rating ? (
        <>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span className="text-[#f3f4f6] font-semibold tabular-nums">
            ★ {item.rating.toFixed(1)}
          </span>
        </>
      ) : null}
    </div>
  );
}

/** Kind / year / rating as small pills (used on the hero and the title page). */
export function MetaPills({ item }: { item: Pick<TvItem, 'kind' | 'year' | 'rating'> }) {
  const kindLabel = item.kind === 'movie' ? 'Movie' : item.kind === 'tv' ? 'Series' : 'Anime';
  return (
    <div className="flex items-center gap-1.5">
      <span className="px-2.5 py-[3px] rounded-full bg-[var(--lt-accent)] text-[#08090d] text-[10px] font-extrabold uppercase tracking-[0.12em]">
        {kindLabel}
      </span>
      {item.year ? <span className="text-[12px] font-semibold text-[#e5e7eb] tabular-nums">{item.year}</span> : null}
      {item.rating ? (
        <span className="px-2 py-[3px] rounded-full bg-white/10 text-[11px] font-bold text-[var(--lt-accent)] tabular-nums">
          ★ {item.rating.toFixed(1)}
        </span>
      ) : null}
    </div>
  );
}

/** Section heading with the gold accent bar. */
export function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-2 font-display text-[14.5px] font-semibold text-white m-0">
      <span aria-hidden="true" className="w-[3px] h-[14px] rounded-full bg-[var(--lt-accent)]" />
      {children}
    </h3>
  );
}

export function Spinner({ text }: { text?: string }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-2.5 h-full">
      <div className="w-6 h-6 rounded-full border-2 border-white/15 border-t-[var(--lt-accent)] animate-spin" />
      <span className="text-[#9ca3af] text-[12.5px]">{text ?? 'Loading…'}</span>
    </div>
  );
}

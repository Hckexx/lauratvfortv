import React from 'react';
import { Focusable } from './focus';
import type { TvItem } from './types';

export const Poster = React.memo(function Poster({
  item,
  scope,
  fid,
  rowId,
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
  preferred?: boolean;
  rank?: number;
  onFocus?: (item: TvItem) => void;
  onPress: (item: TvItem) => void;
  onLongPress?: (item: TvItem) => void;
}) {
  const [imgFailed, setImgFailed] = React.useState(false);

  return (
    <div className="relative shrink-0 mr-4 w-[152px] group">
      <Focusable
        scope={scope}
        fid={fid}
        rowId={rowId}
        zone="row"
        preferred={preferred}
        onFocus={() => onFocus?.(item)}
        onPress={() => onPress(item)}
        onLongPress={onLongPress ? () => onLongPress(item) : undefined}
        grow={1.07}
        className="w-[152px] bg-transparent border-0 p-0 block"
      >
        {(f) => (
          <>
            <div
              className={`relative w-[152px] h-[228px] rounded-[10px] overflow-hidden bg-[var(--lt-bg-surface)] transition-all duration-150 ${
                f
                  ? 'ring-[2.5px] ring-white shadow-[0_14px_32px_rgba(0,0,0,0.75)]'
                  : 'ring-1 ring-white/8'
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
                <div className="w-full h-full p-3 flex flex-col items-center justify-center bg-gradient-to-br from-[#181d28] to-[#0f1218]">
                  <span className="text-[#d1d5db] text-[13px] font-medium text-center line-clamp-3">
                    {item.title}
                  </span>
                </div>
              )}

              <div
                className={`pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 via-black/35 to-transparent transition-opacity duration-150 ${
                  f || item.resume || rank ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {rank !== undefined ? (
                <span className="pointer-events-none absolute left-2.5 bottom-2 font-display text-[28px] leading-none font-extrabold text-white/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] tabular-nums">
                  {rank}
                </span>
              ) : null}

              {item.rating && f ? (
                <span className="pointer-events-none absolute right-2.5 bottom-2.5 text-[12px] font-semibold text-[var(--lt-accent)] tabular-nums">
                  ★ {item.rating.toFixed(1)}
                </span>
              ) : null}

              {item.resume ? (
                <div className="absolute left-0 right-0 bottom-0 h-[4px] bg-white/20">
                  <div
                    className="h-full bg-[var(--lt-accent)]"
                    style={{ width: `${Math.round((item.resume.percent ?? 0.05) * 100)}%` }}
                  />
                </div>
              ) : null}
            </div>

            <div
              className={`text-[13px] font-medium mt-2 px-0.5 truncate transition-colors duration-150 ${
                f ? 'text-white' : 'text-[#9ca3af]'
              }`}
            >
              {item.title}
            </div>
            {item.resume ? (
              <div className="text-[var(--lt-accent)] text-[12px] mt-0.5 px-0.5 truncate">
                {item.resume.label}
              </div>
            ) : null}
          </>
        )}
      </Focusable>

      {onLongPress ? (
        <button
          type="button"
          title="Remove"
          aria-label={`Remove ${item.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onLongPress(item);
          }}
          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/80 text-[#f5f6f8] text-sm font-semibold opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[#ef4444] transition-opacity flex items-center justify-center cursor-pointer"
        >
          ×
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
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  preferred?: boolean;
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
      rowId={rowId}
      zone={zone}
      grow={1.04}
      className={`inline-flex items-center justify-center mr-3 mb-2 font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 ${
        small
          ? 'min-w-[96px] h-10 px-4 rounded-lg text-[14px]'
          : 'min-w-[144px] h-12 px-6 rounded-lg text-[15px]'
      } ${
        primary
          ? 'bg-[#f5f6f8] text-[#090b0f] ring-2 ring-transparent'
          : 'bg-white/10 text-[#f5f6f8] ring-1 ring-white/14'
      }`}
      focusedClassName={
        primary
          ? '!bg-[var(--lt-accent)] !text-[#090b0f] !ring-white shadow-[0_8px_24px_rgba(0,0,0,0.45)]'
          : '!bg-white/20 !text-white !ring-2 !ring-white'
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
      rowId={rowId}
      zone={zone}
      grow={1.03}
      className={`inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg mr-2.5 mb-2 text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 ${
        selected
          ? 'bg-[var(--lt-accent-muted)] text-[var(--lt-accent)] ring-1 ring-[var(--lt-accent-border)]'
          : 'bg-[var(--lt-bg-surface)] text-[#d1d5db] ring-1 ring-white/10'
      }`}
      focusedClassName="!ring-2 !ring-white !bg-white/15 !text-white"
    >
      <span className="truncate">{label}</span>
      {sublabel ? (
        <span className={`text-[11px] font-medium tabular-nums ${selected ? 'text-white' : toneClass}`}>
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
          'linear-gradient(90deg, var(--lt-bg-base) 0%, rgba(9,11,15,0.92) 30%, rgba(9,11,15,0.52) 60%, rgba(9,11,15,0.12) 100%)',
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
          'linear-gradient(180deg, rgba(9,11,15,0) 0%, rgba(9,11,15,0.82) 62%, var(--lt-bg-base) 100%)',
      }}
    />
  );
}

export function Meta({ item }: { item: Pick<TvItem, 'kind' | 'year' | 'rating'> }) {
  const kindLabel = item.kind === 'movie' ? 'Movie' : item.kind === 'tv' ? 'Series' : 'Anime';
  return (
    <div className="flex items-center gap-2.5 text-[14px] font-medium text-[#d1d5db]">
      <span className="text-[var(--lt-accent)] font-semibold">{kindLabel}</span>
      {item.year ? (
        <>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span className="tabular-nums">{item.year}</span>
        </>
      ) : null}
      {item.rating ? (
        <>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span className="text-[#f5f6f8] font-semibold tabular-nums">
            ★ {item.rating.toFixed(1)}
          </span>
        </>
      ) : null}
    </div>
  );
}

export function Spinner({ text }: { text?: string }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-3 h-full">
      <div className="w-8 h-8 rounded-full border-2 border-white/15 border-t-[var(--lt-accent)] animate-spin" />
      <span className="text-[#9ca3af] text-[15px]">{text ?? 'Loading…'}</span>
    </div>
  );
}

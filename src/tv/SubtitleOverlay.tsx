import React from 'react';
import { getActiveCueLines, type SubtitleCue } from '../features/player/custom-subtitles';
import type { SubBgOpacity, SubFontSize, SubPosition } from '../features/player/subtitle-audio-pref';

const FONT_SIZE_CLASS: Record<SubFontSize, string> = {
  sm: 'text-[18px] leading-[1.32]',
  md: 'text-[23px] leading-[1.3]',
  lg: 'text-[29px] leading-[1.28]',
  xl: 'text-[35px] leading-[1.24]',
};

const POSITION_CLASS: Record<SubPosition, string> = {
  bottom: 'bottom-[5.5%]',
  low: 'bottom-[12%]',
  mid: 'bottom-[21%]',
};

const BG_CLASS: Record<SubBgOpacity, string> = {
  0: 'bg-transparent',
  45: 'bg-black/45',
  75: 'bg-black/75',
  92: 'bg-black/92',
};

export const SubtitleOverlay = React.memo(function SubtitleOverlay({
  cues,
  timeSec,
  offsetSec,
  enabled,
  fontSize,
  position,
  bgOpacity,
  drawerOpen,
}: {
  cues: SubtitleCue[];
  timeSec: number;
  offsetSec: number;
  enabled: boolean;
  fontSize: SubFontSize;
  position: SubPosition;
  bgOpacity: SubBgOpacity;
  drawerOpen: boolean;
}) {
  if (!enabled || !cues.length || drawerOpen) return null;
  const lines = getActiveCueLines(cues, timeSec - offsetSec);
  if (!lines.length) return null;

  return (
    <div
      aria-live="off"
      className={`pointer-events-none absolute left-0 right-0 z-10 flex flex-col items-center justify-end px-[7%] ${POSITION_CLASS[position]}`}
    >
      <div
        className={`max-w-[88%] rounded-md px-3.5 py-1.5 text-center font-semibold tracking-[0.01em] text-white ${FONT_SIZE_CLASS[fontSize]} ${BG_CLASS[bgOpacity]} ${
          bgOpacity === 0 ? '[text-shadow:0_2px_4px_rgba(0,0,0,0.95),0_0_10px_rgba(0,0,0,0.9)]' : '[text-shadow:0_1px_2px_rgba(0,0,0,0.8)]'
        }`}
      >
        {lines.map((line, i) => (
          <div key={i}>{line}</div>
        ))}
      </div>
    </div>
  );
});

import type { Marker, Track } from '../types/amv';

interface TemplateWireframeProps {
  width: number;
  height: number;
  tracks: Track[];
  markers: Marker[];
  durationSec: number;
  compact?: boolean;
}

export function TemplateWireframe({
  width,
  height,
  tracks,
  markers,
  durationSec,
  compact = false,
}: TemplateWireframeProps) {
  const ratio = width / Math.max(1, height);
  const isVertical = ratio < 0.9;
  const isFourThree = ratio > 1.2 && ratio < 1.5;

  const frameBoxClass = isVertical
    ? 'w-8 h-14'
    : isFourThree
      ? 'w-14 h-11'
      : 'w-16 h-10';

  const displayTracks = tracks.slice(0, 4);

  return (
    <div
      className={`w-full ${compact ? 'h-24 px-3 py-2.5' : 'h-32 px-4 py-3'} bg-zinc-100 dark:bg-zinc-900/90 border-b border-zinc-200 dark:border-white/[0.07] flex items-center gap-4 select-none`}
    >
      {/* Left: Geometric Aspect Ratio Wireframe */}
      <div className="shrink-0 flex flex-col items-center justify-center gap-1.5">
        <div
          className={`${frameBoxClass} border border-zinc-400/70 dark:border-zinc-600 rounded-sm bg-white dark:bg-zinc-950 flex items-center justify-center relative`}
        >
          <div className="w-2.5 h-2.5 border border-zinc-300 dark:border-zinc-700 rounded-[1px]" />
          <span className="absolute -bottom-1 -right-1 w-1.5 h-1.5 bg-zinc-400 dark:bg-zinc-500 rounded-full" />
        </div>
        <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
          {isVertical ? '9:16' : isFourThree ? '4:3' : '16:9'}
        </span>
      </div>

      {/* Right: Minimalist Timeline Schematic */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5">
        {/* Marker rule */}
        <div className="relative h-2 border-b border-zinc-300/80 dark:border-zinc-700/80">
          {markers.slice(0, 8).map((m) => {
            const leftPct = Math.max(4, Math.min(96, (m.time / Math.max(1, durationSec)) * 100));
            return (
              <span
                key={m.id}
                style={{ left: `${leftPct}%` }}
                className="absolute bottom-0 w-px h-1.5 bg-blue-600 dark:bg-blue-400"
              />
            );
          })}
        </div>

        {/* Track lanes */}
        <div className="space-y-1">
          {displayTracks.map((t, idx) => {
            const isAudio = t.type === 'audio';
            const barWidth = idx === 0 ? 'w-3/4' : idx === 1 ? 'w-11/12' : 'w-full';
            return (
              <div key={t.id} className="flex items-center gap-2">
                <span className="w-5 text-[9px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0 uppercase">
                  {t.id.slice(0, 2)}
                </span>
                <div className="flex-1 h-2.5 rounded-[2px] bg-zinc-200/80 dark:bg-zinc-800/80 overflow-hidden flex items-center">
                  <div
                    className={`h-full ${barWidth} ${
                      isAudio
                        ? 'bg-zinc-400/70 dark:bg-zinc-600'
                        : 'bg-zinc-800/80 dark:bg-zinc-300/80'
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

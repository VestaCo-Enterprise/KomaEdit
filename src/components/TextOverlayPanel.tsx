import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AudioLines,
  MessageCircle,
  Plus,
  Sparkles,
  Square,
  Type,
} from 'lucide-react';
import {
  DEFAULT_CLIP_TEXT_OVERLAY,
  SFX_STICKER_PRESETS,
} from '../lib/fxColorEngine';
import { generateId } from '../lib/templates';
import type {
  AmvProject,
  Clip,
  ClipTextOverlay,
  OverlayKind,
  TextAnimType,
  Track,
} from '../types/amv';

interface TextOverlayPanelProps {
  project: AmvProject;
  currentTime: number;
  selectedClips: Clip[];
  onSelectClips: (ids: Set<string>) => void;
  onUpdateProject: (updated: AmvProject, recordUndo?: boolean) => void;
}

const FONT_OPTIONS = [
  'Plus Jakarta Sans',
  'Space Grotesk',
  'Impact',
  'JetBrains Mono',
  'Georgia',
];

export function TextOverlayPanel({
  project,
  currentTime,
  selectedClips,
  onSelectClips,
  onUpdateProject,
}: TextOverlayPanelProps) {
  const overlayClip =
    selectedClips.find((c) => Boolean(c.textOverlay)) || null;

  const cfg: ClipTextOverlay = overlayClip?.textOverlay || DEFAULT_CLIP_TEXT_OVERLAY;

  const spawnOverlayClip = (
    name: string,
    patch: Partial<ClipTextOverlay>,
  ) => {
    let targetTrack = project.tracks.find((t) => t.type === 'text' && !t.locked);
    let nextTracks: Track[] = project.tracks;

    if (!targetTrack) {
      targetTrack = {
        id: generateId('t'),
        name: `T${project.tracks.filter((t) => t.type === 'text').length + 1} · Text & GFX`,
        type: 'text',
        muted: false,
        solo: false,
        visible: true,
        locked: false,
        color: '#D97706',
      };
      nextTracks = [targetTrack, ...project.tracks];
    }

    const startTime = Number(
      Math.max(0, Math.min(project.settings.durationSec - 0.8, currentTime)).toFixed(2),
    );
    const clip: Clip = {
      id: generateId('txt'),
      trackId: targetTrack.id,
      mediaId: 'overlay_graphic',
      name,
      startTime,
      duration: Math.min(3, Math.max(1, project.settings.durationSec - startTime)),
      inPoint: 0,
      color: '#D97706',
      textOverlay: { ...DEFAULT_CLIP_TEXT_OVERLAY, ...patch },
    };

    onUpdateProject(
      {
        ...project,
        tracks: nextTracks,
        clips: [...project.clips, clip],
      },
      true,
    );
    onSelectClips(new Set([clip.id]));
  };

  const updateOverlay = (patch: Partial<ClipTextOverlay>, recordUndo = false) => {
    if (!overlayClip) return;
    const prev = overlayClip.textOverlay || DEFAULT_CLIP_TEXT_OVERLAY;
    onUpdateProject(
      {
        ...project,
        clips: project.clips.map((c) =>
          c.id === overlayClip.id
            ? {
                ...c,
                name: patch.text ? patch.text.slice(0, 28) : c.name,
                textOverlay: { ...prev, ...patch },
              }
            : c,
        ),
      },
      recordUndo,
    );
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#0E1014] flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-950 dark:text-white">Text, Titles &amp; Anime GFX</span>
        <button
          type="button"
          onClick={() => spawnOverlayClip('Title Text', { kind: 'text', text: 'ANIME EDIT' })}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-md"
        >
          <Plus className="w-3 h-3" />
          Add Title
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Quick Overlay & Shape Spawners */}
        <div className="space-y-1.5 pb-3 border-b border-zinc-200 dark:border-white/[0.06]">
          <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">Shapes &amp; Overlays</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { kind: 'text', label: 'Title', icon: Type, text: 'MAIN TITLE' },
                { kind: 'manga-bubble', label: 'Bubble', icon: MessageCircle, text: 'NANI?!' },
                { kind: 'manga-panel', label: 'Manga Panel', icon: Square, text: 'CHAPTER 01' },
                { kind: 'arrow-callout', label: 'Callout', icon: Sparkles, text: 'TARGET' },
                { kind: 'progress-bar', label: 'Progress Bar', icon: Sparkles, text: 'TRACK PROGRESS' },
                { kind: 'audio-spectrum', label: 'Spectrum', icon: AudioLines, text: 'BEAT EQ' },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() =>
                    spawnOverlayClip(item.label, {
                      kind: item.kind as OverlayKind,
                      text: item.text,
                    })
                  }
                  className="flex items-center justify-center gap-1 py-1.5 px-1.5 text-[10px] font-medium bg-zinc-50 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/10 border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 rounded-md"
                >
                  <Icon className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Anime SFX Stickers */}
        <div className="space-y-1.5 pb-3 border-b border-zinc-200 dark:border-white/[0.06]">
          <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">Anime SFX Stickers</span>
          <div className="grid grid-cols-3 gap-1.5">
            {SFX_STICKER_PRESETS.map((sfx) => (
              <button
                key={sfx.label}
                type="button"
                onClick={() =>
                  spawnOverlayClip(sfx.label, {
                    kind: 'sfx-sticker',
                    text: sfx.label,
                    fontFamily: 'Impact',
                    fontSize: 72,
                    italic: true,
                    textColor: sfx.color,
                    accentColor: sfx.accent,
                    strokeWidth: 4,
                    animation: 'kinetic-pop',
                  })
                }
                style={{ color: sfx.color }}
                className="py-1.5 text-xs font-extrabold italic bg-zinc-900 dark:bg-[#0B0C0E] hover:bg-zinc-800 dark:hover:bg-white/10 border border-zinc-300 dark:border-white/10 rounded-md tracking-wider"
              >
                {sfx.label}
              </button>
            ))}
          </div>
        </div>

        {!overlayClip ? (
          <div className="text-xs text-zinc-500 dark:text-zinc-400 py-6 text-center">
            Click any Title, Shape, or SFX Sticker above to insert it at the playhead, or select an existing text clip to customize typography and animations.
          </div>
        ) : (
          <div className="space-y-3">
            {/* Text Copy & Layer Type */}
            <div className="space-y-1.5">
              <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Overlay Text</label>
              <input
                type="text"
                value={cfg.text}
                onChange={(e) => updateOverlay({ text: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-lg text-zinc-900 dark:text-white focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Font Family</label>
                <select
                  value={cfg.fontFamily}
                  onChange={(e) => updateOverlay({ fontFamily: e.target.value }, true)}
                  className="w-full px-2 py-1 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                >
                  {FONT_OPTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Kinetic Animation</label>
                <select
                  value={cfg.animation}
                  onChange={(e) =>
                    updateOverlay({ animation: e.target.value as TextAnimType }, true)
                  }
                  className="w-full px-2 py-1 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                >
                  <option value="none">Static</option>
                  <option value="fade">Smooth Fade</option>
                  <option value="slide-up">Slide Up</option>
                  <option value="kinetic-pop">Kinetic Pop</option>
                  <option value="typewriter">Typewriter</option>
                  <option value="glitch-reveal">Glitch Reveal</option>
                </select>
              </div>
            </div>

            {/* Size, Weight, Italic, Align */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  <span>Size</span>
                  <span className="text-zinc-950 dark:text-white">{cfg.fontSize}px</span>
                </div>
                <input
                  type="range"
                  min={14}
                  max={140}
                  value={cfg.fontSize}
                  onChange={(e) => updateOverlay({ fontSize: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  <span>Tracking</span>
                  <span className="text-zinc-950 dark:text-white">{cfg.letterSpacing}px</span>
                </div>
                <input
                  type="range"
                  min={-2}
                  max={20}
                  value={cfg.letterSpacing}
                  onChange={(e) => updateOverlay({ letterSpacing: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={cfg.fontWeight}
                onChange={(e) =>
                  updateOverlay({ fontWeight: e.target.value as ClipTextOverlay['fontWeight'] }, true)
                }
                className="px-2 py-1 text-[11px] bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
              >
                <option value="400">Regular</option>
                <option value="600">Semibold</option>
                <option value="700">Bold</option>
                <option value="800">ExtraBold</option>
              </select>
              <button
                type="button"
                onClick={() => updateOverlay({ italic: !cfg.italic }, true)}
                className={`px-2.5 py-1 text-[11px] italic rounded border ${
                  cfg.italic
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                I
              </button>
              <div className="flex items-center bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded ml-auto">
                {(
                  [
                    { id: 'left', icon: AlignLeft },
                    { id: 'center', icon: AlignCenter },
                    { id: 'right', icon: AlignRight },
                  ] as const
                ).map((al) => {
                  const Icon = al.icon;
                  return (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => updateOverlay({ align: al.id }, true)}
                      className={`p-1.5 rounded ${
                        cfg.align === al.id ? 'bg-zinc-200 dark:bg-white/15 text-zinc-950 dark:text-white' : 'text-zinc-400'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Colors, Stroke, Shadow, BG Box */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-200 dark:border-white/[0.06]">
              <label className="flex items-center gap-1.5 text-[10px] text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded px-2 py-1">
                <input
                  type="color"
                  value={cfg.textColor}
                  onChange={(e) => updateOverlay({ textColor: e.target.value })}
                  className="w-5 h-4 bg-transparent border-0 cursor-pointer"
                />
                Fill
              </label>
              <label className="flex items-center gap-1.5 text-[10px] text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded px-2 py-1">
                <input
                  type="color"
                  value={cfg.strokeColor}
                  onChange={(e) => updateOverlay({ strokeColor: e.target.value })}
                  className="w-5 h-4 bg-transparent border-0 cursor-pointer"
                />
                Stroke
              </label>
              <label className="flex items-center gap-1.5 text-[10px] text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded px-2 py-1">
                <input
                  type="color"
                  value={cfg.accentColor}
                  onChange={(e) => updateOverlay({ accentColor: e.target.value })}
                  className="w-5 h-4 bg-transparent border-0 cursor-pointer"
                />
                Accent
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  <span>Outline Width</span>
                  <span className="text-zinc-950 dark:text-white">{cfg.strokeWidth}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={cfg.strokeWidth}
                  onChange={(e) => updateOverlay({ strokeWidth: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  <span>Drop Shadow</span>
                  <span className="text-zinc-950 dark:text-white">{cfg.shadowBlur}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  value={cfg.shadowBlur}
                  onChange={(e) => updateOverlay({ shadowBlur: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => updateOverlay({ bgEnabled: !cfg.bgEnabled }, true)}
                className={`px-2.5 py-1 text-[11px] rounded border ${
                  cfg.bgEnabled
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                Background Box {cfg.bgEnabled ? 'ON' : 'OFF'}
              </button>
              {cfg.bgEnabled && (
                <label className="flex items-center gap-1.5 text-[10px] text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded px-2 py-1">
                  <input
                    type="color"
                    value={cfg.bgColor}
                    onChange={(e) => updateOverlay({ bgColor: e.target.value })}
                    className="w-5 h-4 bg-transparent border-0 cursor-pointer"
                  />
                  Box Color
                </label>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

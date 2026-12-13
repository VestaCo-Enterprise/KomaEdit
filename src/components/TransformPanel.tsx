import { useState } from 'react';
import {
  Activity,
  Blend,
  Crop,
  Crosshair,
  Diamond,
  FlipHorizontal,
  FlipVertical,
  Gauge,
  KeyRound,
  Layers,
  Move,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { generateId } from '../lib/templates';
import {
  DEFAULT_CLIP_TRANSFORM,
  getLayoutPresetPatch,
  getPresetSpeedMultiplier,
  type LayoutPresetId,
} from '../lib/transformEngine';
import type {
  AmvProject,
  BlendModeType,
  Clip,
  ClipKeyframes,
  ClipTransform,
  EasingMode,
  KeyframePoint,
  MaskShapeType,
} from '../types/amv';

interface TransformPanelProps {
  project: AmvProject;
  currentTime: number;
  selectedClips: Clip[];
  onSeek: (time: number) => void;
  onUpdateProject: (updated: AmvProject, recordUndo?: boolean) => void;
}

type KeyframeProp = keyof ClipKeyframes;

const ASPECT_PRESETS = [
  { label: '16:9', w: 1920, h: 1080 },
  { label: '9:16', w: 1080, h: 1920 },
  { label: '1:1', w: 1080, h: 1080 },
  { label: '4:3', w: 1440, h: 1080 },
  { label: '21:9', w: 2560, h: 1080 },
];

const LAYOUT_PRESETS: { id: LayoutPresetId; label: string }[] = [
  { id: 'full', label: 'Full' },
  { id: 'pip-tr', label: 'PiP TR' },
  { id: 'pip-br', label: 'PiP BR' },
  { id: 'split-left', label: 'Left 50%' },
  { id: 'split-right', label: 'Right 50%' },
  { id: 'split-top', label: 'Top 50%' },
  { id: 'split-bottom', label: 'Bot 50%' },
  { id: 'manga-3col', label: 'Manga Col' },
];

export function TransformPanel({
  project,
  currentTime,
  selectedClips,
  onSeek,
  onUpdateProject,
}: TransformPanelProps) {
  const [subTab, setSubTab] = useState<'motion' | 'time' | 'keymask'>('motion');
  const [selectedEasing, setSelectedEasing] = useState<EasingMode>('ease-in-out');

  const visualClip =
    selectedClips.find((c) => {
      const tr = project.tracks.find((t) => t.id === c.trackId);
      return tr?.type !== 'audio';
    }) ||
    selectedClips[0] ||
    null;

  const transform: ClipTransform = visualClip?.transform || DEFAULT_CLIP_TRANSFORM;
  const keyframes: ClipKeyframes = visualClip?.keyframes || {};
  const clipLocalTime = visualClip
    ? Math.max(0, Math.min(visualClip.duration, Number((currentTime - visualClip.startTime).toFixed(2))))
    : 0;

  const updateTransform = (patch: Partial<ClipTransform>, recordUndo = false) => {
    if (!visualClip) return;
    const prev = visualClip.transform || DEFAULT_CLIP_TRANSFORM;
    const targetIds = new Set(selectedClips.map((c) => c.id));
    if (targetIds.size === 0) targetIds.add(visualClip.id);

    onUpdateProject(
      {
        ...project,
        clips: project.clips.map((c) =>
          targetIds.has(c.id) ? { ...c, transform: { ...prev, ...patch } } : c,
        ),
      },
      recordUndo,
    );
  };

  const hasKeyframeNear = (prop: KeyframeProp): KeyframePoint | undefined => {
    const list = keyframes[prop] || [];
    return list.find((kf) => Math.abs(kf.time - clipLocalTime) <= 0.08);
  };

  const toggleKeyframe = (prop: KeyframeProp, value: number) => {
    if (!visualClip) return;
    const existing = keyframes[prop] || [];
    const hit = existing.find((kf) => Math.abs(kf.time - clipLocalTime) <= 0.08);
    const nextList = hit
      ? existing.filter((kf) => kf.id !== hit.id)
      : [
          ...existing,
          {
            id: generateId('kf'),
            time: clipLocalTime,
            value: Number(value.toFixed(3)),
            easing: selectedEasing,
          },
        ].sort((a, b) => a.time - b.time);

    onUpdateProject(
      {
        ...project,
        clips: project.clips.map((c) =>
          c.id === visualClip.id
            ? { ...c, keyframes: { ...keyframes, [prop]: nextList } }
            : c,
        ),
      },
      true,
    );
  };

  const handleUpdateKeyframeEasing = (prop: KeyframeProp, kfId: string, easing: EasingMode) => {
    if (!visualClip) return;
    const list = (keyframes[prop] || []).map((k) => (k.id === kfId ? { ...k, easing } : k));
    onUpdateProject(
      {
        ...project,
        clips: project.clips.map((c) =>
          c.id === visualClip.id ? { ...c, keyframes: { ...keyframes, [prop]: list } } : c,
        ),
      },
      true,
    );
  };

  const handleDeleteKeyframe = (prop: KeyframeProp, kfId: string) => {
    if (!visualClip) return;
    const list = (keyframes[prop] || []).filter((k) => k.id !== kfId);
    onUpdateProject(
      {
        ...project,
        clips: project.clips.map((c) =>
          c.id === visualClip.id ? { ...c, keyframes: { ...keyframes, [prop]: list } } : c,
        ),
      },
      true,
    );
  };

  const handleBakeMotionTrack = () => {
    if (!visualClip) return;
    const target = transform.motionTrackTarget || { x: 0, y: 0 };
    const mid = Number((visualClip.duration * 0.5).toFixed(2));
    const end = Number(visualClip.duration.toFixed(2));
    const xTrack: KeyframePoint[] = [
      { id: generateId('kf'), time: 0, value: 0, easing: 'ease-in-out' },
      { id: generateId('kf'), time: mid, value: Number((-target.x * 0.6).toFixed(1)), easing: 'ease-in-out' },
      { id: generateId('kf'), time: end, value: Number((-target.x).toFixed(1)), easing: 'ease-out' },
    ];
    const yTrack: KeyframePoint[] = [
      { id: generateId('kf'), time: 0, value: 0, easing: 'ease-in-out' },
      { id: generateId('kf'), time: mid, value: Number((-target.y * 0.6).toFixed(1)), easing: 'ease-in-out' },
      { id: generateId('kf'), time: end, value: Number((-target.y).toFixed(1)), easing: 'ease-out' },
    ];

    onUpdateProject(
      {
        ...project,
        clips: project.clips.map((c) =>
          c.id === visualClip.id
            ? {
                ...c,
                transform: { ...transform, scale: Math.max(1.15, transform.scale) },
                keyframes: { ...keyframes, x: xTrack, y: yTrack },
              }
            : c,
        ),
      },
      true,
    );
  };

  const handleInsertFreezeClip = () => {
    if (!visualClip) return;
    const freezeClip: Clip = {
      ...visualClip,
      id: generateId('frz'),
      name: `${visualClip.name} (Freeze)`,
      startTime: Number(Math.min(project.settings.durationSec - 1, currentTime).toFixed(2)),
      duration: 1.5,
      inPoint: Number((visualClip.inPoint + clipLocalTime).toFixed(2)),
      transform: { ...transform, freezeFrame: true, speed: 1 },
    };
    onUpdateProject({ ...project, clips: [...project.clips, freezeClip] }, true);
  };

  const allKeyframes: { prop: KeyframeProp; point: KeyframePoint }[] = [];
  (Object.keys(keyframes) as KeyframeProp[]).forEach((prop) => {
    (keyframes[prop] || []).forEach((point) => allKeyframes.push({ prop, point }));
  });
  allKeyframes.sort((a, b) => a.point.time - b.point.time);

  // Build SVG path for current speed ramp preview
  const speedCurvePoints = Array.from({ length: 24 }, (_, idx) => {
    const p = idx / 23;
    const spd = Math.max(0.15, Math.min(3, (transform.speed || 1) * getPresetSpeedMultiplier(transform.speedRampPreset, p)));
    const x = 4 + p * 192;
    const y = 40 - ((spd - 0.15) / 2.85) * 34;
    return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${Math.max(4, Math.min(42, y)).toFixed(1)}`;
  }).join(' ');

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
      {/* Sub-tabs */}
      <div className="px-3 py-2 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#0E1014] flex items-center gap-1">
        {(
          [
            { id: 'motion', label: 'Motion & Crop', icon: Move },
            { id: 'time', label: 'Speed & Track', icon: Gauge },
            { id: 'keymask', label: 'Key & Mask', icon: KeyRound },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === tab.id
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3 h-3" />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Aspect Ratio Presets (Always available) */}
        <div className="space-y-1.5 pb-3 border-b border-zinc-200 dark:border-white/[0.06]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">Canvas Aspect Ratio</span>
            <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              {project.settings.width}×{project.settings.height}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {ASPECT_PRESETS.map((ap) => {
              const active = project.settings.width === ap.w && project.settings.height === ap.h;
              return (
                <button
                  key={ap.label}
                  type="button"
                  onClick={() =>
                    onUpdateProject(
                      { ...project, settings: { ...project.settings, width: ap.w, height: ap.h } },
                      true,
                    )
                  }
                  className={`py-1 text-[10px] font-mono rounded border transition-colors ${
                    active
                      ? 'bg-zinc-900 dark:bg-zinc-100 border-zinc-900 dark:border-zinc-100 text-white dark:text-zinc-950 font-semibold'
                      : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  {ap.label}
                </button>
              );
            })}
          </div>
        </div>

        {!visualClip ? (
          <div className="text-xs text-zinc-500 dark:text-zinc-400 py-8 text-center space-y-1.5">
            <Sliders className="w-5 h-5 text-zinc-400 dark:text-zinc-600 mx-auto" />
            <div>Select a video, image, or text clip on the timeline to edit transforms, keyframes, speed ramps, masks, and chroma/luma keying.</div>
          </div>
        ) : (
          <>
            {/* Clip Target Header + Reset */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-zinc-950 dark:text-white truncate">{visualClip.name}</div>
                <div className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  Local t={clipLocalTime.toFixed(2)}s · {allKeyframes.length} keyframes
                </div>
              </div>
              <button
                type="button"
                onClick={() => updateTransform(DEFAULT_CLIP_TRANSFORM, true)}
                title="Reset all transforms"
                className="inline-flex items-center gap-1 px-2 py-1 text-[10px] bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 rounded"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>

            {subTab === 'motion' && (
              <div className="space-y-4">
                {/* Keyframe Default Easing */}
                <div className="flex items-center justify-between gap-2 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.08] rounded-lg px-2.5 py-1.5">
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">Keyframe Easing</span>
                  <select
                    value={selectedEasing}
                    onChange={(e) => setSelectedEasing(e.target.value as EasingMode)}
                    className="px-2 py-0.5 text-[11px] bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                  >
                    <option value="linear">Linear</option>
                    <option value="ease-in">Ease In</option>
                    <option value="ease-out">Ease Out</option>
                    <option value="ease-in-out">Bezier Smooth</option>
                    <option value="impact">AMV Impact Snap</option>
                  </select>
                </div>

                {/* Position X / Y, Scale, Rotation, Opacity with Keyframe Diamonds */}
                <div className="space-y-2.5">
                  {(
                    [
                      { prop: 'x' as const, label: 'Position X', min: -100, max: 100, step: 1, unit: '%', val: transform.x },
                      { prop: 'y' as const, label: 'Position Y', min: -100, max: 100, step: 1, unit: '%', val: transform.y },
                      { prop: 'scale' as const, label: 'Scale', min: 0.1, max: 3.5, step: 0.05, unit: '×', val: transform.scale },
                      { prop: 'rotation' as const, label: 'Rotation', min: -180, max: 180, step: 1, unit: '°', val: transform.rotation },
                      { prop: 'opacity' as const, label: 'Opacity', min: 0, max: 100, step: 1, unit: '%', val: transform.opacity },
                    ]
                  ).map((row) => {
                    const kfHit = hasKeyframeNear(row.prop);
                    return (
                      <div key={row.prop} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleKeyframe(row.prop, row.val)}
                              title={kfHit ? 'Remove keyframe at playhead' : 'Add keyframe at playhead'}
                              className={`p-0.5 rounded transition-colors ${
                                kfHit
                                  ? 'text-amber-500 dark:text-amber-400 bg-amber-500/15'
                                  : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-950 dark:hover:text-white'
                              }`}
                            >
                              <Diamond className="w-3 h-3" />
                            </button>
                            <span className="text-zinc-700 dark:text-zinc-300">{row.label}</span>
                          </div>
                          <span className="font-mono tabular-nums text-zinc-950 dark:text-white">
                            {row.prop === 'scale' ? row.val.toFixed(2) : Math.round(row.val)}
                            {row.unit}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={row.min}
                          max={row.max}
                          step={row.step}
                          value={row.val}
                          onChange={(e) => updateTransform({ [row.prop]: Number(e.target.value) })}
                          className="w-full accent-blue-600"
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Anchor Point, Fit Mode & Flip */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-200 dark:border-white/[0.06]">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Anchor X / Y (%)</label>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={transform.anchorX}
                        onChange={(e) => updateTransform({ anchorX: Number(e.target.value) })}
                        className="w-1/2 px-1.5 py-1 text-xs font-mono tabular-nums bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                      />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={transform.anchorY}
                        onChange={(e) => updateTransform({ anchorY: Number(e.target.value) })}
                        className="w-1/2 px-1.5 py-1 text-xs font-mono tabular-nums bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Fit / Crop-to-Fill</label>
                    <select
                      value={transform.fitMode}
                      onChange={(e) =>
                        updateTransform({ fitMode: e.target.value as ClipTransform['fitMode'] }, true)
                      }
                      className="w-full px-2 py-1 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                    >
                      <option value="contain">Contain (Fit)</option>
                      <option value="cover">Crop-to-Fill</option>
                      <option value="fill">Stretch Fill</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => updateTransform({ flipH: !transform.flipH }, true)}
                    className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] rounded border ${
                      transform.flipH
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <FlipHorizontal className="w-3.5 h-3.5" />
                    Flip Horizontal
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTransform({ flipV: !transform.flipV }, true)}
                    className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] rounded border ${
                      transform.flipV
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <FlipVertical className="w-3.5 h-3.5" />
                    Flip Vertical
                  </button>
                </div>

                {/* Crop Tool & PiP/Split-Screen Layouts */}
                <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-white/[0.06]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-950 dark:text-white">
                    <Crop className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Crop &amp; Split-Screen / PiP
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {LAYOUT_PRESETS.map((lp) => (
                      <button
                        key={lp.id}
                        type="button"
                        onClick={() => updateTransform(getLayoutPresetPatch(lp.id), true)}
                        className="py-1 text-[10px] bg-zinc-50 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/10 border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 rounded transition-colors truncate px-1"
                      >
                        {lp.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {(
                      [
                        { key: 'cropTop', label: 'Top' },
                        { key: 'cropBottom', label: 'Bottom' },
                        { key: 'cropLeft', label: 'Left' },
                        { key: 'cropRight', label: 'Right' },
                      ] as const
                    ).map((cRow) => (
                      <div key={cRow.key} className="space-y-0.5">
                        <div className="flex justify-between text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                          <span>{cRow.label}</span>
                          <span>{transform[cRow.key]}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={45}
                          value={transform[cRow.key]}
                          onChange={(e) => updateTransform({ [cRow.key]: Number(e.target.value) })}
                          className="w-full accent-blue-600"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Keyframe List & Curve Editor */}
                {allKeyframes.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-zinc-200 dark:border-white/[0.06]">
                    <div className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                      Keyframes ({allKeyframes.length})
                    </div>
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {allKeyframes.map(({ prop, point }) => (
                        <div
                          key={point.id}
                          className="flex items-center justify-between gap-2 px-2 py-1 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.06] rounded text-[10px]"
                        >
                          <button
                            type="button"
                            onClick={() => onSeek(visualClip.startTime + point.time)}
                            className="font-mono tabular-nums text-blue-600 dark:text-amber-300 hover:underline truncate"
                          >
                            {prop} @ {point.time.toFixed(2)}s = {point.value}
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <select
                              value={point.easing}
                              onChange={(e) =>
                                handleUpdateKeyframeEasing(prop, point.id, e.target.value as EasingMode)
                              }
                              className="bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/10 rounded px-1 py-0.5 text-[10px] text-zinc-800 dark:text-zinc-200"
                            >
                              <option value="linear">Lin</option>
                              <option value="ease-in">In</option>
                              <option value="ease-out">Out</option>
                              <option value="ease-in-out">Bez</option>
                              <option value="impact">Snap</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleDeleteKeyframe(prop, point.id)}
                              className="text-zinc-400 hover:text-red-500"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {subTab === 'time' && (
              <div className="space-y-4">
                {/* Speed, Speed Ramp & Time Remap Curve */}
                <div className="space-y-2.5 pb-3 border-b border-zinc-200 dark:border-white/[0.06]">
                  <div className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleKeyframe('speed', transform.speed)}
                        className={`p-0.5 rounded ${
                          hasKeyframeNear('speed') ? 'text-amber-500 dark:text-amber-400 bg-amber-500/15' : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                      >
                        <Diamond className="w-3 h-3" />
                      </button>
                      <span className="font-medium text-zinc-950 dark:text-white">Playback Speed</span>
                    </div>
                    <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 font-medium">
                      {(transform.speed || 1).toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={4}
                    step={0.05}
                    value={transform.speed || 1}
                    onChange={(e) => updateTransform({ speed: Number(e.target.value) })}
                    className="w-full accent-blue-600"
                  />

                  <div className="space-y-1">
                    <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Speed Ramp / Time Remap Curve</label>
                    <select
                      value={transform.speedRampPreset || 'constant'}
                      onChange={(e) =>
                        updateTransform(
                          {
                            speedRampPreset: e.target.value as ClipTransform['speedRampPreset'],
                          },
                          true,
                        )
                      }
                      className="w-full px-2 py-1.5 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                    >
                      <option value="constant">Constant Speed</option>
                      <option value="velocity-in">Velocity Entry (Fast → Smooth)</option>
                      <option value="slow-mo-drop">Sakuga Slow-Mo Drop</option>
                      <option value="beat-surge">Beat Surge Pulse</option>
                    </select>
                  </div>

                  {/* Time Remapping Curve SVG Graph */}
                  <div className="bg-zinc-950 border border-zinc-200 dark:border-white/[0.08] rounded-lg p-2">
                    <svg viewBox="0 0 200 46" className="w-full h-12">
                      <line x1="4" y1="23" x2="196" y2="23" stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
                      <path d={speedCurvePoints} fill="none" stroke="#3B82F6" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => updateTransform({ reversed: !transform.reversed }, true)}
                      className={`py-1.5 text-[11px] font-medium rounded border transition-colors ${
                        transform.reversed
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      Reverse {transform.reversed ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateTransform({ freezeFrame: !transform.freezeFrame }, true)}
                      className={`py-1.5 text-[11px] font-medium rounded border transition-colors ${
                        transform.freezeFrame
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      Freeze {transform.freezeFrame ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleInsertFreezeClip}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200 dark:hover:bg-white/10 border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 rounded"
                  >
                    <Scissors className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                    Stamp 1.5s Freeze Frame Clip @ Playhead
                  </button>
                </div>

                {/* Stabilization, Optical Flow, Denoise, Sharpen */}
                <div className="space-y-2.5 pb-3 border-b border-zinc-200 dark:border-white/[0.06]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-950 dark:text-white">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Motion &amp; Image Enhancement
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Frame Interpolation / Optical Flow</label>
                    <select
                      value={transform.frameInterpMode || 'none'}
                      onChange={(e) =>
                        updateTransform(
                          { frameInterpMode: e.target.value as ClipTransform['frameInterpMode'] },
                          true,
                        )
                      }
                      className="w-full px-2 py-1 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                    >
                      <option value="none">Native Frame Rate</option>
                      <option value="blend">Frame Blending</option>
                      <option value="optical-flow">Optical Flow Smooth</option>
                    </select>
                  </div>

                  {(
                    [
                      { key: 'stabilize', label: 'Stabilization', val: transform.stabilize || 0 },
                      { key: 'denoise', label: 'Video Denoise', val: transform.denoise || 0 },
                      { key: 'sharpen', label: 'Sharpening', val: transform.sharpen || 0 },
                    ] as const
                  ).map((item) => (
                    <div key={item.key} className="space-y-0.5">
                      <div className="flex justify-between text-[11px] font-mono tabular-nums">
                        <span className="text-zinc-500 dark:text-zinc-400">{item.label}</span>
                        <span className="text-zinc-950 dark:text-white">{item.val}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={item.val}
                        onChange={(e) => updateTransform({ [item.key]: Number(e.target.value) })}
                        className="w-full accent-blue-600"
                      />
                    </div>
                  ))}
                </div>

                {/* Motion Tracking Target */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-950 dark:text-white">
                      <Crosshair className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                      Motion Tracker Target
                    </span>
                    <button
                      type="button"
                      onClick={handleBakeMotionTrack}
                      className="px-2 py-1 text-[10px] font-medium bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-700 dark:text-amber-200 rounded"
                    >
                      Bake Track Keyframes
                    </button>
                  </div>
                  <div
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const nx = Number((((e.clientX - rect.left) / rect.width - 0.5) * 60).toFixed(1));
                      const ny = Number((((e.clientY - rect.top) / rect.height - 0.5) * 60).toFixed(1));
                      updateTransform({ motionTrackTarget: { x: nx, y: ny } }, true);
                    }}
                    className="h-20 bg-zinc-950 border border-zinc-200 dark:border-white/10 rounded-lg relative cursor-crosshair overflow-hidden"
                    title="Click to place motion tracking anchor point"
                  >
                    <div className="absolute inset-x-0 top-1/2 h-px bg-white/15" />
                    <div className="absolute inset-y-0 left-1/2 w-px bg-white/15" />
                    <div
                      style={{
                        left: `${50 + ((transform.motionTrackTarget?.x || 0) / 60) * 100}%`,
                        top: `${50 + ((transform.motionTrackTarget?.y || 0) / 60) * 100}%`,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 border-2 border-amber-400 rounded-full pointer-events-none"
                    />
                    <div className="absolute bottom-1 right-2 text-[10px] font-mono tabular-nums text-zinc-400">
                      Target: {transform.motionTrackTarget?.x ?? 0}, {transform.motionTrackTarget?.y ?? 0}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {subTab === 'keymask' && (
              <div className="space-y-4">
                {/* Blend Mode & Adjustment Layer */}
                <div className="space-y-2.5 pb-3 border-b border-zinc-200 dark:border-white/[0.06]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-950 dark:text-white">
                    <Blend className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Compositing &amp; Blend Modes
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={transform.blendMode || 'normal'}
                      onChange={(e) =>
                        updateTransform({ blendMode: e.target.value as BlendModeType }, true)
                      }
                      className="px-2 py-1.5 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                    >
                      <option value="normal">Normal</option>
                      <option value="screen">Screen</option>
                      <option value="multiply">Multiply</option>
                      <option value="overlay">Overlay</option>
                      <option value="lighten">Lighten</option>
                      <option value="darken">Darken</option>
                      <option value="color-dodge">Color Dodge</option>
                      <option value="difference">Difference</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        updateTransform({ isAdjustmentLayer: !transform.isAdjustmentLayer }, true)
                      }
                      className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] rounded border transition-colors ${
                        transform.isAdjustmentLayer
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <Layers className="w-3 h-3" />
                      Adjustment Layer
                    </button>
                  </div>
                </div>

                {/* Masking & Rotoscoping */}
                <div className="space-y-2.5 pb-3 border-b border-zinc-200 dark:border-white/[0.06]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-950 dark:text-white">Masking &amp; Rotoscoping</span>
                    <button
                      type="button"
                      onClick={() => updateTransform({ maskInvert: !transform.maskInvert }, true)}
                      className={`px-2 py-0.5 text-[10px] rounded border ${
                        transform.maskInvert
                          ? 'bg-blue-600/15 border-blue-600/40 text-blue-700 dark:text-blue-300'
                          : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      Invert Mask
                    </button>
                  </div>
                  <select
                    value={transform.maskShape || 'none'}
                    onChange={(e) =>
                      updateTransform({ maskShape: e.target.value as MaskShapeType }, true)
                    }
                    className="w-full px-2 py-1.5 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                  >
                    <option value="none">No Mask</option>
                    <option value="rect">Rectangle Frame Mask</option>
                    <option value="ellipse">Circle / Spotlight Mask</option>
                    <option value="letterbox">Anamorphic Letterbox</option>
                    <option value="diagonal">Diagonal Manga Slash</option>
                    <option value="wipe">Linear Wipe Mask</option>
                  </select>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            toggleKeyframe('maskProgress', transform.maskProgress ?? 100)
                          }
                          title="Keyframe mask progress for frame-by-frame rotoscoping"
                          className={`p-0.5 rounded ${
                            hasKeyframeNear('maskProgress')
                              ? 'text-amber-500 dark:text-amber-400 bg-amber-500/15'
                              : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-950 dark:hover:text-white'
                          }`}
                        >
                          <Diamond className="w-3 h-3" />
                        </button>
                        <span className="text-zinc-700 dark:text-zinc-300">Roto / Mask Reveal</span>
                      </div>
                      <span className="font-mono tabular-nums text-zinc-950 dark:text-white">
                        {transform.maskProgress ?? 100}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={transform.maskProgress ?? 100}
                      onChange={(e) => updateTransform({ maskProgress: Number(e.target.value) })}
                      className="w-full accent-blue-600"
                    />
                  </div>
                </div>

                {/* Chroma Key & Luma Key */}
                <div className="space-y-3">
                  <div className="space-y-2 p-2.5 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.08] rounded-lg">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-950 dark:text-white">Chroma Key</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateTransform({ chromaKeyEnabled: !transform.chromaKeyEnabled }, true)
                        }
                        className={`px-2 py-0.5 text-[10px] rounded border ${
                          transform.chromaKeyEnabled
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                            : 'bg-white dark:bg-[#121317] border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {transform.chromaKeyEnabled ? 'Enabled' : 'Off'}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={transform.chromaKeyColor || '#00FF00'}
                        onChange={(e) => updateTransform({ chromaKeyColor: e.target.value })}
                        className="w-8 h-6 rounded bg-transparent border border-zinc-300 dark:border-white/15 cursor-pointer"
                      />
                      <div className="flex-1 space-y-0.5">
                        <div className="flex justify-between text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                          <span>Tolerance</span>
                          <span>{transform.chromaKeyTolerance ?? 42}</span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={120}
                          value={transform.chromaKeyTolerance ?? 42}
                          onChange={(e) =>
                            updateTransform({ chromaKeyTolerance: Number(e.target.value) })
                          }
                          className="w-full accent-emerald-500"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 p-2.5 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.08] rounded-lg">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-950 dark:text-white">
                        <Activity className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        Luma Key
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateTransform({ lumaKeyEnabled: !transform.lumaKeyEnabled }, true)
                        }
                        className={`px-2 py-0.5 text-[10px] rounded border ${
                          transform.lumaKeyEnabled
                            ? 'bg-blue-600/15 border-blue-600/40 text-blue-700 dark:text-blue-300'
                            : 'bg-white dark:bg-[#121317] border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {transform.lumaKeyEnabled ? 'Enabled' : 'Off'}
                      </button>
                    </div>
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                        <span>Brightness Cutoff</span>
                        <span>{transform.lumaKeyThreshold ?? 24}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={220}
                        value={transform.lumaKeyThreshold ?? 24}
                        onChange={(e) =>
                          updateTransform({ lumaKeyThreshold: Number(e.target.value) })
                        }
                        className="w-full accent-blue-600"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

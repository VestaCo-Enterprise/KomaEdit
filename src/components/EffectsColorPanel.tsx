import { useMemo, useState } from 'react';
import {
  Layers,
  Palette,
  RotateCcw,
  Search,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  COLOR_LUT_DEFINITIONS,
  DEFAULT_CLIP_COLOR_GRADE,
  DEFAULT_CLIP_EFFECTS,
  EFFECT_PRESETS,
} from '../lib/fxColorEngine';
import { generateId } from '../lib/templates';
import { DEFAULT_CLIP_TRANSFORM } from '../lib/transformEngine';
import type {
  AmvProject,
  BlurMode,
  Clip,
  ClipColorGrade,
  ClipEffects,
  ColorLutPreset,
  ParticlePreset,
} from '../types/amv';

interface EffectsColorPanelProps {
  project: AmvProject;
  currentTime: number;
  selectedClips: Clip[];
  onSelectClips: (ids: Set<string>) => void;
  onUpdateProject: (updated: AmvProject, recordUndo?: boolean) => void;
}

interface EffectSliderDef {
  key: keyof Pick<
    ClipEffects,
    | 'glow'
    | 'blurAmount'
    | 'chromaticAberration'
    | 'glitch'
    | 'vhsRetro'
    | 'filmGrain'
    | 'vignette'
    | 'cameraShake'
    | 'zoomPulse'
    | 'speedLines'
    | 'mangaHalftone'
    | 'lensFlare'
  >;
  label: string;
  category: 'Glow & Light' | 'Glitch & Retro' | 'Anime / Manga' | 'Camera & Blur';
  max: number;
}

const EFFECT_SLIDERS: EffectSliderDef[] = [
  { key: 'glow', label: 'Glow / Soft Bloom', category: 'Glow & Light', max: 100 },
  { key: 'lensFlare', label: 'Anamorphic Lens Flare', category: 'Glow & Light', max: 100 },
  { key: 'chromaticAberration', label: 'Chromatic RGB Split', category: 'Glitch & Retro', max: 100 },
  { key: 'glitch', label: 'Digital Glitch Slices', category: 'Glitch & Retro', max: 100 },
  { key: 'vhsRetro', label: 'VHS Scanlines & Retro', category: 'Glitch & Retro', max: 100 },
  { key: 'filmGrain', label: 'Film Grain', category: 'Glitch & Retro', max: 100 },
  { key: 'speedLines', label: 'Anime Speed Lines', category: 'Anime / Manga', max: 100 },
  { key: 'mangaHalftone', label: 'Manga Screentone Dots', category: 'Anime / Manga', max: 100 },
  { key: 'blurAmount', label: 'Blur Strength', category: 'Camera & Blur', max: 40 },
  { key: 'cameraShake', label: 'Impact Camera Shake', category: 'Camera & Blur', max: 100 },
  { key: 'zoomPulse', label: 'Zoom Beat Pulse', category: 'Camera & Blur', max: 100 },
  { key: 'vignette', label: 'Cinematic Vignette', category: 'Camera & Blur', max: 100 },
];

export function EffectsColorPanel({
  project,
  currentTime,
  selectedClips,
  onSelectClips,
  onUpdateProject,
}: EffectsColorPanelProps) {
  const [subTab, setSubTab] = useState<'fx' | 'color'>('fx');
  const [fxQuery, setFxQuery] = useState('');
  const [fxCategory, setFxCategory] = useState<string>('All');

  const visualClip =
    selectedClips.find((c) => {
      const tr = project.tracks.find((t) => t.id === c.trackId);
      return tr?.type !== 'audio';
    }) ||
    selectedClips[0] ||
    null;

  const fx: ClipEffects = visualClip?.effects || DEFAULT_CLIP_EFFECTS;
  const grade: ClipColorGrade = visualClip?.colorGrade || DEFAULT_CLIP_COLOR_GRADE;

  const updateEffects = (patch: Partial<ClipEffects>, recordUndo = false) => {
    if (!visualClip) return;
    const prev = visualClip.effects || DEFAULT_CLIP_EFFECTS;
    const targetIds = new Set(selectedClips.map((c) => c.id));
    if (targetIds.size === 0) targetIds.add(visualClip.id);

    onUpdateProject(
      {
        ...project,
        clips: project.clips.map((c) =>
          targetIds.has(c.id) ? { ...c, effects: { ...prev, ...patch } } : c,
        ),
      },
      recordUndo,
    );
  };

  const updateColorGrade = (patch: Partial<ClipColorGrade>, recordUndo = false) => {
    if (!visualClip) return;
    const prev = visualClip.colorGrade || DEFAULT_CLIP_COLOR_GRADE;
    const targetIds = new Set(selectedClips.map((c) => c.id));
    if (targetIds.size === 0) targetIds.add(visualClip.id);

    onUpdateProject(
      {
        ...project,
        clips: project.clips.map((c) =>
          targetIds.has(c.id) ? { ...c, colorGrade: { ...prev, ...patch } } : c,
        ),
      },
      recordUndo,
    );
  };

  const handleSpawnAdjustmentFx = (presetName = 'Adjustment FX', fxPatch?: Partial<ClipEffects>) => {
    const topVideoTrack =
      project.tracks.find((t) => t.type === 'video' && !t.locked) ||
      project.tracks.find((t) => t.type !== 'audio' && !t.locked);
    if (!topVideoTrack) return;

    const startTime = Number(Math.max(0, Math.min(project.settings.durationSec - 1, currentTime)).toFixed(2));
    const adjClip: Clip = {
      id: generateId('adj'),
      trackId: topVideoTrack.id,
      mediaId: project.mediaManifest[0]?.id || 'adjustment',
      name: presetName,
      startTime,
      duration: Math.min(3, Math.max(1, project.settings.durationSec - startTime)),
      inPoint: 0,
      color: '#4F46E5',
      transform: { ...DEFAULT_CLIP_TRANSFORM, isAdjustmentLayer: true, blendMode: 'normal' },
      effects: { ...DEFAULT_CLIP_EFFECTS, ...fxPatch },
    };

    onUpdateProject({ ...project, clips: [...project.clips, adjClip] }, true);
    onSelectClips(new Set([adjClip.id]));
  };

  const q = fxQuery.trim().toLowerCase();
  const filteredPresets = EFFECT_PRESETS.filter((p) => {
    if (fxCategory !== 'All' && p.category !== fxCategory) return false;
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
  });
  const filteredSliders = EFFECT_SLIDERS.filter((s) => {
    if (fxCategory !== 'All' && s.category !== fxCategory) return false;
    if (!q) return true;
    return s.label.toLowerCase().includes(q) || s.category.toLowerCase().includes(q);
  });

  // Compute responsive RGB/Luma scope curves reflecting active Color Grade
  const scopePaths = useMemo(() => {
    const bins = 24;
    const expShift = (grade.exposure + grade.brightness) * 0.12;
    const contrastScale = 1 + grade.contrast / 120;
    const tempR = grade.temperature * 0.12;
    const tempB = -grade.temperature * 0.12;
    const tintG = -grade.tint * 0.1;

    const buildChannel = (shift: number) =>
      Array.from({ length: bins }, (_, i) => {
        const xNorm = i / (bins - 1);
        const shifted = (xNorm - 0.5) * contrastScale + 0.5 + (expShift + shift) / 100;
        const val = Math.exp(-Math.pow((shifted - 0.48) * 3.1, 2)) * 32 + Math.sin(xNorm * 8) * 3;
        const px = 4 + xNorm * 192;
        const py = Math.max(4, Math.min(44, 44 - val));
        return `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
      }).join(' ');

    return {
      r: buildChannel(tempR),
      g: buildChannel(tintG),
      b: buildChannel(tempB),
    };
  }, [grade]);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
      {/* Sub-tabs */}
      <div className="px-3 py-2 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#0E1014] flex items-center gap-1">
        <button
          type="button"
          onClick={() => setSubTab('fx')}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
            subTab === 'fx'
              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
              : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
          }`}
        >
          <Sparkles className="w-3 h-3" />
          Effects Library
        </button>
        <button
          type="button"
          onClick={() => setSubTab('color')}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
            subTab === 'color'
              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
              : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
          }`}
        >
          <Palette className="w-3 h-3" />
          Color &amp; LUTs
        </button>

        <button
          type="button"
          onClick={() => handleSpawnAdjustmentFx('Adjustment FX')}
          title="Add a stackable Adjustment Layer clip on the timeline"
          className="ml-auto inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium bg-white dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/10 border border-zinc-200 dark:border-white/10 text-indigo-600 dark:text-indigo-300 rounded-md whitespace-nowrap"
        >
          <Layers className="w-3 h-3" />
          + Adj Layer
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {subTab === 'fx' && (
          <>
            {/* Searchable Effects Browser Filter */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={fxQuery}
                  onChange={(e) => setFxQuery(e.target.value)}
                  placeholder="Search glow, glitch, VHS, speed lines..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-lg text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {(['All', 'Glow & Light', 'Glitch & Retro', 'Anime / Manga', 'Camera & Blur'] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFxCategory(cat)}
                      className={`px-2 py-0.5 text-[10px] rounded border transition-colors ${
                        fxCategory === cat
                          ? 'bg-zinc-900 dark:bg-white/15 border-zinc-900 dark:border-white/25 text-white'
                          : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  ),
                )}
              </div>
            </div>

            {/* One-Click FX Presets */}
            <div className="space-y-1.5 pb-3 border-b border-zinc-200 dark:border-white/[0.06]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">AMV FX Combos</span>
                {visualClip && (
                  <button
                    type="button"
                    onClick={() => updateEffects(DEFAULT_CLIP_EFFECTS, true)}
                    className="inline-flex items-center gap-1 text-[10px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Clear FX
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {filteredPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      if (visualClip) {
                        updateEffects({ ...DEFAULT_CLIP_EFFECTS, ...preset.patch }, true);
                      } else {
                        handleSpawnAdjustmentFx(preset.name, preset.patch);
                      }
                    }}
                    className="p-2 text-left bg-zinc-50 dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/[0.06] border border-zinc-200 dark:border-white/[0.08] hover:border-blue-600/40 rounded-lg transition-colors"
                  >
                    <div className="text-[11px] font-medium text-zinc-950 dark:text-white truncate flex items-center gap-1">
                      <Wand2 className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                      {preset.name}
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {preset.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {!visualClip ? (
              <div className="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
                Select a video clip on the timeline (or click any FX Combo above to stamp an Adjustment Layer).
              </div>
            ) : (
              <div className="space-y-3">
                {/* Master Mix, Blur Mode & Particles */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-zinc-700 dark:text-zinc-300">Master Effect Intensity</span>
                    <span className="text-blue-600 dark:text-blue-400 font-medium">{fx.effectMix ?? 100}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={fx.effectMix ?? 100}
                    onChange={(e) => updateEffects({ effectMix: Number(e.target.value) })}
                    className="w-full accent-blue-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Blur Type</label>
                    <select
                      value={fx.blurMode}
                      onChange={(e) =>
                        updateEffects({ blurMode: e.target.value as BlurMode }, true)
                      }
                      className="w-full px-2 py-1 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                    >
                      <option value="none">None</option>
                      <option value="gaussian">Gaussian Blur</option>
                      <option value="radial">Radial Zoom Blur</option>
                      <option value="motion">Motion Blur</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Particle System</label>
                    <select
                      value={fx.particles}
                      onChange={(e) =>
                        updateEffects({ particles: e.target.value as ParticlePreset }, true)
                      }
                      className="w-full px-2 py-1 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white"
                    >
                      <option value="none">No Particles</option>
                      <option value="sakura">Sakura Petals</option>
                      <option value="embers">Fire Embers</option>
                      <option value="snow">Winter Snow</option>
                      <option value="sparkle">Anime Sparkles</option>
                    </select>
                  </div>
                </div>

                {/* Search-filtered Effect Sliders */}
                <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-white/[0.06]">
                  {filteredSliders.map((item) => (
                    <div key={item.key} className="space-y-0.5">
                      <div className="flex justify-between text-[11px] font-mono tabular-nums">
                        <span className="text-zinc-700 dark:text-zinc-300">{item.label}</span>
                        <span className="text-zinc-950 dark:text-white">{fx[item.key]}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={item.max}
                        value={fx[item.key]}
                        onChange={(e) => updateEffects({ [item.key]: Number(e.target.value) })}
                        className="w-full accent-blue-600"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {subTab === 'color' && (
          <>
            {/* Live RGB / Luma Histogram Scope */}
            <div className="p-2.5 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.08] rounded-lg space-y-1.5">
              <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                <span>RGB Parade / Color Scope</span>
                {visualClip && (
                  <button
                    type="button"
                    onClick={() => updateColorGrade(DEFAULT_CLIP_COLOR_GRADE, true)}
                    className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Grade
                  </button>
                )}
              </div>
              <svg viewBox="0 0 200 48" className="w-full h-12 bg-zinc-950 rounded">
                <path d={scopePaths.r} fill="none" stroke="rgba(244,63,94,0.85)" strokeWidth="1.5" />
                <path d={scopePaths.g} fill="none" stroke="rgba(52,211,153,0.85)" strokeWidth="1.5" />
                <path d={scopePaths.b} fill="none" stroke="rgba(56,189,248,0.9)" strokeWidth="1.5" />
              </svg>
            </div>

            {!visualClip ? (
              <div className="text-xs text-zinc-500 dark:text-zinc-400 py-6 text-center">
                Select a visual clip on the timeline to grade Exposure, LUTs, Split Toning, and White Balance.
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* Anime Color LUTs */}
                <div className="space-y-1.5 pb-3 border-b border-zinc-200 dark:border-white/[0.06]">
                  <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">Anime Color LUTs</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(COLOR_LUT_DEFINITIONS) as ColorLutPreset[]).map((lutId) => {
                      const def = COLOR_LUT_DEFINITIONS[lutId];
                      const active = grade.lutPreset === lutId;
                      return (
                        <button
                          key={lutId}
                          type="button"
                          onClick={() => updateColorGrade({ lutPreset: lutId }, true)}
                          className={`px-2 py-1.5 text-[11px] text-left rounded border transition-colors truncate ${
                            active
                              ? 'bg-zinc-900 dark:bg-zinc-100 border-zinc-900 dark:border-zinc-100 text-white dark:text-zinc-950 font-medium'
                              : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                          }`}
                        >
                          {def.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Tone & Color Sliders */}
                <div className="space-y-2">
                  {(
                    [
                      { key: 'exposure', label: 'Exposure', min: -50, max: 50 },
                      { key: 'contrast', label: 'Contrast', min: -50, max: 50 },
                      { key: 'brightness', label: 'Brightness', min: -50, max: 50 },
                      { key: 'highlights', label: 'Highlights', min: -50, max: 50 },
                      { key: 'shadows', label: 'Shadows', min: -50, max: 50 },
                      { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
                      { key: 'vibrance', label: 'Vibrance', min: -50, max: 50 },
                      { key: 'temperature', label: 'Temperature (Cool/Warm)', min: -50, max: 50 },
                      { key: 'tint', label: 'Tint (Green/Magenta)', min: -50, max: 50 },
                      { key: 'hueShift', label: 'Hue Rotation', min: -180, max: 180 },
                    ] as const
                  ).map((row) => (
                    <div key={row.key} className="space-y-0.5">
                      <div className="flex justify-between text-[11px] font-mono tabular-nums">
                        <span className="text-zinc-700 dark:text-zinc-300">{row.label}</span>
                        <span className="text-zinc-950 dark:text-white">
                          {grade[row.key] > 0 ? `+${grade[row.key]}` : grade[row.key]}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={row.min}
                        max={row.max}
                        value={grade[row.key]}
                        onChange={(e) => updateColorGrade({ [row.key]: Number(e.target.value) })}
                        className="w-full accent-blue-600"
                      />
                    </div>
                  ))}
                </div>

                {/* Split Toning */}
                <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-white/[0.06]">
                  <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">Split Toning</span>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 text-[11px] text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded px-2 py-1">
                      <input
                        type="color"
                        value={grade.shadowTintColor}
                        onChange={(e) => updateColorGrade({ shadowTintColor: e.target.value })}
                        className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                      />
                      Shadows
                    </label>
                    <label className="flex items-center gap-2 text-[11px] text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded px-2 py-1">
                      <input
                        type="color"
                        value={grade.highlightTintColor}
                        onChange={(e) => updateColorGrade({ highlightTintColor: e.target.value })}
                        className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                      />
                      Highlights
                    </label>
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-zinc-500 dark:text-zinc-400">Split Tone Mix</span>
                      <span className="text-zinc-950 dark:text-white">{grade.splitToneMix}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={grade.splitToneMix}
                      onChange={(e) => updateColorGrade({ splitToneMix: Number(e.target.value) })}
                      className="w-full accent-blue-600"
                    />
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

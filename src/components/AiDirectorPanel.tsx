import { useState } from 'react';
import {
  Camera,
  Check,
  Loader2,
  Lock,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { captureFrameSnapshot } from '../lib/exportEngine';
import {
  DEFAULT_CLIP_COLOR_GRADE,
  DEFAULT_CLIP_EFFECTS,
  DEFAULT_CLIP_TEXT_OVERLAY,
} from '../lib/fxColorEngine';
import { generateId } from '../lib/templates';
import { DEFAULT_CLIP_TRANSFORM } from '../lib/transformEngine';
import type {
  AmvProject,
  Clip,
  ColorLutPreset,
  Marker,
  Track,
} from '../types/amv';

interface AiDirectorPanelProps {
  project: AmvProject;
  currentTime: number;
  selectedClips: Clip[];
  isPro: boolean;
  onOpenProModal: () => void;
  onSeek: (time: number) => void;
  onSelectClips: (ids: Set<string>) => void;
  onUpdateProject: (updated: AmvProject, recordUndo?: boolean) => void;
}

interface CutPlanResponse {
  summary?: string;
  recommendedLut?: string;
  titleSuggestion?: string;
  suggestedCuts?: {
    timeSec: number;
    label: string;
    beatTransition?: string;
    fxNote?: string;
  }[];
}

interface FrameAnalysisResponse {
  moodSummary?: string;
  recommendedLut?: string;
  glow?: number;
  speedLines?: number;
  glitch?: number;
  vignette?: number;
  suggestedTitle?: string;
  suggestedSfx?: string;
}

const VALID_LUTS: Set<ColorLutPreset> = new Set([
  'none',
  'makoto-sky',
  'cyberpunk-neon',
  'retro-ova',
  'crimson-noir',
  'sakura-pastel',
  'golden-hour',
]);

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to encode frame image.'));
    reader.readAsDataURL(blob);
  });
}

async function readApiJson<T>(res: Response, fallbackError: string): Promise<T> {
  const raw = await res.text();
  let parsed: (T & { error?: string }) | null = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw) as T & { error?: string };
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    if (parsed?.error) {
      throw new Error(parsed.error);
    }
    const trimmed = raw.trim();
    if (
      res.status === 404 ||
      trimmed.startsWith('The page could not be found') ||
      trimmed.startsWith('<!doctype') ||
      trimmed.startsWith('<html')
    ) {
      throw new Error(
        'AI backend endpoint (/api/ai) is not available on this host. Run the full-stack server (npm start) with GEMINI_API_KEY configured.',
      );
    }
    throw new Error(trimmed ? trimmed.slice(0, 180) : `${fallbackError} (HTTP ${res.status})`);
  }

  if (!parsed) {
    throw new Error(
      'AI backend returned an unexpected non-JSON response. Make sure the full-stack server is running.',
    );
  }
  return parsed;
}

export function AiDirectorPanel({
  project,
  currentTime,
  selectedClips,
  isPro,
  onOpenProModal,
  onSeek,
  onSelectClips,
  onUpdateProject,
}: AiDirectorPanelProps) {
  const [stylePrompt, setStylePrompt] = useState(
    'High-energy velocity sakuga sync with clean impact cuts on drops',
  );
  const [cutLoading, setCutLoading] = useState(false);
  const [frameLoading, setFrameLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [cutPlan, setCutPlan] = useState<CutPlanResponse | null>(null);
  const [framePlan, setFramePlan] = useState<FrameAnalysisResponse | null>(null);
  const [appliedNote, setAppliedNote] = useState<string | null>(null);

  const visualClip =
    selectedClips.find((c) => {
      const tr = project.tracks.find((t) => t.id === c.trackId);
      return tr?.type !== 'audio';
    }) ||
    selectedClips[0] ||
    null;

  const handleGenerateCutPlan = async () => {
    if (!isPro) {
      onOpenProModal();
      return;
    }
    setAiError(null);
    setAppliedNote(null);
    setCutLoading(true);
    try {
      const res = await fetch('/api/ai/cut-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectName: project.name,
          bpm: project.bpm || 128,
          durationSec: project.settings.durationSec,
          stylePrompt,
          mediaNames: project.mediaManifest.filter((m) => !m.trashed).map((m) => m.name),
        }),
      });
      const data = await readApiJson<CutPlanResponse>(res, 'AI Cut Plan generation failed.');
      setCutPlan(data);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to generate AI cut plan.');
    } finally {
      setCutLoading(false);
    }
  };

  const handleAnalyzeFrame = async () => {
    if (!isPro) {
      onOpenProModal();
      return;
    }
    setAiError(null);
    setAppliedNote(null);
    setFrameLoading(true);
    try {
      const jpegBlob = await captureFrameSnapshot(project, currentTime, 'jpeg');
      const base64 = await blobToBase64(jpegBlob);
      const res = await fetch('/api/ai/analyze-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: 'image/jpeg',
          prompt: `Analyze this AMV frame for ${stylePrompt}.`,
        }),
      });
      const data = await readApiJson<FrameAnalysisResponse>(res, 'AI frame analysis failed.');
      setFramePlan(data);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to analyze frame.');
    } finally {
      setFrameLoading(false);
    }
  };

  const handleApplyCutMarkers = () => {
    if (!cutPlan?.suggestedCuts?.length) return;
    const newMarkers: Marker[] = cutPlan.suggestedCuts
      .filter((c) => Number.isFinite(c.timeSec))
      .map((c) => ({
        id: generateId('ai'),
        time: Math.max(0, Math.min(project.settings.durationSec, Number(c.timeSec.toFixed(2)))),
        label: String(c.label || 'AI Cut').slice(0, 48),
        kind: 'cut',
        commentText: [c.beatTransition, c.fxNote].filter(Boolean).join(' · '),
      }));

    onUpdateProject(
      {
        ...project,
        markers: [...project.markers, ...newMarkers],
      },
      true,
    );
    setAppliedNote(`Added ${newMarkers.length} AI cut markers to the timeline.`);
  };

  const spawnTitleOrSfx = (text: string, isSfx: boolean) => {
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

    const clip: Clip = {
      id: generateId('aitxt'),
      trackId: targetTrack.id,
      mediaId: 'overlay_graphic',
      name: text.slice(0, 28),
      startTime: Number(Math.max(0, Math.min(project.settings.durationSec - 1, currentTime)).toFixed(2)),
      duration: 2.5,
      inPoint: 0,
      color: '#D97706',
      textOverlay: {
        ...DEFAULT_CLIP_TEXT_OVERLAY,
        kind: isSfx ? 'sfx-sticker' : 'text',
        text,
        fontFamily: isSfx ? 'Impact' : 'Plus Jakarta Sans',
        fontSize: isSfx ? 72 : 56,
        italic: isSfx,
        animation: 'kinetic-pop',
      },
    };

    onUpdateProject(
      { ...project, tracks: nextTracks, clips: [...project.clips, clip] },
      true,
    );
    onSelectClips(new Set([clip.id]));
    setAppliedNote(`Stamped "${text}" overlay at ${currentTime.toFixed(2)}s.`);
  };

  const handleApplyFrameGrade = () => {
    if (!framePlan) return;
    const rawLut = framePlan.recommendedLut as ColorLutPreset;
    const lutPreset: ColorLutPreset = VALID_LUTS.has(rawLut) ? rawLut : 'makoto-sky';
    const fxPatch = {
      glow: Math.max(0, Math.min(100, Math.round(framePlan.glow || 0))),
      speedLines: Math.max(0, Math.min(100, Math.round(framePlan.speedLines || 0))),
      glitch: Math.max(0, Math.min(100, Math.round(framePlan.glitch || 0))),
      vignette: Math.max(0, Math.min(100, Math.round(framePlan.vignette || 0))),
    };

    if (visualClip) {
      onUpdateProject(
        {
          ...project,
          clips: project.clips.map((c) =>
            c.id === visualClip.id
              ? {
                  ...c,
                  colorGrade: { ...(c.colorGrade || DEFAULT_CLIP_COLOR_GRADE), lutPreset },
                  effects: { ...(c.effects || DEFAULT_CLIP_EFFECTS), ...fxPatch },
                }
              : c,
          ),
        },
        true,
      );
      setAppliedNote(`Applied ${lutPreset} LUT & FX to ${visualClip.name}.`);
    } else {
      const topVideo = project.tracks.find((t) => t.type === 'video' && !t.locked);
      if (!topVideo) return;
      const adj: Clip = {
        id: generateId('aiadj'),
        trackId: topVideo.id,
        mediaId: project.mediaManifest[0]?.id || 'adjustment',
        name: `AI ${lutPreset}`,
        startTime: Number(Math.max(0, Math.min(project.settings.durationSec - 1, currentTime)).toFixed(2)),
        duration: 3,
        inPoint: 0,
        color: '#2563EB',
        transform: { ...DEFAULT_CLIP_TRANSFORM, isAdjustmentLayer: true },
        colorGrade: { ...DEFAULT_CLIP_COLOR_GRADE, lutPreset },
        effects: { ...DEFAULT_CLIP_EFFECTS, ...fxPatch },
      };
      onUpdateProject({ ...project, clips: [...project.clips, adj] }, true);
      onSelectClips(new Set([adj.id]));
      setAppliedNote(`Created AI Adjustment Layer (${lutPreset}).`);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#0E1014] flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-950 dark:text-white">
          <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          AI Director
        </span>
        <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
          {isPro ? `${project.bpm || 128} BPM` : 'Pro Feature'}
        </span>
      </div>

      {!isPro ? (
        <div className="flex-1 overflow-y-auto p-5 flex flex-col justify-center items-center text-center space-y-4">
          <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.08] flex items-center justify-center">
            <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="space-y-1.5 max-w-xs">
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
              KomaEdit Pro Required
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Upgrade to unlock AI Beat Cut Planning and AI Scene Frame Color Analysis directly inside your timeline.
            </p>
          </div>
          <div className="w-full max-w-xs text-left space-y-2 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-white/[0.06] text-[11px] text-zinc-600 dark:text-zinc-300">
            <div>· Automated BPM cut markers &amp; transition cues</div>
            <div>· Playhead frame color LUT &amp; FX matching</div>
            <div>· Instant kinetic title &amp; SFX stamping</div>
          </div>
          <button
            type="button"
            onClick={onOpenProModal}
            className="px-4 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-md transition-colors"
          >
            Upgrade to KomaEdit Pro
          </button>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          {aiError && (
            <div className="px-3 py-2 text-[11px] bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 rounded-md">
              {aiError}
            </div>
          )}
          {appliedNote && (
            <div className="px-3 py-2 text-[11px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 rounded-md flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{appliedNote}</span>
            </div>
          )}

          {/* Style Direction Prompt */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
              Edit Vibe &amp; Direction
            </label>
            <textarea
              rows={2}
              value={stylePrompt}
              onChange={(e) => setStylePrompt(e.target.value)}
              placeholder="Describe pacing, transitions, mood..."
              className="w-full px-2.5 py-1.5 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-600"
            />
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={cutLoading}
                onClick={handleGenerateCutPlan}
                className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-[11px] font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white disabled:opacity-50 text-white dark:text-zinc-950 rounded-md transition-colors"
              >
                {cutLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                Plan Beat Cuts
              </button>
              <button
                type="button"
                disabled={frameLoading}
                onClick={handleAnalyzeFrame}
                className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-50 text-zinc-900 dark:text-white rounded-md border border-zinc-200 dark:border-white/10 transition-colors"
              >
                {frameLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                Analyze Frame
              </button>
            </div>
          </div>

          {/* AI Cut Plan Output */}
          {cutPlan && (
            <div className="p-3 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.08] rounded-md space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-950 dark:text-white">
                  Beat Cut Blueprint
                </span>
                <button
                  type="button"
                  onClick={handleApplyCutMarkers}
                  className="px-2 py-1 text-[10px] font-medium bg-blue-600 hover:bg-blue-500 text-white rounded"
                >
                  Apply Markers
                </button>
              </div>
              {cutPlan.summary && (
                <p className="text-[11px] text-zinc-600 dark:text-zinc-300">{cutPlan.summary}</p>
              )}
              {cutPlan.titleSuggestion && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-200 dark:border-white/[0.06]">
                  <span className="text-[11px] text-amber-700 dark:text-amber-300 truncate">
                    Title: &ldquo;{cutPlan.titleSuggestion}&rdquo;
                  </span>
                  <button
                    type="button"
                    onClick={() => spawnTitleOrSfx(cutPlan.titleSuggestion!, false)}
                    className="px-2 py-0.5 text-[10px] bg-zinc-200 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/15 text-zinc-900 dark:text-white rounded shrink-0"
                  >
                    + Insert Title
                  </button>
                </div>
              )}
              {cutPlan.suggestedCuts && cutPlan.suggestedCuts.length > 0 && (
                <div className="space-y-1 max-h-40 overflow-y-auto pt-1">
                  {cutPlan.suggestedCuts.map((c, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onSeek(c.timeSec)}
                      className="w-full text-left px-2 py-1 bg-white dark:bg-[#121317] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/[0.06] rounded flex items-center justify-between gap-2 text-[10px]"
                    >
                      <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                        {Number(c.timeSec).toFixed(2)}s
                      </span>
                      <span className="text-zinc-800 dark:text-zinc-200 truncate flex-1">{c.label}</span>
                      {c.beatTransition && (
                        <span className="text-zinc-500 dark:text-zinc-400 font-mono shrink-0">
                          {c.beatTransition}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* AI Frame Scene Analysis Output */}
          {framePlan && (
            <div className="p-3 bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.08] rounded-md space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-950 dark:text-white">
                  Scene Color &amp; FX Match
                </span>
                <button
                  type="button"
                  onClick={handleApplyFrameGrade}
                  className="px-2 py-1 text-[10px] font-medium bg-blue-600 hover:bg-blue-500 text-white rounded"
                >
                  Apply Grade &amp; FX
                </button>
              </div>
              {framePlan.moodSummary && (
                <p className="text-[11px] text-zinc-600 dark:text-zinc-300">{framePlan.moodSummary}</p>
              )}
              <div className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                LUT: {framePlan.recommendedLut} · Glow {framePlan.glow ?? 0} · SpeedLines{' '}
                {framePlan.speedLines ?? 0} · Glitch {framePlan.glitch ?? 0}
              </div>
              {framePlan.suggestedSfx && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-200 dark:border-white/[0.06]">
                  <span className="text-[11px] text-blue-700 dark:text-blue-300 font-semibold">
                    SFX: {framePlan.suggestedSfx}
                  </span>
                  <button
                    type="button"
                    onClick={() => spawnTitleOrSfx(framePlan.suggestedSfx!, true)}
                    className="px-2 py-0.5 text-[10px] bg-zinc-200 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/15 text-zinc-900 dark:text-white rounded"
                  >
                    + Stamp SFX
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

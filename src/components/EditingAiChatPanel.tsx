import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  Lock,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { captureFrameSnapshot } from '../lib/exportEngine';
import type { AmvProject, Clip, EditToolMode } from '../types/amv';

interface EditingAiChatPanelProps {
  project: AmvProject;
  currentTime: number;
  selectedClips: Clip[];
  toolMode: EditToolMode;
  recentActions: string[];
  isPro: boolean;
  lowRam: boolean;
  onOpenProModal: () => void;
  onSeek: (time: number) => void;
  onClose: () => void;
}

interface ChatTimestampCue {
  timeSec: number;
  label: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  attachedFrameTime?: number;
  timestamps?: ChatTimestampCue[];
}

interface ChatApiResponse {
  reply?: string;
  suggestedTimestamps?: ChatTimestampCue[];
  error?: string;
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to encode playhead frame.'));
    reader.readAsDataURL(blob);
  });
}

async function readChatApiJson(res: Response): Promise<ChatApiResponse> {
  const raw = await res.text();
  let parsed: ChatApiResponse | null = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw) as ChatApiResponse;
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
        'AI chat endpoint (/api/ai/chat) is unavailable on static hosting. Run the full-stack server (npm start) with GEMINI_API_KEY configured.',
      );
    }
    throw new Error(trimmed ? trimmed.slice(0, 180) : `AI chat failed (HTTP ${res.status}).`);
  }

  if (!parsed) {
    throw new Error('AI backend returned an unexpected non-JSON response.');
  }
  return parsed;
}

function buildEditingContext(
  project: AmvProject,
  currentTime: number,
  selectedClips: Clip[],
  toolMode: EditToolMode,
  recentActions: string[],
) {
  const sortedClips = [...project.clips].sort((a, b) => a.startTime - b.startTime);
  const videoClips = sortedClips.filter((c) => {
    const tr = project.tracks.find((t) => t.id === c.trackId);
    return tr?.type !== 'audio';
  });
  const avgClipDuration =
    videoClips.length > 0
      ? Number(
          (videoClips.reduce((acc, c) => acc + c.duration, 0) / videoClips.length).toFixed(2),
        )
      : 0;

  let gapCount = 0;
  for (let i = 1; i < videoClips.length; i++) {
    const prevEnd = videoClips[i - 1].startTime + videoClips[i - 1].duration;
    if (videoClips[i].startTime - prevEnd > 0.12) {
      gapCount += 1;
    }
  }

  const bpm = project.bpm || 128;
  const beatInterval = 60 / bpm;
  const offset = project.beatOffsetSec || 0;
  let onBeatCount = 0;
  for (const c of videoClips) {
    const nearestBeat = Math.round((c.startTime - offset) / beatInterval) * beatInterval + offset;
    if (Math.abs(c.startTime - nearestBeat) <= 0.08) {
      onBeatCount += 1;
    }
  }

  return {
    projectName: project.name,
    resolution: `${project.settings.width}x${project.settings.height}`,
    fps: project.settings.fps,
    durationSec: project.settings.durationSec,
    bpm,
    beatsPerBar: project.beatsPerBar || 4,
    snapToBeats: Boolean(project.snapToBeats),
    currentTimeSec: Number(currentTime.toFixed(2)),
    activeTool: toolMode,
    loopEnabled: Boolean(project.loopEnabled),
    loopRange:
      project.loopIn !== null &&
      project.loopIn !== undefined &&
      project.loopOut !== null &&
      project.loopOut !== undefined
        ? `${project.loopIn}s - ${project.loopOut}s`
        : null,
    trackSummary: project.tracks.map((t) => ({
      name: t.name,
      type: t.type,
      muted: t.muted,
      solo: t.solo,
      locked: t.locked,
      visible: t.visible !== false,
    })),
    mediaSummary: {
      totalActive: project.mediaManifest.filter((m) => !m.trashed).length,
      videoCount: project.mediaManifest.filter((m) => !m.trashed && m.kind === 'video').length,
      audioCount: project.mediaManifest.filter((m) => !m.trashed && m.kind === 'audio').length,
      proxiesReady: project.mediaManifest.filter((m) => m.proxyStatus === 'ready').length,
      needsRelink: project.mediaManifest.filter((m) => m.needsRelink).length,
    },
    pacingMetrics: {
      totalClips: project.clips.length,
      visualClips: videoClips.length,
      avgVisualClipDurationSec: avgClipDuration,
      estimatedGaps: gapCount,
      clipsAlignedToBeatGrid: onBeatCount,
      markerCount: project.markers.length,
    },
    timelineClips: sortedClips.slice(0, 35).map((c) => ({
      name: c.name,
      startTime: c.startTime,
      duration: c.duration,
      speed: c.transform?.speed ?? 1,
      reversed: Boolean(c.transform?.reversed),
      lut: c.colorGrade?.lutPreset || 'none',
      hasFx: Boolean(
        c.effects &&
          (c.effects.glow > 0 ||
            c.effects.glitch > 0 ||
            c.effects.speedLines > 0 ||
            c.effects.vhsRetro > 0 ||
            c.effects.particles !== 'none'),
      ),
      hasText: Boolean(c.textOverlay),
    })),
    selectedClips: selectedClips.slice(0, 8).map((c) => ({
      name: c.name,
      startTime: c.startTime,
      duration: c.duration,
      inPoint: c.inPoint,
      speed: c.transform?.speed ?? 1,
      lut: c.colorGrade?.lutPreset || 'none',
      keyframesCount: c.keyframes
        ? Object.values(c.keyframes).reduce(
            (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
            0,
          )
        : 0,
    })),
    markers: project.markers.slice(0, 20).map((m) => ({
      time: m.time,
      kind: m.kind,
      label: m.label,
    })),
    recentEditingActions: recentActions.slice(-12),
  };
}

const QUICK_PROMPTS = [
  'Analyze my editing process and pacing so far',
  'Check if my cuts align with the BPM beat grid',
  'What should I refine next on this timeline?',
  'Review my selected clip and FX/LUT choices',
];

export function EditingAiChatPanel({
  project,
  currentTime,
  selectedClips,
  toolMode,
  recentActions,
  isPro,
  lowRam,
  onOpenProModal,
  onSeek,
  onClose,
}: EditingAiChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [attachFrame, setAttachFrame] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const contextMetrics = useMemo(() => {
    return `${project.clips.length} clips · ${project.bpm || 128} BPM · ${toolMode}`;
  }, [project.bpm, project.clips.length, toolMode]);

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || loading || lowRam) return;
    if (!isPro) {
      onOpenProModal();
      return;
    }

    setError(null);
    const frameTime = attachFrame ? Number(currentTime.toFixed(2)) : undefined;
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text,
      attachedFrameTime: frameTime,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      let frameImageBase64: string | undefined;
      let frameMimeType: string | undefined;

      if (attachFrame) {
        try {
          const blob = await captureFrameSnapshot(project, currentTime, 'jpeg');
          frameImageBase64 = await blobToBase64(blob);
          frameMimeType = 'image/jpeg';
        } catch {
          // Continue with timeline analysis even if no visual frame could be rendered
        }
      }

      const editingContext = buildEditingContext(
        project,
        currentTime,
        selectedClips,
        toolMode,
        recentActions,
      );

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.slice(-10).map((m) => ({
            role: m.role,
            text: m.text,
          })),
          editingContext,
          frameImageBase64,
          frameMimeType,
        }),
      });

      const data = await readChatApiJson(res);
      const replyText = (data.reply || '').trim() || 'No feedback returned.';
      const timestamps = Array.isArray(data.suggestedTimestamps)
        ? data.suggestedTimestamps.filter(
            (t) =>
              t &&
              Number.isFinite(Number(t.timeSec)) &&
              Number(t.timeSec) >= 0 &&
              Number(t.timeSec) <= project.settings.durationSec,
          )
        : [];

      setMessages((prev) => [
        ...prev,
        {
          id: `m_${Date.now()}`,
          role: 'model',
          text: replyText,
          timestamps: timestamps.slice(0, 5),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach AI Edit Coach.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside
      aria-label="Side-by-side AI Edit Coach"
      className="w-80 xl:w-96 shrink-0 border-l border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#121317] flex flex-col min-h-0 overflow-hidden"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#0E1014] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="text-xs font-semibold text-zinc-950 dark:text-white truncate">
              AI Edit Coach
            </span>
            <span className="px-1.5 py-0.5 text-[9px] font-mono uppercase bg-blue-600/10 text-blue-700 dark:text-blue-300 rounded">
              Pro
            </span>
          </div>
          <div className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
            {contextMetrics}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && isPro && !lowRam && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setError(null);
              }}
              title="Clear chat session"
              className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white rounded hover:bg-zinc-200/70 dark:hover:bg-white/5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Edit Coach"
            className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white rounded hover:bg-zinc-200/70 dark:hover:bg-white/5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      {lowRam ? (
        <div className="flex-1 p-5 flex flex-col justify-center items-center text-center space-y-2.5">
          <div className="text-xs font-semibold text-zinc-950 dark:text-white">
            Disabled in Eco 4GB Mode
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed max-w-xs">
            Side-by-side AI Edit Coach is turned off while Eco 4GB mode is active to reserve memory for timeline playback. Switch to Std in the header to re-enable it.
          </p>
        </div>
      ) : !isPro ? (
        <div className="flex-1 p-5 flex flex-col justify-center items-center text-center space-y-4">
          <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.08] flex items-center justify-center">
            <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="space-y-1.5 max-w-xs">
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
              KomaEdit Pro Required
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Unlock the side-by-side AI Edit Coach to analyze your timeline pacing, beat-grid alignment, recent edit actions, and playhead frames in real time.
            </p>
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
        <>
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {error && (
              <div className="px-3 py-2 text-[11px] bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 rounded-md">
                {error}
              </div>
            )}

            {messages.length === 0 ? (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-zinc-50 dark:bg-[#0E1014] border border-zinc-200 dark:border-white/[0.06] space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-900 dark:text-white">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Live Process Context Connected
                  </div>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    Ask about cut rhythm, BPM alignment, timeline gaps, FX/LUT balance, or your recent edit steps.
                  </p>
                  {recentActions.length > 0 && (
                    <div className="pt-1 border-t border-zinc-200 dark:border-white/[0.06] text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                      Last action: {recentActions[recentActions.length - 1]}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Quick Analysis
                  </div>
                  <div className="space-y-1.5">
                    {QUICK_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => sendMessage(q)}
                        className="w-full text-left px-2.5 py-2 text-[11px] bg-zinc-50 dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 rounded-md transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-1.5 ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                        : 'bg-zinc-100 dark:bg-[#0E1014] border border-zinc-200 dark:border-white/[0.08] text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    {msg.attachedFrameTime !== undefined && (
                      <div className="text-[10px] font-mono opacity-75 mb-1">
                        [Frame @ {msg.attachedFrameTime.toFixed(2)}s]
                      </div>
                    )}
                    {msg.text}
                  </div>

                  {msg.timestamps && msg.timestamps.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {msg.timestamps.map((cue, idx) => (
                        <button
                          key={`${msg.id}-cue-${idx}`}
                          type="button"
                          onClick={() => onSeek(cue.timeSec)}
                          className="px-2 py-0.5 text-[10px] font-mono tabular-nums bg-blue-600/10 hover:bg-blue-600/20 border border-blue-500/30 text-blue-700 dark:text-blue-300 rounded transition-colors"
                        >
                          {Number(cue.timeSec).toFixed(2)}s · {cue.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                Analyzing timeline &amp; editing process...
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="p-3 border-t border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#0E1014] space-y-2 shrink-0"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setAttachFrame((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2 py-1 text-[10px] font-medium rounded border transition-colors ${
                  attachFrame
                    ? 'bg-blue-600/15 border-blue-500/40 text-blue-700 dark:text-blue-300'
                    : 'bg-white dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <Camera className="w-3 h-3" />
                {attachFrame ? `Frame @ ${currentTime.toFixed(1)}s` : 'Attach Frame'}
              </button>

              <span className="text-[10px] font-mono tabular-nums text-zinc-500">
                {recentActions.length} edit steps tracked
              </span>
            </div>

            <div className="flex items-end gap-1.5">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage(input);
                  }
                }}
                placeholder="Ask AI about pacing, cuts, FX, or workflow..."
                className="flex-1 resize-none px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-600"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message"
                className="p-2 bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white disabled:opacity-45 text-white dark:text-zinc-950 rounded-md transition-colors shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </>
      )}
    </aside>
  );
}

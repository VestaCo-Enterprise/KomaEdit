import { useRef, useState } from 'react';
import {
  Camera,
  Captions,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Music2,
  X,
} from 'lucide-react';
import {
  buildSubtitleExportString,
  captureFrameSnapshot,
  exportAudioMixdownWav,
  renderProjectVideo,
} from '../lib/exportEngine';
import { loadStudioPreferences } from '../lib/palette';
import { getPerformanceProfile, getStoredLowRamPreference } from '../lib/performance';
import type { AmvProject } from '../types/amv';

interface ExportModalProps {
  isOpen: boolean;
  project: AmvProject;
  currentTime: number;
  lowRam?: boolean;
  onClose: () => void;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ExportModal({
  isOpen,
  project,
  currentTime,
  lowRam,
  onClose,
}: ExportModalProps) {
  const effectiveLowRam = lowRam ?? getStoredLowRamPreference();
  const perfProfile = getPerformanceProfile(effectiveLowRam);

  const [resPreset, setResPreset] = useState<'native' | '1080p' | '720p' | 'vertical'>(() =>
    effectiveLowRam ? '720p' : 'native',
  );
  const [fps, setFps] = useState<number>(() =>
    effectiveLowRam ? Math.min(30, project.settings.fps || 30) : project.settings.fps || 30,
  );
  const [bitrateMbps, setBitrateMbps] = useState<number>(() => (effectiveLowRam ? 4 : 8));
  const [container, setContainer] = useState<'webm' | 'mp4'>(
    () => loadStudioPreferences().defaultExportFormat,
  );
  const [rangeMode, setRangeMode] = useState<'full' | 'loop'>('full');

  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  if (!isOpen) return null;

  const targetDims =
    resPreset === '1080p'
      ? { w: 1920, h: 1080 }
      : resPreset === '720p'
        ? { w: 1280, h: 720 }
        : resPreset === 'vertical'
          ? { w: 1080, h: 1920 }
          : { w: project.settings.width || 1920, h: project.settings.height || 1080 };

  const safeSlug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'amv_edit';
  const hasLoop =
    project.loopIn !== undefined &&
    project.loopIn !== null &&
    project.loopOut !== undefined &&
    project.loopOut !== null &&
    project.loopOut > project.loopIn;

  const handleStartVideoRender = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setProgress(0);
    setRendering(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const startTime = rangeMode === 'loop' && hasLoop ? project.loopIn! : 0;
    const endTime =
      rangeMode === 'loop' && hasLoop ? project.loopOut! : project.settings.durationSec;

    try {
      const res = await renderProjectVideo(
        project,
        {
          width: targetDims.w,
          height: targetDims.h,
          fps,
          videoBitsPerSecond: bitrateMbps * 1_000_000,
          container,
          startTime,
          endTime,
          maxVideoDecoders: perfProfile.maxVideoDecoders,
        },
        setProgress,
        controller.signal,
      );
      triggerDownload(res.blob, `${safeSlug}.${res.extension}`);
      setStatusMessage(`Exported ${safeSlug}.${res.extension} (${targetDims.w}×${targetDims.h} @ ${fps}fps).`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Video export failed.');
    } finally {
      setRendering(false);
      abortRef.current = null;
    }
  };

  const handleSnapshot = async (format: 'png' | 'jpeg') => {
    setErrorMessage(null);
    try {
      const blob = await captureFrameSnapshot(project, currentTime, format);
      triggerDownload(blob, `${safeSlug}_frame_${currentTime.toFixed(2)}s.${format === 'png' ? 'png' : 'jpg'}`);
      setStatusMessage(`Saved frame snapshot at ${currentTime.toFixed(2)}s.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Frame capture failed.');
    }
  };

  const handleAudioStem = async () => {
    setErrorMessage(null);
    setStatusMessage('Rendering 16-bit WAV audio mixdown...');
    try {
      const wav = await exportAudioMixdownWav(project);
      triggerDownload(wav, `${safeSlug}_mixdown.wav`);
      setStatusMessage('Exported lossless WAV audio mixdown.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Audio export failed.');
    }
  };

  const handleSubtitleExport = (fmt: 'srt' | 'vtt') => {
    const content = buildSubtitleExportString(project.markers, fmt);
    if (!content.trim()) {
      setErrorMessage('No lyric/subtitle cues on the timeline to export.');
      return;
    }
    triggerDownload(new Blob([content], { type: 'text/plain;charset=utf-8' }), `${safeSlug}.${fmt}`);
    setStatusMessage(`Exported ${fmt.toUpperCase()} subtitle track.`);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/10 rounded-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">Export &amp; Delivery</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              if (rendering) abortRef.current?.abort();
              onClose();
            }}
            aria-label="Close export dialog"
            className="p-1 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white rounded hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {errorMessage && (
            <div className="px-3 py-2 text-xs bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-200 rounded-lg">
              {errorMessage}
            </div>
          )}
          {statusMessage && (
            <div className="px-3 py-2 text-xs bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-200 rounded-lg flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* Video Render Settings */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-zinc-950 dark:text-white">Video Render Settings</div>
              {effectiveLowRam && (
                <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300">
                  4GB Eco preset (max {perfProfile.maxVideoDecoders} decoders)
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Resolution</label>
                <select
                  value={resPreset}
                  onChange={(e) => setResPreset(e.target.value as typeof resPreset)}
                  className="w-full px-2 py-1.5 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white focus:outline-none focus:border-blue-600"
                >
                  <option value="native">
                    Project ({project.settings.width}×{project.settings.height})
                  </option>
                  <option value="1080p">1080p Full HD</option>
                  <option value="720p">720p Fast HD</option>
                  <option value="vertical">9:16 Vertical</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Frame Rate</label>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                  className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white focus:outline-none focus:border-blue-600"
                >
                  <option value={24}>24 fps</option>
                  <option value={30}>30 fps</option>
                  <option value={60}>60 fps</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Quality / Bitrate</label>
                <select
                  value={bitrateMbps}
                  onChange={(e) => setBitrateMbps(Number(e.target.value))}
                  className="w-full px-2 py-1.5 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white focus:outline-none focus:border-blue-600"
                >
                  <option value={14}>Master (14 Mbps)</option>
                  <option value={8}>High (8 Mbps)</option>
                  <option value={4}>Web (4 Mbps)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] text-zinc-500 dark:text-zinc-400">Format</label>
                <select
                  value={container}
                  onChange={(e) => setContainer(e.target.value as 'webm' | 'mp4')}
                  className="w-full px-2 py-1.5 text-xs bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white focus:outline-none focus:border-blue-600"
                >
                  <option value="webm">WebM (VP9+Opus)</option>
                  <option value="mp4">MP4 (If Supported)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-zinc-500 dark:text-zinc-400">Range:</span>
                <button
                  type="button"
                  onClick={() => setRangeMode('full')}
                  className={`px-2 py-1 rounded border text-[11px] transition-colors ${
                    rangeMode === 'full'
                      ? 'bg-zinc-900 dark:bg-zinc-100 border-zinc-900 dark:border-zinc-100 text-white dark:text-zinc-950 font-medium'
                      : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  Full ({project.settings.durationSec}s)
                </button>
                <button
                  type="button"
                  disabled={!hasLoop}
                  onClick={() => setRangeMode('loop')}
                  className={`px-2 py-1 rounded border text-[11px] disabled:opacity-40 transition-colors ${
                    rangeMode === 'loop'
                      ? 'bg-zinc-900 dark:bg-zinc-100 border-zinc-900 dark:border-zinc-100 text-white dark:text-zinc-950 font-medium'
                      : 'bg-zinc-50 dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  Loop Region
                </button>
              </div>

              {rendering ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="px-3.5 py-1.5 text-xs font-medium bg-red-600 hover:bg-red-500 text-white rounded-lg transition-colors"
                >
                  Cancel ({progress}%)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartVideoRender}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-lg transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Render Video
                </button>
              )}
            </div>

            {rendering && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin text-blue-600 dark:text-blue-400" />
                    Rendering timeline frames &amp; audio mix...
                  </span>
                  <span>{progress}%</span>
                </div>
                <div className="h-1.5 bg-zinc-100 dark:bg-[#0B0C0E] rounded-full overflow-hidden">
                  <div
                    style={{ width: `${progress}%` }}
                    className="h-full bg-blue-600 transition-all duration-150"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Snapshot, Audio Stem, Subtitles */}
          <div className="pt-4 border-t border-zinc-200 dark:border-white/[0.08] space-y-2.5">
            <div className="text-xs font-semibold text-zinc-950 dark:text-white">Frame Stills, Stems &amp; Subtitles</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => handleSnapshot('png')}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-[11px] bg-zinc-50 dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 rounded-lg transition-colors"
              >
                <Camera className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                Frame PNG
              </button>
              <button
                type="button"
                onClick={() => handleSnapshot('jpeg')}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-[11px] bg-zinc-50 dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 rounded-lg transition-colors"
              >
                <Camera className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                Frame JPG
              </button>
              <button
                type="button"
                onClick={handleAudioStem}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-[11px] bg-zinc-50 dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 rounded-lg transition-colors"
              >
                <Music2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Audio WAV
              </button>
              <button
                type="button"
                onClick={() => handleSubtitleExport('srt')}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-[11px] bg-zinc-50 dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 rounded-lg transition-colors"
              >
                <Captions className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Subtitles SRT
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

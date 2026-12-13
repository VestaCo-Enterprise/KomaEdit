import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Expand,
  Film,
  Grid3x3,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  StepBack,
  StepForward,
  Zap,
} from 'lucide-react';
import { getMediaBlob, getSequenceBlobs } from '../lib/storage';
import type { AmvProject, Clip, MediaManifestItem } from '../types/amv';

interface ProgramMonitorProps {
  project: AmvProject;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  useProxies: boolean;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleProxies: () => void;
}

function formatTimecode(sec: number, fps: number): string {
  const safeSec = Math.max(0, sec);
  const hours = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = Math.floor(safeSec % 60);
  const frames = Math.floor((safeSec % 1) * fps);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

export function ProgramMonitor({
  project,
  currentTime,
  isPlaying,
  playbackRate,
  useProxies,
  onTogglePlay,
  onSeek,
  onToggleProxies,
}: ProgramMonitorProps) {
  const [showSafeMargins, setShowSafeMargins] = useState(false);
  const [showGridGuides, setShowGridGuides] = useState(false);
  const [activeObjectUrl, setActiveObjectUrl] = useState<string | null>(null);
  const [usingProxyStream, setUsingProxyStream] = useState(false);
  const [seqUrls, setSeqUrls] = useState<string[]>([]);
  const [decodeWarning, setDecodeWarning] = useState<string | null>(null);
  const [activeAudioUrl, setActiveAudioUrl] = useState<string | null>(null);
  const [meterLevel, setMeterLevel] = useState(0);

  const stageContainerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const anyVideoSolo = project.tracks.some((t) => t.type !== 'audio' && t.solo);
  const anyAudioSolo = project.tracks.some((t) => t.type === 'audio' && t.solo);

  // Resolve top-most visible video clip at currentTime (respecting solo & visible & muted)
  const visibleVideoTracks = project.tracks.filter(
    (t) =>
      t.type !== 'audio' &&
      !t.muted &&
      t.visible !== false &&
      (!anyVideoSolo || Boolean(t.solo)),
  );

  let activeVideoClip: Clip | null = null;
  for (const track of visibleVideoTracks) {
    const found = project.clips.find(
      (c) =>
        c.trackId === track.id &&
        currentTime >= c.startTime &&
        currentTime < c.startTime + c.duration,
    );
    if (found) {
      activeVideoClip = found;
      break;
    }
  }

  // Resolve Nested Sequence sub-clip if active clip is nested
  let resolvedVisualClip = activeVideoClip;
  let resolvedLocalOffset = 0;
  if (activeVideoClip?.isNestedSequence && activeVideoClip.nestedClips?.length) {
    const nestedTime = Math.max(0, currentTime - activeVideoClip.startTime + activeVideoClip.inPoint);
    const subClip = activeVideoClip.nestedClips.find(
      (sc) => nestedTime >= sc.startTime && nestedTime < sc.startTime + sc.duration,
    );
    if (subClip) {
      resolvedVisualClip = subClip;
      resolvedLocalOffset = nestedTime - subClip.startTime + subClip.inPoint;
    }
  } else if (activeVideoClip) {
    resolvedLocalOffset = Math.max(0, currentTime - activeVideoClip.startTime + activeVideoClip.inPoint);
  }

  const activeMedia: MediaManifestItem | undefined = resolvedVisualClip
    ? project.mediaManifest.find((m) => m.id === resolvedVisualClip!.mediaId)
    : undefined;

  // Resolve active audio clip (respecting solo & muted)
  const activeAudioTracks = project.tracks.filter(
    (t) => t.type === 'audio' && !t.muted && (!anyAudioSolo || Boolean(t.solo)),
  );
  let activeAudioClip: Clip | null = null;
  for (const track of activeAudioTracks) {
    const found = project.clips.find(
      (c) =>
        c.trackId === track.id &&
        currentTime >= c.startTime &&
        currentTime < c.startTime + c.duration,
    );
    if (found) {
      activeAudioClip = found;
      break;
    }
  }

  const activeAudioMedia = activeAudioClip
    ? project.mediaManifest.find((m) => m.id === activeAudioClip!.mediaId)
    : undefined;

  // Compute live audio meter level from waveform peaks during playback
  useEffect(() => {
    if (!isPlaying || !activeAudioClip || !activeAudioMedia?.waveformPeaks?.length) {
      setMeterLevel(0);
      return;
    }
    const localTime = Math.max(0, currentTime - activeAudioClip.startTime + activeAudioClip.inPoint);
    const ratio = Math.min(0.99, localTime / Math.max(1, activeAudioMedia.durationSec));
    const idx = Math.floor(ratio * activeAudioMedia.waveformPeaks.length);
    const peak = activeAudioMedia.waveformPeaks[idx] || 0.3;
    setMeterLevel(Math.round(peak * 100));
  }, [currentTime, isPlaying, activeAudioClip, activeAudioMedia]);

  // Load visual blob URL
  useEffect(() => {
    let cancelled = false;
    const urlsToRevoke: string[] = [];

    async function loadVisual() {
      setDecodeWarning(null);
      if (!activeMedia || activeMedia.needsRelink) {
        setActiveObjectUrl(null);
        setSeqUrls([]);
        setUsingProxyStream(false);
        return;
      }

      if (activeMedia.kind === 'image-sequence') {
        const blobs = await getSequenceBlobs(activeMedia.id);
        if (cancelled) return;
        const urls = blobs.map((b) => {
          const u = URL.createObjectURL(b);
          urlsToRevoke.push(u);
          return u;
        });
        setSeqUrls(urls);
        setActiveObjectUrl(null);
        setUsingProxyStream(false);
        return;
      }

      setSeqUrls([]);
      let blob: Blob | null = null;
      let isProxy = false;
      if (useProxies && activeMedia.proxyStatus === 'ready') {
        blob = await getMediaBlob(activeMedia.id, 'proxy');
        if (blob) isProxy = true;
      }
      if (!blob) {
        blob = await getMediaBlob(activeMedia.id, 'orig');
      }
      if (cancelled) return;

      if (blob) {
        const url = URL.createObjectURL(blob);
        urlsToRevoke.push(url);
        setActiveObjectUrl(url);
        setUsingProxyStream(isProxy);
      } else {
        setActiveObjectUrl(null);
        setUsingProxyStream(false);
      }
    }

    loadVisual();
    return () => {
      cancelled = true;
      urlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [activeMedia?.id, activeMedia?.needsRelink, activeMedia?.proxyStatus, useProxies]);

  // Load active audio blob URL
  useEffect(() => {
    let cancelled = false;
    let objUrl: string | null = null;

    async function loadAudio() {
      if (!activeAudioMedia || activeAudioMedia.needsRelink) {
        setActiveAudioUrl(null);
        return;
      }
      const blob = await getMediaBlob(activeAudioMedia.id, 'orig');
      if (cancelled || !blob) return;
      objUrl = URL.createObjectURL(blob);
      setActiveAudioUrl(objUrl);
    }

    loadAudio();
    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [activeAudioMedia?.id, activeAudioMedia?.needsRelink]);

  // Sync video element playback & shuttle rate
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !resolvedVisualClip || activeMedia?.kind !== 'video') return;
    if (Math.abs(vid.currentTime - resolvedLocalOffset) > 0.18) {
      vid.currentTime = resolvedLocalOffset;
    }
    if (isPlaying && playbackRate > 0) {
      vid.playbackRate = Math.min(4, Math.max(0.25, playbackRate));
      if (vid.paused) vid.play().catch(() => {});
    } else if (!vid.paused) {
      vid.pause();
    }
  }, [resolvedLocalOffset, isPlaying, playbackRate, resolvedVisualClip, activeMedia?.kind, activeObjectUrl]);

  // Sync audio element playback
  useEffect(() => {
    const aud = audioRef.current;
    if (!aud || !activeAudioClip || !activeAudioUrl) return;
    const localTime = Math.max(0, currentTime - activeAudioClip.startTime + activeAudioClip.inPoint);
    if (Math.abs(aud.currentTime - localTime) > 0.2) {
      aud.currentTime = localTime;
    }
    if (isPlaying && playbackRate > 0) {
      aud.playbackRate = Math.min(4, Math.max(0.25, playbackRate));
      if (aud.paused) aud.play().catch(() => {});
    } else if (!aud.paused) {
      aud.pause();
    }
  }, [currentTime, isPlaying, playbackRate, activeAudioClip, activeAudioUrl]);

  const aspectRatio = `${project.settings.width} / ${project.settings.height}`;
  const frameStep = 1 / (project.settings.fps || 60);

  let currentSeqFrameUrl: string | null = null;
  if (activeMedia?.kind === 'image-sequence' && resolvedVisualClip && seqUrls.length > 0) {
    const seqFps = activeMedia.sequenceFps || 24;
    const idx = Math.floor(resolvedLocalOffset * seqFps) % seqUrls.length;
    currentSeqFrameUrl = seqUrls[idx];
  }

  const handleFullscreen = () => {
    if (stageContainerRef.current?.requestFullscreen) {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else {
        stageContainerRef.current.requestFullscreen().catch(() => {});
      }
    }
  };

  return (
    <div
      ref={stageContainerRef}
      className="flex flex-col h-full bg-[#0E1117] border border-white/[0.08] rounded-xl overflow-hidden"
    >
      {/* Monitor Header */}
      <div className="px-4 py-2 border-b border-white/[0.08] bg-[#13161D] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-medium text-slate-200 whitespace-nowrap">
            Program Monitor
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
            {project.settings.width}×{project.settings.height} · {project.settings.fps}fps
          </span>
          {playbackRate !== 1 && isPlaying && (
            <span className="text-[11px] font-mono tabular-nums text-rose-400 whitespace-nowrap">
              {playbackRate}×
            </span>
          )}
          {usingProxyStream && (
            <span className="text-[11px] font-mono text-amber-400 whitespace-nowrap">
              Proxy
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleProxies}
            title="Toggle lightweight proxy playback"
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
              useProxies
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-[#0B0D11] border-white/10 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Zap className="w-3 h-3" />
            {useProxies ? 'Proxy' : 'Full'}
          </button>

          <button
            type="button"
            onClick={() => setShowGridGuides((v) => !v)}
            title="Rule of thirds & center guides"
            className={`p-1.5 rounded-md border transition-colors ${
              showGridGuides
                ? 'bg-white/10 border-white/25 text-white'
                : 'bg-[#0B0D11] border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            <Grid3x3 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowSafeMargins((v) => !v)}
            title="Title/action safe zones"
            className={`p-1.5 rounded-md border transition-colors ${
              showSafeMargins
                ? 'bg-white/10 border-white/25 text-white'
                : 'bg-[#0B0D11] border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleFullscreen}
            title="Fullscreen preview"
            className="p-1.5 rounded-md border bg-[#0B0D11] border-white/10 text-slate-400 hover:text-white transition-colors"
          >
            <Expand className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Canvas Viewport + Side Audio Meter */}
      <div className="flex-1 min-h-[200px] p-3 flex items-center justify-center gap-3 bg-[#08090C] overflow-hidden">
        <div className="flex-1 h-full flex items-center justify-center overflow-hidden">
          <div
            className="relative max-h-full max-w-full shadow-2xl border border-white/10 overflow-hidden flex items-center justify-center"
            style={{
              aspectRatio,
              backgroundColor: project.settings.bgColor || '#090B10',
              height: project.settings.height > project.settings.width ? '100%' : 'auto',
              width: project.settings.width >= project.settings.height ? '100%' : 'auto',
              maxHeight: '100%',
            }}
          >
            {activeMedia?.needsRelink ? (
              <div className="text-center p-4 space-y-2">
                <AlertTriangle className="w-6 h-6 text-amber-400 mx-auto" />
                <div className="text-xs font-medium text-amber-300">
                  Media Offline: {activeMedia.name}
                </div>
                <div className="text-[11px] text-slate-400">
                  Use the Relink Tool to reconnect this source file.
                </div>
              </div>
            ) : activeMedia?.kind === 'video' && activeObjectUrl ? (
              <>
                <video
                  ref={videoRef}
                  src={activeObjectUrl}
                  muted
                  playsInline
                  onError={() =>
                    setDecodeWarning(
                      `${activeMedia.format} codec cannot be decoded natively in this browser. Generate a Proxy or re-encode to MP4/WebM.`,
                    )
                  }
                  className="w-full h-full object-contain"
                />
                {decodeWarning && (
                  <div className="absolute inset-0 bg-black/80 flex items-center justify-center p-6 text-center">
                    <div className="max-w-sm space-y-1.5">
                      <AlertTriangle className="w-5 h-5 text-amber-400 mx-auto" />
                      <div className="text-xs font-medium text-white">{activeMedia.name}</div>
                      <p className="text-[11px] text-slate-300">{decodeWarning}</p>
                    </div>
                  </div>
                )}
              </>
            ) : activeMedia?.kind === 'image' && activeObjectUrl ? (
              <img
                src={activeObjectUrl}
                alt={activeMedia.name}
                className="w-full h-full object-contain"
              />
            ) : currentSeqFrameUrl ? (
              <img
                src={currentSeqFrameUrl}
                alt={activeMedia?.name || 'Image sequence frame'}
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="text-center px-6 space-y-1.5 select-none">
                <Film className="w-6 h-6 text-slate-600 mx-auto" />
                <div className="text-xs text-slate-500">
                  {project.clips.length === 0
                    ? 'Add media from the bin to the timeline to preview frames'
                    : 'No active video clip at playhead'}
                </div>
              </div>
            )}

            {showGridGuides && (
              <div className="absolute inset-0 pointer-events-none">
                <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/15" />
                <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/15" />
                <div className="absolute top-1/3 left-0 right-0 h-px bg-white/15" />
                <div className="absolute top-2/3 left-0 right-0 h-px bg-white/15" />
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 border border-white/30 rounded-full" />
              </div>
            )}

            {showSafeMargins && (
              <div className="absolute inset-0 pointer-events-none">
                <div className="absolute inset-[5%] border border-dashed border-white/25" />
                <div className="absolute inset-[10%] border border-dashed border-rose-400/35" />
              </div>
            )}

            {activeAudioUrl && <audio ref={audioRef} src={activeAudioUrl} />}
          </div>
        </div>

        {/* Stereo Audio Level Meter */}
        <div
          className="w-3.5 h-full max-h-56 bg-[#13161D] border border-white/10 rounded p-0.5 flex gap-0.5 shrink-0"
          title="Audio Output Meter (L / R)"
        >
          <div className="flex-1 bg-[#08090C] rounded-xs flex flex-col justify-end overflow-hidden">
            <div
              className={`w-full transition-all duration-75 ${
                meterLevel > 85 ? 'bg-red-500' : meterLevel > 65 ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
              style={{ height: `${meterLevel}%` }}
            />
          </div>
          <div className="flex-1 bg-[#08090C] rounded-xs flex flex-col justify-end overflow-hidden">
            <div
              className={`w-full transition-all duration-75 ${
                meterLevel > 85 ? 'bg-red-500' : meterLevel > 65 ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
              style={{ height: `${Math.max(0, meterLevel - 4)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Transport Controls */}
      <div className="px-4 py-2 border-t border-white/[0.08] bg-[#13161D] flex items-center justify-between gap-4">
        <div className="font-mono tabular-nums text-xs text-rose-400">
          {formatTimecode(currentTime, project.settings.fps)}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSeek(0)}
            title="Jump to start"
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/5 rounded-md transition-colors"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, currentTime - frameStep))}
            title="Step back 1 frame"
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/5 rounded-md transition-colors"
          >
            <StepBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="inline-flex items-center justify-center w-8 h-8 bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-colors"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.min(project.settings.durationSec, currentTime + frameStep))}
            title="Step forward 1 frame"
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/5 rounded-md transition-colors"
          >
            <StepForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="font-mono tabular-nums text-xs text-slate-400">
          {formatTimecode(project.settings.durationSec, project.settings.fps)}
        </div>
      </div>
    </div>
  );
}

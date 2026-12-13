import { useEffect, useMemo, useRef, useState } from 'react';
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
import {
  buildBeatGridTimes,
  computeFadeGain,
  findNearestBeatTime,
  type BeatGridPoint,
} from '../lib/audioBeatEngine';
import { getMediaBlob, getSequenceBlobs } from '../lib/storage';
import {
  computeEffectiveSourceTime,
  computeMaskClipPath,
  DEFAULT_CLIP_AUDIO,
  DEFAULT_CLIP_TRANSFORM,
  evaluateKeyframeTrack,
} from '../lib/transformEngine';
import type { AmvProject, Clip, MediaManifestItem, Track } from '../types/amv';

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

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0, 255, 0];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 255,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

interface VisualLayerProps {
  clip: Clip;
  sourceClip: Clip;
  media?: MediaManifestItem;
  localOffset: number;
  clipLocalTime: number;
  isPlaying: boolean;
  playbackRate: number;
  useProxies: boolean;
  beatGrid: BeatGridPoint[];
  currentTime: number;
  zIndex: number;
}

function VisualLayer({
  clip,
  sourceClip,
  media,
  localOffset,
  clipLocalTime,
  isPlaying,
  playbackRate,
  useProxies,
  beatGrid,
  currentTime,
  zIndex,
}: VisualLayerProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [seqUrls, setSeqUrls] = useState<string[]>([]);
  const [decodeWarning, setDecodeWarning] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const keyCanvasRef = useRef<HTMLCanvasElement>(null);

  const tr = clip.transform || DEFAULT_CLIP_TRANSFORM;
  const kf = clip.keyframes;

  // Load media blob
  useEffect(() => {
    let cancelled = false;
    const toRevoke: string[] = [];

    async function load() {
      setDecodeWarning(null);
      if (!media || media.needsRelink) {
        setObjectUrl(null);
        setSeqUrls([]);
        return;
      }

      if (media.kind === 'image-sequence') {
        const blobs = await getSequenceBlobs(media.id);
        if (cancelled) return;
        const urls = blobs.map((b) => {
          const u = URL.createObjectURL(b);
          toRevoke.push(u);
          return u;
        });
        setSeqUrls(urls);
        setObjectUrl(null);
        return;
      }

      setSeqUrls([]);
      let blob: Blob | null = null;
      if (useProxies && media.proxyStatus === 'ready') {
        blob = await getMediaBlob(media.id, 'proxy');
      }
      if (!blob) {
        blob = await getMediaBlob(media.id, 'orig');
      }
      if (cancelled) return;
      if (blob) {
        const url = URL.createObjectURL(blob);
        toRevoke.push(url);
        setObjectUrl(url);
      } else {
        setObjectUrl(null);
      }
    }

    load();
    return () => {
      cancelled = true;
      toRevoke.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [media?.id, media?.kind, media?.needsRelink, media?.proxyStatus, useProxies]);

  const { sourceTime, instantSpeed } = computeEffectiveSourceTime(
    sourceClip,
    localOffset,
    media?.durationSec || sourceClip.duration,
  );

  // Sync video playback with speed, reverse, and freeze frame
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || media?.kind !== 'video' || !objectUrl) return;
    const seekThreshold = tr.reversed || tr.freezeFrame ? 0.04 : 0.18;
    if (Math.abs(vid.currentTime - sourceTime) > seekThreshold) {
      vid.currentTime = Math.max(0, Math.min(vid.duration || sourceTime, sourceTime));
    }

    if (isPlaying && playbackRate > 0 && !tr.reversed && !tr.freezeFrame) {
      vid.playbackRate = Math.min(4, Math.max(0.2, playbackRate * instantSpeed));
      if (vid.paused) vid.play().catch(() => {});
    } else if (!vid.paused) {
      vid.pause();
    }
  }, [sourceTime, isPlaying, playbackRate, instantSpeed, tr.reversed, tr.freezeFrame, media?.kind, objectUrl]);

  // Real-time Chroma Key / Luma Key canvas processor
  const keyingActive = Boolean(tr.chromaKeyEnabled || tr.lumaKeyEnabled);
  useEffect(() => {
    if (!keyingActive) return;
    let raf = 0;
    const canvas = keyCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    const [kr, kg, kb] = hexToRgb(tr.chromaKeyColor || '#00FF00');
    const tol = tr.chromaKeyTolerance ?? 42;
    const lumaCutoff = tr.lumaKeyThreshold ?? 24;

    const renderKeyFrame = () => {
      const sourceEl: HTMLVideoElement | HTMLImageElement | null =
        media?.kind === 'video' ? videoRef.current : imgRef.current;
      if (sourceEl) {
        const ready =
          sourceEl instanceof HTMLVideoElement
            ? sourceEl.readyState >= 2
            : sourceEl.complete && sourceEl.naturalWidth > 0;
        if (ready) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(sourceEl, 0, 0, canvas.width, canvas.height);
          const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const data = frame.data;
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            if (tr.chromaKeyEnabled) {
              const dist = Math.sqrt((r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2);
              if (dist < tol) {
                data[i + 3] = 0;
                continue;
              }
            }
            if (tr.lumaKeyEnabled) {
              const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
              if (luma < lumaCutoff) {
                data[i + 3] = 0;
              }
            }
          }
          ctx.putImageData(frame, 0, 0);
        }
      }
      if (isPlaying || media?.kind === 'video') {
        raf = requestAnimationFrame(renderKeyFrame);
      }
    };

    renderKeyFrame();
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [
    keyingActive,
    tr.chromaKeyEnabled,
    tr.chromaKeyColor,
    tr.chromaKeyTolerance,
    tr.lumaKeyEnabled,
    tr.lumaKeyThreshold,
    media?.kind,
    objectUrl,
    isPlaying,
    currentTime,
  ]);

  // Evaluate keyframes
  const x = evaluateKeyframeTrack(kf?.x, clipLocalTime, tr.x);
  const y = evaluateKeyframeTrack(kf?.y, clipLocalTime, tr.y);
  let scale = evaluateKeyframeTrack(kf?.scale, clipLocalTime, tr.scale);
  const rotation = evaluateKeyframeTrack(kf?.rotation, clipLocalTime, tr.rotation);
  let opacity = evaluateKeyframeTrack(kf?.opacity, clipLocalTime, tr.opacity) / 100;
  const maskProg = evaluateKeyframeTrack(kf?.maskProgress, clipLocalTime, tr.maskProgress ?? 100);

  // Beat Pulse FX
  let beatFlashAmt = 0;
  if (tr.beatPulseEnabled && isPlaying && beatGrid.length > 0) {
    const nearest = findNearestBeatTime(currentTime, beatGrid);
    if (nearest !== null) {
      const d = Math.abs(currentTime - nearest);
      if (d < 0.14) {
        const strength = 1 - d / 0.14;
        scale *= 1 + strength * 0.08;
        beatFlashAmt = strength * 0.25;
      }
    }
  }

  // Beat Transition entry effects
  let transitionFlash = 0;
  let glitchOffset = 0;
  if (tr.beatTransition && tr.beatTransition !== 'none' && clipLocalTime < 0.26) {
    const p = Math.max(0, Math.min(1, clipLocalTime / 0.26));
    if (tr.beatTransition === 'flash') {
      transitionFlash = 1 - p;
    } else if (tr.beatTransition === 'whip-zoom') {
      scale *= 1 + (1 - p) * 0.32;
    } else if (tr.beatTransition === 'crossfade') {
      opacity *= p;
    } else if (tr.beatTransition === 'glitch') {
      glitchOffset = Math.sin(clipLocalTime * 110) * (1 - p) * 18;
    }
  }

  // Stabilization overscan crop boost
  if ((tr.stabilize || 0) > 0) {
    scale *= 1 + (tr.stabilize || 0) * 0.0022;
  }

  const scaleX = scale * (tr.flipH ? -1 : 1);
  const scaleY = scale * (tr.flipV ? -1 : 1);
  const clipPath = computeMaskClipPath(
    tr.maskShape,
    maskProg,
    {
      top: tr.cropTop,
      right: tr.cropRight,
      bottom: tr.cropBottom,
      left: tr.cropLeft,
    },
    tr.maskInvert,
  );

  const filterParts: string[] = [];
  if (beatFlashAmt > 0) filterParts.push(`brightness(${(1 + beatFlashAmt).toFixed(2)})`);
  if ((tr.sharpen || 0) > 0) filterParts.push(`contrast(${(1 + (tr.sharpen || 0) * 0.003).toFixed(2)})`);
  if ((tr.denoise || 0) > 0) filterParts.push(`blur(${((tr.denoise || 0) * 0.012).toFixed(2)}px)`);
  if (tr.frameInterpMode === 'optical-flow' && isPlaying) filterParts.push('saturate(1.04)');

  let currentSeqFrameUrl: string | null = null;
  if (media?.kind === 'image-sequence' && seqUrls.length > 0) {
    const seqFps = media.sequenceFps || 24;
    const idx = Math.floor(sourceTime * seqFps) % seqUrls.length;
    currentSeqFrameUrl = seqUrls[idx];
  }

  const objectFitClass =
    tr.fitMode === 'cover' ? 'object-cover' : tr.fitMode === 'fill' ? 'object-fill' : 'object-contain';

  if (tr.isAdjustmentLayer) {
    return (
      <div
        style={{
          zIndex,
          opacity,
          mixBlendMode: tr.blendMode || 'overlay',
          clipPath,
          transform: `translate(${x}%, ${y}%) scale(${scaleX}, ${scaleY}) rotate(${rotation}deg)`,
          transformOrigin: `${tr.anchorX}% ${tr.anchorY}%`,
          backdropFilter: `contrast(${1 + (tr.sharpen || 0) * 0.004}) brightness(${1 + beatFlashAmt})`,
        }}
        className="absolute inset-0 pointer-events-none bg-rose-500/10"
      />
    );
  }

  return (
    <div
      style={{
        zIndex,
        opacity: Math.max(0, Math.min(1, opacity)),
        mixBlendMode: tr.blendMode || 'normal',
        clipPath,
        transform: `translate(calc(${x}% + ${glitchOffset}px), ${y}%) scale(${scaleX}, ${scaleY}) rotate(${rotation}deg)`,
        transformOrigin: `${tr.anchorX}% ${tr.anchorY}%`,
        filter: filterParts.join(' ') || undefined,
      }}
      className="absolute inset-0 flex items-center justify-center pointer-events-none"
    >
      {media?.needsRelink ? (
        <div className="text-center p-4 space-y-1 bg-black/70 rounded-lg">
          <AlertTriangle className="w-5 h-5 text-amber-400 mx-auto" />
          <div className="text-xs font-medium text-amber-300">Offline: {media.name}</div>
        </div>
      ) : media?.kind === 'video' && objectUrl ? (
        <>
          <video
            ref={videoRef}
            src={objectUrl}
            muted
            playsInline
            onError={() =>
              setDecodeWarning(
                `${media.format} codec unsupported natively. Generate a Proxy or re-encode to MP4/WebM.`,
              )
            }
            className={`w-full h-full ${objectFitClass} ${keyingActive ? 'opacity-0' : ''}`}
          />
          {keyingActive && (
            <canvas
              ref={keyCanvasRef}
              width={480}
              height={270}
              className={`absolute inset-0 w-full h-full ${objectFitClass}`}
            />
          )}
          {decodeWarning && (
            <div className="absolute inset-0 bg-black/80 flex items-center justify-center p-6 text-center">
              <div className="max-w-sm space-y-1.5">
                <AlertTriangle className="w-5 h-5 text-amber-400 mx-auto" />
                <div className="text-xs font-medium text-white">{media.name}</div>
                <p className="text-[11px] text-slate-300">{decodeWarning}</p>
              </div>
            </div>
          )}
        </>
      ) : (media?.kind === 'image' && objectUrl) || currentSeqFrameUrl ? (
        <>
          <img
            ref={imgRef}
            src={currentSeqFrameUrl || objectUrl || ''}
            alt={media?.name || clip.name}
            className={`w-full h-full ${objectFitClass} ${keyingActive ? 'opacity-0' : ''}`}
          />
          {keyingActive && (
            <canvas
              ref={keyCanvasRef}
              width={480}
              height={270}
              className={`absolute inset-0 w-full h-full ${objectFitClass}`}
            />
          )}
        </>
      ) : null}

      {transitionFlash > 0 && (
        <div
          style={{ opacity: transitionFlash }}
          className="absolute inset-0 bg-white pointer-events-none"
        />
      )}
    </div>
  );
}

interface AudioLayerPlayerProps {
  clip: Clip;
  media?: MediaManifestItem;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  isDialogueActive: boolean;
  sharedAudioCtxRef: React.MutableRefObject<AudioContext | null>;
}

function AudioLayerPlayer({
  clip,
  media,
  currentTime,
  isPlaying,
  playbackRate,
  isDialogueActive,
  sharedAudioCtxRef,
}: AudioLayerPlayerProps) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const dspNodesRef = useRef<{
    gain: GainNode;
    lowEq: BiquadFilterNode;
    midEq: BiquadFilterNode;
    highEq: BiquadFilterNode;
    noiseFilter: BiquadFilterNode;
    compressor: DynamicsCompressorNode;
    panner: StereoPannerNode;
  } | null>(null);

  const cfg = clip.audio || DEFAULT_CLIP_AUDIO;

  useEffect(() => {
    let cancelled = false;
    let objUrl: string | null = null;
    async function loadAudio() {
      if (!media || media.needsRelink) {
        setAudioUrl(null);
        return;
      }
      const blob = await getMediaBlob(media.id, 'orig');
      if (cancelled || !blob) return;
      objUrl = URL.createObjectURL(blob);
      setAudioUrl(objUrl);
    }
    loadAudio();
    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [media?.id, media?.needsRelink]);

  // Attach Web Audio DSP graph once per mounted audio element
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !audioUrl || dspNodesRef.current) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!sharedAudioCtxRef.current) {
        sharedAudioCtxRef.current = new AudioCtx();
      }
      const ctx = sharedAudioCtxRef.current;
      const source = ctx.createMediaElementSource(el);
      const gain = ctx.createGain();
      const lowEq = ctx.createBiquadFilter();
      lowEq.type = 'lowshelf';
      lowEq.frequency.value = 220;
      const midEq = ctx.createBiquadFilter();
      midEq.type = 'peaking';
      midEq.frequency.value = 1000;
      midEq.Q.value = 1.0;
      const highEq = ctx.createBiquadFilter();
      highEq.type = 'highshelf';
      highEq.frequency.value = 4000;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.value = 19000;
      const compressor = ctx.createDynamicsCompressor();
      const panner = ctx.createStereoPanner();

      source
        .connect(gain)
        .connect(lowEq)
        .connect(midEq)
        .connect(highEq)
        .connect(noiseFilter)
        .connect(compressor)
        .connect(panner)
        .connect(ctx.destination);

      dspNodesRef.current = { gain, lowEq, midEq, highEq, noiseFilter, compressor, panner };
    } catch {
      // Fallback to plain HTMLAudioElement playback if AudioContext fails
    }
  }, [audioUrl, sharedAudioCtxRef]);

  // Apply real-time DSP gain, fade curves, ducking, 3-band EQ, noise reduction, compressor, pan, pitch/time stretch
  useEffect(() => {
    const aud = audioRef.current;
    if (!aud || !audioUrl) return;

    const clipLocalTime = Math.max(0, currentTime - clip.startTime);
    const sourceLocalTime = clipLocalTime * (cfg.timeStretchRate || 1) + clip.inPoint;
    if (Math.abs(aud.currentTime - sourceLocalTime) > 0.22) {
      aud.currentTime = Math.max(0, Math.min(aud.duration || sourceLocalTime, sourceLocalTime));
    }

    const fadeMult = computeFadeGain(clipLocalTime, clip.duration, cfg);
    const dbLinear = Math.pow(10, (cfg.gainDb || 0) / 20);
    const duckMult = cfg.duckingEnabled && isDialogueActive ? 0.25 : 1;
    const totalLinearGain = Math.max(0, Math.min(2.5, dbLinear * fadeMult * duckMult));

    const nodes = dspNodesRef.current;
    if (nodes) {
      nodes.gain.gain.value = totalLinearGain;
      nodes.lowEq.gain.value = cfg.eqLowDb || 0;
      nodes.midEq.gain.value = cfg.eqMidDb || 0;
      nodes.highEq.gain.value = cfg.eqHighDb || 0;
      nodes.noiseFilter.frequency.value = Math.max(3200, 19500 - (cfg.noiseReduction || 0) * 140);
      nodes.compressor.threshold.value = cfg.compressorEnabled ? -24 : 0;
      nodes.compressor.ratio.value = cfg.compressorEnabled ? 6 : 1;
      nodes.panner.pan.value = Math.max(-1, Math.min(1, cfg.pan || 0));
    } else {
      aud.volume = Math.max(0, Math.min(1, totalLinearGain));
    }

    const pitchFactor = Math.pow(2, (cfg.pitchShiftSemitones || 0) / 12);
    const stretchFactor = cfg.timeStretchRate || 1;
    const targetRate = Math.min(4, Math.max(0.25, playbackRate * stretchFactor * pitchFactor));
    aud.playbackRate = targetRate;
    if ('preservesPitch' in aud) {
      (aud as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch =
        (cfg.pitchShiftSemitones || 0) === 0;
    }

    if (isPlaying && playbackRate > 0) {
      if (sharedAudioCtxRef.current?.state === 'suspended') {
        sharedAudioCtxRef.current.resume().catch(() => {});
      }
      if (aud.paused) aud.play().catch(() => {});
    } else if (!aud.paused) {
      aud.pause();
    }
  }, [
    audioUrl,
    cfg,
    clip.duration,
    clip.inPoint,
    clip.startTime,
    currentTime,
    isDialogueActive,
    isPlaying,
    playbackRate,
    sharedAudioCtxRef,
  ]);

  return audioUrl ? <audio ref={audioRef} src={audioUrl} /> : null;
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
  const [meterLevel, setMeterLevel] = useState(0);

  const stageContainerRef = useRef<HTMLDivElement>(null);
  const sharedAudioCtxRef = useRef<AudioContext | null>(null);

  const anyVideoSolo = project.tracks.some((t) => t.type !== 'audio' && t.solo);
  const anyAudioSolo = project.tracks.some((t) => t.type === 'audio' && t.solo);

  // Build dynamic beat grid for Beat Pulse FX
  const beatGrid = useMemo(
    () =>
      buildBeatGridTimes(
        project.settings.durationSec,
        project.bpm || 128,
        project.beatOffsetSec || 0,
        project.beatsPerBar || 4,
        project.markers,
      ),
    [
      project.settings.durationSec,
      project.bpm,
      project.beatOffsetSec,
      project.beatsPerBar,
      project.markers,
    ],
  );

  // Resolve ALL active visible visual layers (bottom-to-top stacking order)
  const visibleVideoTracks = project.tracks.filter(
    (t) =>
      t.type !== 'audio' &&
      !t.muted &&
      t.visible !== false &&
      (!anyVideoSolo || Boolean(t.solo)),
  );

  const activeVisualLayers: {
    clip: Clip;
    sourceClip: Clip;
    media?: MediaManifestItem;
    localOffset: number;
    clipLocalTime: number;
  }[] = [];

  for (const track of [...visibleVideoTracks].reverse()) {
    const found = project.clips.find(
      (c) =>
        c.trackId === track.id &&
        currentTime >= c.startTime &&
        currentTime < c.startTime + c.duration,
    );
    if (!found) continue;

    let sourceClip = found;
    let localOffset = Math.max(0, currentTime - found.startTime + found.inPoint);
    if (found.isNestedSequence && found.nestedClips?.length) {
      const nestedTime = Math.max(0, currentTime - found.startTime + found.inPoint);
      const subClip = found.nestedClips.find(
        (sc) => nestedTime >= sc.startTime && nestedTime < sc.startTime + sc.duration,
      );
      if (subClip) {
        sourceClip = subClip;
        localOffset = nestedTime - subClip.startTime + subClip.inPoint;
      }
    }

    const media = project.mediaManifest.find((m) => m.id === sourceClip.mediaId);
    activeVisualLayers.push({
      clip: found,
      sourceClip,
      media,
      localOffset,
      clipLocalTime: Math.max(0, currentTime - found.startTime),
    });
  }

  // Resolve ALL active audio clips across unmuted/soloed audio tracks (Multi-Song Timeline)
  const activeAudioTracks = project.tracks.filter(
    (t) => t.type === 'audio' && !t.muted && (!anyAudioSolo || Boolean(t.solo)),
  );
  const activeAudioEntries: { clip: Clip; track: Track; media?: MediaManifestItem }[] = [];
  for (const track of activeAudioTracks) {
    const found = project.clips.find(
      (c) =>
        c.trackId === track.id &&
        currentTime >= c.startTime &&
        currentTime < c.startTime + c.duration,
    );
    if (found) {
      activeAudioEntries.push({
        clip: found,
        track,
        media: project.mediaManifest.find((m) => m.id === found.mediaId),
      });
    }
  }

  const isDialogueActive = activeAudioEntries.some((entry) => entry.track.isDuckingSource);

  // Active Lyric / Subtitle Cue at playhead
  const activeLyric = project.markers.find(
    (m) =>
      m.kind === 'lyric' &&
      currentTime >= m.time &&
      currentTime <= (m.endTime ?? m.time + 2.5),
  );

  // Compute live combined audio meter level during playback
  useEffect(() => {
    if (!isPlaying || activeAudioEntries.length === 0) {
      setMeterLevel(0);
      return;
    }
    let total = 0;
    for (const entry of activeAudioEntries) {
      const peaks = entry.media?.waveformPeaks;
      const cfg = entry.clip.audio || DEFAULT_CLIP_AUDIO;
      const clipLocal = Math.max(0, currentTime - entry.clip.startTime);
      const fadeMult = computeFadeGain(clipLocal, entry.clip.duration, cfg);
      const duckMult = cfg.duckingEnabled && isDialogueActive ? 0.25 : 1;
      const gainMult = Math.pow(10, (cfg.gainDb || 0) / 20);
      if (peaks?.length && entry.media) {
        const localSrc = clipLocal + entry.clip.inPoint;
        const ratio = Math.min(0.99, localSrc / Math.max(1, entry.media.durationSec));
        const idx = Math.floor(ratio * peaks.length);
        total += (peaks[idx] || 0.35) * fadeMult * duckMult * gainMult;
      } else {
        total += 0.35 * fadeMult * duckMult;
      }
    }
    setMeterLevel(Math.min(100, Math.round(total * 100)));
  }, [currentTime, isPlaying, activeAudioEntries, isDialogueActive]);

  const aspectRatio = `${project.settings.width} / ${project.settings.height}`;
  const frameStep = 1 / (project.settings.fps || 60);

  const handleFullscreen = () => {
    if (stageContainerRef.current?.requestFullscreen) {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else {
        stageContainerRef.current.requestFullscreen().catch(() => {});
      }
    }
  };

  const renderLyricOverlay = () => {
    if (!activeLyric) return null;
    const text = activeLyric.commentText || activeLyric.label;
    const end = activeLyric.endTime ?? activeLyric.time + 2.5;
    const progress = Math.max(
      0,
      Math.min(1, (currentTime - activeLyric.time) / Math.max(0.2, end - activeLyric.time)),
    );
    const words = text.split(/\s+/).filter(Boolean);
    const highlightedCount = activeLyric.karaoke
      ? Math.ceil(progress * words.length)
      : words.length;

    return (
      <div className="absolute inset-x-4 bottom-4 z-40 flex justify-center pointer-events-none">
        <div className="px-3.5 py-1.5 bg-black/75 border border-white/10 rounded-lg text-center max-w-[90%] shadow-lg">
          <p className="text-xs sm:text-sm font-semibold tracking-wide leading-snug">
            {words.map((w, idx) => (
              <span
                key={`${w}-${idx}`}
                className={
                  activeLyric.karaoke && idx < highlightedCount
                    ? 'text-rose-400 transition-colors'
                    : 'text-white'
                }
              >
                {w}
                {idx < words.length - 1 ? ' ' : ''}
              </span>
            ))}
          </p>
        </div>
      </div>
    );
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
            {project.bpm ? ` · ${project.bpm} BPM` : ''}
          </span>
          {playbackRate !== 1 && isPlaying && (
            <span className="text-[11px] font-mono tabular-nums text-rose-400 whitespace-nowrap">
              {playbackRate}×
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
            {activeVisualLayers.length === 0 ? (
              <div className="text-center px-6 space-y-1.5 select-none">
                <Film className="w-6 h-6 text-slate-600 mx-auto" />
                <div className="text-xs text-slate-500">
                  {project.clips.length === 0
                    ? 'Add media from the bin to the timeline to preview frames'
                    : 'No active video clip at playhead'}
                </div>
              </div>
            ) : (
              activeVisualLayers.map((layer, idx) => (
                <VisualLayer
                  key={layer.clip.id}
                  clip={layer.clip}
                  sourceClip={layer.sourceClip}
                  media={layer.media}
                  localOffset={layer.localOffset}
                  clipLocalTime={layer.clipLocalTime}
                  isPlaying={isPlaying}
                  playbackRate={playbackRate}
                  useProxies={useProxies}
                  beatGrid={beatGrid}
                  currentTime={currentTime}
                  zIndex={idx + 1}
                />
              ))
            )}

            {renderLyricOverlay()}

            {showGridGuides && (
              <div className="absolute inset-0 z-50 pointer-events-none">
                <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/15" />
                <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/15" />
                <div className="absolute top-1/3 left-0 right-0 h-px bg-white/15" />
                <div className="absolute top-2/3 left-0 right-0 h-px bg-white/15" />
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 border border-white/30 rounded-full" />
              </div>
            )}

            {showSafeMargins && (
              <div className="absolute inset-0 z-50 pointer-events-none">
                <div className="absolute inset-[5%] border border-dashed border-white/25" />
                <div className="absolute inset-[10%] border border-dashed border-rose-400/35" />
              </div>
            )}

            {/* Multi-Song & Dialogue Audio Mixer */}
            {activeAudioEntries.map((entry) => (
              <AudioLayerPlayer
                key={entry.clip.id}
                clip={entry.clip}
                media={entry.media}
                currentTime={currentTime}
                isPlaying={isPlaying}
                playbackRate={playbackRate}
                isDialogueActive={isDialogueActive}
                sharedAudioCtxRef={sharedAudioCtxRef}
              />
            ))}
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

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
import {
  COLOR_LUT_DEFINITIONS,
  computeColorFilterCss,
  computeEffectsFilterCss,
  DEFAULT_CLIP_EFFECTS,
} from '../lib/fxColorEngine';
import { getMediaBlob, getSequenceFrameBlob } from '../lib/storage';
import {
  computeEffectiveSourceTime,
  computeMaskClipPath,
  DEFAULT_CLIP_AUDIO,
  DEFAULT_CLIP_TRANSFORM,
  evaluateKeyframeTrack,
} from '../lib/transformEngine';
import type {
  AmvProject,
  Clip,
  ClipEffects,
  ClipTextOverlay,
  MediaManifestItem,
  Track,
} from '../types/amv';

interface ProgramMonitorProps {
  project: AmvProject;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  useProxies: boolean;
  lowRam?: boolean;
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

function renderEffectOverlays(
  fx: ClipEffects,
  currentTime: number,
  colorGrade?: Clip['colorGrade'],
  simplifyEffects = false,
) {
  const mix = (fx.effectMix ?? 100) / 100;
  const lut = colorGrade ? COLOR_LUT_DEFINITIONS[colorGrade.lutPreset || 'none'] : null;

  return (
    <>
      {/* Color LUT Tint Overlay */}
      {lut && lut.tintOpacity > 0 && (
        <div
          style={{
            background: lut.tintOverlay,
            mixBlendMode: lut.tintBlend,
            opacity: lut.tintOpacity,
          }}
          className="absolute inset-0 pointer-events-none"
        />
      )}

      {/* Split Toning Shadows / Highlights Tint */}
      {colorGrade && colorGrade.splitToneMix > 0 && (
        <div
          style={{
            background: `linear-gradient(180deg, ${colorGrade.highlightTintColor}, ${colorGrade.shadowTintColor})`,
            mixBlendMode: 'soft-light',
            opacity: (colorGrade.splitToneMix / 100) * 0.75,
          }}
          className="absolute inset-0 pointer-events-none"
        />
      )}

      {/* Anamorphic Lens Flare */}
      {fx.lensFlare > 0 && mix > 0 && (
        <div
          style={{ opacity: (fx.lensFlare / 100) * mix * 0.85 }}
          className="absolute inset-0 pointer-events-none overflow-hidden"
        >
          <div
            style={{
              background:
                'radial-gradient(circle at 28% 32%, rgba(255,244,214,0.85) 0%, rgba(56,189,248,0.28) 28%, transparent 62%)',
              mixBlendMode: 'screen',
            }}
            className="w-full h-full"
          />
          <div
            style={{
              top: '31%',
              background:
                'linear-gradient(90deg, transparent 0%, rgba(56,189,248,0.7) 30%, rgba(255,255,255,0.9) 50%, rgba(244,63,94,0.5) 70%, transparent 100%)',
              mixBlendMode: 'screen',
            }}
            className="absolute inset-x-0 h-1.5 blur-[2px]"
          />
        </div>
      )}

      {/* Anime Speed Lines */}
      {fx.speedLines > 0 && mix > 0 && (
        <svg
          viewBox="0 0 200 112"
          preserveAspectRatio="none"
          style={{ opacity: (fx.speedLines / 100) * mix * 0.75 }}
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {Array.from({ length: simplifyEffects ? 12 : 24 }, (_, idx) => {
            const count = simplifyEffects ? 12 : 24;
            const angle = ((idx / count) * Math.PI * 2) + (Math.floor(currentTime * 12) % 3) * 0.08;
            const x1 = 100 + Math.cos(angle) * 52;
            const y1 = 56 + Math.sin(angle) * 32;
            const x2 = 100 + Math.cos(angle) * 120;
            const y2 = 56 + Math.sin(angle) * 80;
            return (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="rgba(255,255,255,0.85)"
                strokeWidth={idx % 3 === 0 ? '1.6' : '0.8'}
              />
            );
          })}
        </svg>
      )}

      {/* Manga Screentone / Halftone */}
      {fx.mangaHalftone > 0 && mix > 0 && (
        <div
          style={{
            opacity: (fx.mangaHalftone / 100) * mix * 0.45,
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.85) 1px, transparent 1px)',
            backgroundSize: '6px 6px',
            mixBlendMode: 'overlay',
          }}
          className="absolute inset-0 pointer-events-none"
        />
      )}

      {/* VHS Scanlines & Tracking Bar */}
      {fx.vhsRetro > 0 && mix > 0 && (
        <div
          style={{
            opacity: (fx.vhsRetro / 100) * mix * 0.65,
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(0,0,0,0.45) 0px, rgba(0,0,0,0.45) 1px, transparent 1px, transparent 3px)',
          }}
          className="absolute inset-0 pointer-events-none"
        >
          <div
            style={{ top: `${((currentTime * 35) % 95).toFixed(1)}%` }}
            className="absolute inset-x-0 h-2 bg-white/15 blur-[1px]"
          />
        </div>
      )}

      {/* Digital Glitch Slices */}
      {fx.glitch > 0 && mix > 0 && (
        <div
          style={{ opacity: (fx.glitch / 100) * mix * 0.7 }}
          className="absolute inset-0 pointer-events-none overflow-hidden"
        >
          <div
            style={{
              top: `${((currentTime * 190) % 75).toFixed(0)}%`,
              transform: `translateX(${Math.sin(currentTime * 80) * 14}px)`,
            }}
            className="absolute inset-x-0 h-3 bg-cyan-400/25 mix-blend-screen"
          />
          <div
            style={{
              top: `${((currentTime * 130 + 35) % 85).toFixed(0)}%`,
              transform: `translateX(${Math.cos(currentTime * 95) * -14}px)`,
            }}
            className="absolute inset-x-0 h-2 bg-rose-500/30 mix-blend-screen"
          />
        </div>
      )}

      {/* Film Grain */}
      {fx.filmGrain > 0 && mix > 0 && (
        <div
          style={{
            opacity: (fx.filmGrain / 100) * mix * 0.3,
            backgroundImage:
              'radial-gradient(rgba(255,255,255,0.4) 0.7px, transparent 0.7px), radial-gradient(rgba(0,0,0,0.4) 0.7px, transparent 0.7px)',
            backgroundSize: '4px 4px',
            backgroundPosition: `${Math.round(currentTime * 137) % 12}px ${Math.round(currentTime * 91) % 12}px`,
          }}
          className="absolute inset-0 pointer-events-none"
        />
      )}

      {/* Particle System (Sakura, Embers, Snow, Sparkle) */}
      {fx.particles && fx.particles !== 'none' && mix > 0 && (
        <div
          style={{ opacity: mix }}
          className="absolute inset-0 pointer-events-none overflow-hidden"
        >
          {Array.from({ length: simplifyEffects ? 6 : 14 }, (_, i) => {
            const xPct = (i * 7.3 + Math.sin(currentTime * 1.4 + i) * 6 + currentTime * 4) % 100;
            const yRaw =
              fx.particles === 'embers'
                ? 100 - ((currentTime * 22 + i * 13) % 110)
                : (currentTime * 18 + i * 11) % 110;
            const color =
              fx.particles === 'sakura'
                ? '#FDA4AF'
                : fx.particles === 'embers'
                  ? '#FB923C'
                  : fx.particles === 'sparkle'
                    ? '#FDE047'
                    : '#F8FAFC';
            const size = fx.particles === 'sakura' ? 6 : fx.particles === 'sparkle' ? 5 : 4;
            return (
              <div
                key={i}
                style={{
                  left: `${Math.max(0, Math.min(98, xPct))}%`,
                  top: `${yRaw}%`,
                  width: `${size}px`,
                  height: fx.particles === 'sakura' ? `${size * 0.65}px` : `${size}px`,
                  backgroundColor: color,
                  transform: `rotate(${Math.round(currentTime * 90 + i * 40)}deg)`,
                }}
                className="absolute rounded-full blur-[0.3px] opacity-85"
              />
            );
          })}
        </div>
      )}

      {/* Cinematic Vignette */}
      {fx.vignette > 0 && mix > 0 && (
        <div
          style={{
            opacity: (fx.vignette / 100) * mix,
            background:
              'radial-gradient(circle, transparent 42%, rgba(0,0,0,0.88) 100%)',
          }}
          className="absolute inset-0 pointer-events-none"
        />
      )}
    </>
  );
}

function TextOverlayLayer({
  overlay,
  clipLocalTime,
  clipDuration,
  meterLevel,
  currentTime,
  zIndex,
}: {
  overlay: ClipTextOverlay;
  clipLocalTime: number;
  clipDuration: number;
  meterLevel: number;
  currentTime: number;
  zIndex: number;
}) {
  const animProgress = Math.max(0, Math.min(1, clipLocalTime / 0.35));
  let animOpacity = 1;
  let animTransform = '';
  let displayText = overlay.text;

  if (overlay.animation === 'fade') {
    animOpacity = animProgress;
  } else if (overlay.animation === 'slide-up') {
    animOpacity = animProgress;
    animTransform = `translateY(${((1 - animProgress) * 28).toFixed(1)}px)`;
  } else if (overlay.animation === 'kinetic-pop') {
    const scalePop = animProgress < 0.7 ? 0.5 + (animProgress / 0.7) * 0.62 : 1.12 - ((animProgress - 0.7) / 0.3) * 0.12;
    animTransform = `scale(${scalePop.toFixed(3)})`;
  } else if (overlay.animation === 'typewriter') {
    const charCount = Math.max(
      1,
      Math.round((clipLocalTime / Math.max(0.4, clipDuration * 0.6)) * overlay.text.length),
    );
    displayText = overlay.text.slice(0, charCount);
  } else if (overlay.animation === 'glitch-reveal' && clipLocalTime < 0.35) {
    animTransform = `translateX(${(Math.sin(currentTime * 120) * 8).toFixed(1)}px)`;
  }

  // Scale font size nicely for monitor container (~45% of 1080p scale)
  const scaledPx = Math.max(12, Math.round(overlay.fontSize * 0.45));

  if (overlay.kind === 'progress-bar') {
    const pct = Math.max(0, Math.min(100, (clipLocalTime / Math.max(0.1, clipDuration)) * 100));
    return (
      <div
        style={{ zIndex, opacity: animOpacity }}
        className="absolute inset-x-6 bottom-6 pointer-events-none space-y-1"
      >
        <div className="flex justify-between text-[10px] font-mono uppercase tracking-wider text-white">
          <span>{displayText}</span>
          <span>{Math.round(pct)}%</span>
        </div>
        <div className="h-2 bg-black/60 border border-white/20 rounded-full overflow-hidden">
          <div
            style={{ width: `${pct}%`, backgroundColor: overlay.accentColor }}
            className="h-full transition-all duration-75"
          />
        </div>
      </div>
    );
  }

  if (overlay.kind === 'audio-spectrum') {
    const bars = 18;
    const baseLevel = Math.max(18, meterLevel);
    return (
      <div
        style={{ zIndex, opacity: animOpacity }}
        className="absolute inset-x-8 bottom-5 h-12 flex items-end justify-center gap-1 pointer-events-none"
      >
        {Array.from({ length: bars }, (_, idx) => {
          const wave = Math.abs(Math.sin(currentTime * 10 + idx * 0.65));
          const hPct = Math.max(12, Math.min(100, baseLevel * (0.4 + wave * 0.75)));
          return (
            <div
              key={idx}
              style={{ height: `${hPct}%`, backgroundColor: overlay.accentColor }}
              className="flex-1 max-w-2 rounded-t-xs opacity-90"
            />
          );
        })}
      </div>
    );
  }

  if (overlay.kind === 'manga-panel') {
    return (
      <div
        style={{ zIndex, opacity: animOpacity, transform: animTransform }}
        className="absolute inset-4 border-4 border-white shadow-2xl pointer-events-none flex items-end justify-start p-3"
      >
        <div
          style={{ backgroundColor: overlay.accentColor, fontFamily: overlay.fontFamily }}
          className="px-2.5 py-1 text-xs font-extrabold tracking-widest text-white uppercase"
        >
          {displayText}
        </div>
      </div>
    );
  }

  if (overlay.kind === 'manga-bubble') {
    return (
      <div
        style={{ zIndex, opacity: animOpacity, transform: animTransform }}
        className="absolute inset-0 flex items-center justify-center pointer-events-none p-6"
      >
        <div className="relative bg-white text-black px-5 py-3 rounded-[28px] border-[3px] border-black shadow-xl max-w-[70%]">
          <span
            style={{
              fontFamily: overlay.fontFamily,
              fontSize: `${Math.min(34, scaledPx)}px`,
              fontWeight: overlay.fontWeight,
              fontStyle: overlay.italic ? 'italic' : 'normal',
            }}
            className="block leading-tight text-center"
          >
            {displayText}
          </span>
          <div className="absolute -bottom-3 left-8 w-5 h-5 bg-white border-r-[3px] border-b-[3px] border-black rotate-45" />
        </div>
      </div>
    );
  }

  if (overlay.kind === 'arrow-callout') {
    return (
      <div
        style={{ zIndex, opacity: animOpacity, transform: animTransform }}
        className="absolute inset-0 flex items-center justify-center pointer-events-none"
      >
        <div
          style={{ borderColor: overlay.accentColor }}
          className="flex items-center gap-2 px-3 py-1.5 bg-black/80 border-2 rounded-lg"
        >
          <span style={{ color: overlay.accentColor }} className="text-base font-black">
            ➜
          </span>
          <span
            style={{
              fontFamily: overlay.fontFamily,
              color: overlay.textColor,
              fontSize: `${Math.min(28, scaledPx)}px`,
              fontWeight: overlay.fontWeight,
            }}
          >
            {displayText}
          </span>
        </div>
      </div>
    );
  }

  // 'text' or 'sfx-sticker'
  const isSfx = overlay.kind === 'sfx-sticker';
  const alignClass =
    overlay.align === 'left'
      ? 'justify-start text-left'
      : overlay.align === 'right'
        ? 'justify-end text-right'
        : 'justify-center text-center';

  return (
    <div
      style={{ zIndex }}
      className={`absolute inset-0 flex items-center px-6 pointer-events-none ${alignClass}`}
    >
      <div
        style={{
          opacity: animOpacity,
          transform: `${animTransform} ${isSfx ? 'rotate(-8deg)' : ''}`,
          backgroundColor: overlay.bgEnabled ? overlay.bgColor : 'transparent',
          padding: overlay.bgEnabled ? '6px 14px' : undefined,
          borderRadius: overlay.bgEnabled ? '8px' : undefined,
        }}
      >
        <span
          style={{
            fontFamily: overlay.fontFamily,
            fontSize: `${scaledPx}px`,
            fontWeight: overlay.fontWeight,
            fontStyle: overlay.italic ? 'italic' : 'normal',
            color: overlay.textColor,
            letterSpacing: `${overlay.letterSpacing}px`,
            WebkitTextStroke:
              overlay.strokeWidth > 0
                ? `${Math.max(0.5, overlay.strokeWidth * 0.45)}px ${overlay.strokeColor}`
                : undefined,
            textShadow:
              overlay.shadowBlur > 0
                ? `0 2px ${overlay.shadowBlur}px rgba(0,0,0,0.85)${isSfx ? `, 3px 3px 0 ${overlay.accentColor}` : ''}`
                : undefined,
          }}
          className="leading-none select-none inline-block"
        >
          {displayText}
        </span>
      </div>
    </div>
  );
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
  lowRam?: boolean;
  beatGrid: BeatGridPoint[];
  currentTime: number;
  meterLevel: number;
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
  lowRam = false,
  beatGrid,
  currentTime,
  meterLevel,
  zIndex,
}: VisualLayerProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [seqFrameUrl, setSeqFrameUrl] = useState<string | null>(null);
  const [decodeWarning, setDecodeWarning] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const keyCanvasRef = useRef<HTMLCanvasElement>(null);
  const seqCacheRef = useRef<Map<number, string>>(new Map());

  const tr = clip.transform || DEFAULT_CLIP_TRANSFORM;
  const fx = clip.effects || DEFAULT_CLIP_EFFECTS;
  const kf = clip.keyframes;

  // Load media blob if not a pure text/overlay clip or image-sequence
  useEffect(() => {
    if (clip.textOverlay) return;
    let cancelled = false;
    const toRevoke: string[] = [];

    async function load() {
      setDecodeWarning(null);
      if (!media || media.needsRelink || media.kind === 'image-sequence') {
        setObjectUrl(null);
        return;
      }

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
    const vidEl = videoRef.current;
    return () => {
      cancelled = true;
      if (vidEl) {
        try {
          vidEl.pause();
          vidEl.removeAttribute('src');
          vidEl.load();
        } catch {
          // ignore cleanup
        }
      }
      toRevoke.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [clip.textOverlay, media?.id, media?.kind, media?.needsRelink, media?.proxyStatus, useProxies]);

  const { sourceTime, instantSpeed } = computeEffectiveSourceTime(
    sourceClip,
    localOffset,
    media?.durationSec || sourceClip.duration,
  );

  // Stream image-sequence frames with a bounded LRU window (never allocate all 300+ Blob URLs at once)
  const seqCount = media?.sequenceCount || 0;
  const seqFps = media?.sequenceFps || 24;
  const targetSeqIdx =
    media?.kind === 'image-sequence' && seqCount > 0
      ? Math.floor(sourceTime * seqFps) % seqCount
      : -1;

  useEffect(() => {
    const cache = seqCacheRef.current;
    return () => {
      for (const url of cache.values()) {
        URL.revokeObjectURL(url);
      }
      cache.clear();
    };
  }, [media?.id]);

  useEffect(() => {
    if (media?.kind !== 'image-sequence' || !media?.id || targetSeqIdx < 0) {
      setSeqFrameUrl(null);
      return;
    }

    const cache = seqCacheRef.current;
    const cached = cache.get(targetSeqIdx);
    if (cached) {
      // Refresh LRU position
      cache.delete(targetSeqIdx);
      cache.set(targetSeqIdx, cached);
      setSeqFrameUrl(cached);
      return;
    }

    let cancelled = false;
    const maxCache = lowRam ? 4 : 8;

    getSequenceFrameBlob(media.id, targetSeqIdx).then((blob) => {
      if (cancelled || !blob) return;
      if (cache.size >= maxCache) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) {
          const oldUrl = cache.get(oldestKey);
          if (oldUrl) URL.revokeObjectURL(oldUrl);
          cache.delete(oldestKey);
        }
      }
      const url = URL.createObjectURL(blob);
      cache.set(targetSeqIdx, url);
      setSeqFrameUrl(url);
    });

    return () => {
      cancelled = true;
    };
  }, [media?.id, media?.kind, targetSeqIdx, lowRam]);

  // Sync video playback with speed, reverse, and freeze frame
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || clip.textOverlay || media?.kind !== 'video' || !objectUrl) return;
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
  }, [clip.textOverlay, sourceTime, isPlaying, playbackRate, instantSpeed, tr.reversed, tr.freezeFrame, media?.kind, objectUrl]);

  // Real-time Chroma Key / Luma Key canvas processor (throttled & decoupled from currentTime)
  const keyingActive = !clip.textOverlay && Boolean(tr.chromaKeyEnabled || tr.lumaKeyEnabled);
  useEffect(() => {
    if (!keyingActive) return;
    let raf = 0;
    let lastDraw = 0;
    const minIntervalMs = lowRam ? 66 : 33; // 15fps in 4GB Eco mode, 30fps standard
    const canvas = keyCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    const [kr, kg, kb] = hexToRgb(tr.chromaKeyColor || '#00FF00');
    const tol = tr.chromaKeyTolerance ?? 42;
    const lumaCutoff = tr.lumaKeyThreshold ?? 24;

    const renderKeyFrame = (now = 0) => {
      if (now === 0 || now - lastDraw >= minIntervalMs) {
        lastDraw = now;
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
      }
      if (isPlaying || media?.kind === 'video') {
        raf = requestAnimationFrame(renderKeyFrame);
      }
    };

    renderKeyFrame(0);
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
    lowRam,
  ]);

  if (clip.textOverlay) {
    return (
      <TextOverlayLayer
        overlay={clip.textOverlay}
        clipLocalTime={clipLocalTime}
        clipDuration={clip.duration}
        meterLevel={meterLevel}
        currentTime={currentTime}
        zIndex={zIndex}
      />
    );
  }

  // Evaluate keyframes
  let x = evaluateKeyframeTrack(kf?.x, clipLocalTime, tr.x);
  let y = evaluateKeyframeTrack(kf?.y, clipLocalTime, tr.y);
  let scale = evaluateKeyframeTrack(kf?.scale, clipLocalTime, tr.scale);
  const rotation = evaluateKeyframeTrack(kf?.rotation, clipLocalTime, tr.rotation);
  let opacity = evaluateKeyframeTrack(kf?.opacity, clipLocalTime, tr.opacity) / 100;
  const maskProg = evaluateKeyframeTrack(kf?.maskProgress, clipLocalTime, tr.maskProgress ?? 100);

  const fxMix = (fx.effectMix ?? 100) / 100;

  // Camera shake effect
  if (fx.cameraShake > 0 && fxMix > 0) {
    const amp = (fx.cameraShake / 100) * fxMix * 3.5;
    x += Math.sin(currentTime * 47) * amp;
    y += Math.cos(currentTime * 39) * amp;
  }

  // Beat Pulse FX or Zoom Pulse effect
  let beatFlashAmt = 0;
  if ((tr.beatPulseEnabled || fx.zoomPulse > 0) && beatGrid.length > 0) {
    const nearest = findNearestBeatTime(currentTime, beatGrid);
    if (nearest !== null) {
      const d = Math.abs(currentTime - nearest);
      if (d < 0.16) {
        const strength = 1 - d / 0.16;
        const zoomStrength = tr.beatPulseEnabled
          ? 0.08
          : ((fx.zoomPulse / 100) * fxMix * 0.14);
        scale *= 1 + strength * zoomStrength;
        beatFlashAmt = tr.beatPulseEnabled ? strength * 0.25 : 0;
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
  const colorCss = computeColorFilterCss(clip.colorGrade);
  const fxCss = computeEffectsFilterCss(fx);
  if (colorCss) filterParts.push(colorCss);
  if (fxCss) filterParts.push(fxCss);
  if (beatFlashAmt > 0) filterParts.push(`brightness(${(1 + beatFlashAmt).toFixed(2)})`);
  if ((tr.sharpen || 0) > 0) filterParts.push(`contrast(${(1 + (tr.sharpen || 0) * 0.003).toFixed(2)})`);
  if ((tr.denoise || 0) > 0) filterParts.push(`blur(${((tr.denoise || 0) * 0.012).toFixed(2)}px)`);
  if (tr.frameInterpMode === 'optical-flow' && isPlaying) filterParts.push('saturate(1.04)');

  const currentSeqFrameUrl = media?.kind === 'image-sequence' ? seqFrameUrl : null;

  const objectFitClass =
    tr.fitMode === 'cover' ? 'object-cover' : tr.fitMode === 'fill' ? 'object-fill' : 'object-contain';

  const keyCanvasW = lowRam ? 240 : 480;
  const keyCanvasH = lowRam ? 135 : 270;

  if (tr.isAdjustmentLayer) {
    return (
      <div
        style={{
          zIndex,
          opacity,
          mixBlendMode: tr.blendMode || 'normal',
          clipPath,
          transform: `translate(${x}%, ${y}%) scale(${scaleX}, ${scaleY}) rotate(${rotation}deg)`,
          transformOrigin: `${tr.anchorX}% ${tr.anchorY}%`,
          backdropFilter: lowRam && isPlaying ? undefined : filterParts.join(' ') || undefined,
        }}
        className="absolute inset-0 pointer-events-none"
      >
        {renderEffectOverlays(fx, currentTime, clip.colorGrade, lowRam)}
      </div>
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
            preload="metadata"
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
              width={keyCanvasW}
              height={keyCanvasH}
              className={`absolute inset-0 w-full h-full ${objectFitClass}`}
            />
          )}
          {decodeWarning && (
            <div className="absolute inset-0 bg-black/80 flex items-center justify-center p-6 text-center">
              <div className="max-w-sm space-y-1.5">
                <AlertTriangle className="w-5 h-5 text-amber-400 mx-auto" />
                <div className="text-xs font-medium text-white">{media.name}</div>
                <p className="text-[11px] text-zinc-300">{decodeWarning}</p>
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
              width={keyCanvasW}
              height={keyCanvasH}
              className={`absolute inset-0 w-full h-full ${objectFitClass}`}
            />
          )}
        </>
      ) : null}

      {renderEffectOverlays(fx, currentTime, clip.colorGrade, lowRam)}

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
    source: MediaElementAudioSourceNode;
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
    const audEl = audioRef.current;
    return () => {
      cancelled = true;
      if (audEl) {
        try {
          audEl.pause();
          audEl.removeAttribute('src');
          audEl.load();
        } catch {
          // ignore
        }
      }
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [media?.id, media?.needsRelink]);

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

      dspNodesRef.current = { source, gain, lowEq, midEq, highEq, noiseFilter, compressor, panner };
    } catch {
      // Fallback to native audio
    }

    return () => {
      const nodes = dspNodesRef.current;
      if (nodes) {
        try {
          nodes.source.disconnect();
          nodes.gain.disconnect();
          nodes.lowEq.disconnect();
          nodes.midEq.disconnect();
          nodes.highEq.disconnect();
          nodes.noiseFilter.disconnect();
          nodes.compressor.disconnect();
          nodes.panner.disconnect();
        } catch {
          // ignore
        }
        dspNodesRef.current = null;
      }
    };
  }, [audioUrl, sharedAudioCtxRef]);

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
  lowRam = false,
  onTogglePlay,
  onSeek,
  onToggleProxies,
}: ProgramMonitorProps) {
  const [showSafeMargins, setShowSafeMargins] = useState(false);
  const [showGridGuides, setShowGridGuides] = useState(false);
  const [meterLevel, setMeterLevel] = useState(0);

  const stageContainerRef = useRef<HTMLDivElement>(null);
  const sharedAudioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    return () => {
      if (sharedAudioCtxRef.current) {
        sharedAudioCtxRef.current.close().catch(() => {});
        sharedAudioCtxRef.current = null;
      }
    };
  }, []);

  const anyVideoSolo = project.tracks.some((t) => t.type !== 'audio' && t.solo);
  const anyAudioSolo = project.tracks.some((t) => t.type === 'audio' && t.solo);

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
    const matchingClips = project.clips.filter(
      (c) =>
        c.trackId === track.id &&
        currentTime >= c.startTime &&
        currentTime < c.startTime + c.duration,
    );
    for (const found of matchingClips) {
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
  }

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

  const activeLyric = project.markers.find(
    (m) =>
      m.kind === 'lyric' &&
      currentTime >= m.time &&
      currentTime <= (m.endTime ?? m.time + 2.5),
  );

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
                    ? 'text-blue-400 transition-colors'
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
      className="flex flex-col h-full bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-xl overflow-hidden"
    >
      {/* Monitor Header */}
      <div className="px-4 py-2 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#121317] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 whitespace-nowrap">
            Program Monitor
          </span>
          <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
            {project.settings.width}×{project.settings.height} · {project.settings.fps}fps
            {project.bpm ? ` · ${project.bpm} BPM` : ''}
          </span>
          {playbackRate !== 1 && isPlaying && (
            <span className="text-[11px] font-mono tabular-nums text-blue-600 dark:text-blue-400 whitespace-nowrap">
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
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                : 'bg-white dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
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
                ? 'bg-zinc-900 dark:bg-white/10 border-zinc-900 dark:border-white/25 text-white'
                : 'bg-white dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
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
                ? 'bg-zinc-900 dark:bg-white/10 border-zinc-900 dark:border-white/25 text-white'
                : 'bg-white dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleFullscreen}
            title="Fullscreen preview"
            className="p-1.5 rounded-md border bg-white dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
          >
            <Expand className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Canvas Viewport + Side Audio Meter (Keep stage dark for color/frame accuracy) */}
      <div className="flex-1 min-h-[200px] p-3 flex items-center justify-center gap-3 bg-zinc-950 overflow-hidden">
        <div className="flex-1 h-full flex items-center justify-center overflow-hidden">
          <div
            className="relative max-h-full max-w-full shadow-2xl border border-zinc-800 overflow-hidden flex items-center justify-center"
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
                <Film className="w-6 h-6 text-zinc-600 mx-auto" />
                <div className="text-xs text-zinc-400">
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
                  lowRam={lowRam}
                  beatGrid={beatGrid}
                  currentTime={currentTime}
                  meterLevel={meterLevel}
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
                <div className="absolute inset-[10%] border border-dashed border-blue-400/40" />
              </div>
            )}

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
          className="w-3.5 h-full max-h-56 bg-zinc-900 border border-zinc-800 rounded p-0.5 flex gap-0.5 shrink-0"
          title="Audio Output Meter (L / R)"
        >
          <div className="flex-1 bg-zinc-950 rounded-xs flex flex-col justify-end overflow-hidden">
            <div
              className={`w-full transition-all duration-75 ${
                meterLevel > 85 ? 'bg-red-500' : meterLevel > 65 ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
              style={{ height: `${meterLevel}%` }}
            />
          </div>
          <div className="flex-1 bg-zinc-950 rounded-xs flex flex-col justify-end overflow-hidden">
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
      <div className="px-4 py-2 border-t border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#121317] flex items-center justify-between gap-4">
        <div className="font-mono tabular-nums text-xs text-blue-600 dark:text-blue-400 font-medium">
          {formatTimecode(currentTime, project.settings.fps)}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSeek(0)}
            title="Jump to start"
            className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5 rounded-md transition-colors"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, currentTime - frameStep))}
            title="Step back 1 frame"
            className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5 rounded-md transition-colors"
          >
            <StepBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="inline-flex items-center justify-center w-8 h-8 bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-lg transition-colors"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.min(project.settings.durationSec, currentTime + frameStep))}
            title="Step forward 1 frame"
            className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5 rounded-md transition-colors"
          >
            <StepForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="font-mono tabular-nums text-xs text-zinc-500 dark:text-zinc-400">
          {formatTimecode(project.settings.durationSec, project.settings.fps)}
        </div>
      </div>
    </div>
  );
}

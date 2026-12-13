import { computeFadeGain } from './audioBeatEngine';
import {
  COLOR_LUT_DEFINITIONS,
  computeColorFilterCss,
  computeEffectsFilterCss,
  DEFAULT_CLIP_EFFECTS,
} from './fxColorEngine';
import { getMediaBlob } from './storage';
import {
  computeEffectiveSourceTime,
  DEFAULT_CLIP_AUDIO,
  DEFAULT_CLIP_TRANSFORM,
  evaluateKeyframeTrack,
} from './transformEngine';
import type { AmvProject, Clip, Marker } from '../types/amv';

export interface VideoExportOptions {
  width: number;
  height: number;
  fps: number;
  videoBitsPerSecond: number;
  container: 'webm' | 'mp4';
  startTime: number;
  endTime: number;
  maxVideoDecoders?: number;
}

function drawVisualClipToCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: Clip,
  sourceEl: HTMLVideoElement | HTMLImageElement | null,
  clipLocalTime: number,
  currentTime: number,
) {
  const tr = clip.transform || DEFAULT_CLIP_TRANSFORM;
  const fx = clip.effects || DEFAULT_CLIP_EFFECTS;
  const kf = clip.keyframes;

  const x = evaluateKeyframeTrack(kf?.x, clipLocalTime, tr.x);
  const y = evaluateKeyframeTrack(kf?.y, clipLocalTime, tr.y);
  const scale = evaluateKeyframeTrack(kf?.scale, clipLocalTime, tr.scale);
  const rotation = evaluateKeyframeTrack(kf?.rotation, clipLocalTime, tr.rotation);
  const opacity = evaluateKeyframeTrack(kf?.opacity, clipLocalTime, tr.opacity) / 100;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));

  const filterStr = [computeColorFilterCss(clip.colorGrade), computeEffectsFilterCss(fx)]
    .filter(Boolean)
    .join(' ');
  if (filterStr) ctx.filter = filterStr;

  ctx.translate((w * tr.anchorX) / 100 + (x / 100) * w, (h * tr.anchorY) / 100 + (y / 100) * h);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.scale(scale * (tr.flipH ? -1 : 1), scale * (tr.flipV ? -1 : 1));
  ctx.translate((-w * tr.anchorX) / 100, (-h * tr.anchorY) / 100);

  if (sourceEl) {
    const sw = sourceEl instanceof HTMLVideoElement ? sourceEl.videoWidth : sourceEl.naturalWidth;
    const sh = sourceEl instanceof HTMLVideoElement ? sourceEl.videoHeight : sourceEl.naturalHeight;
    if (sw > 0 && sh > 0) {
      let dw = w;
      let dh = h;
      let dx = 0;
      let dy = 0;
      if (tr.fitMode !== 'fill') {
        const mediaRatio = sw / sh;
        const canvasRatio = w / h;
        const useCover = tr.fitMode === 'cover';
        if ((mediaRatio > canvasRatio && !useCover) || (mediaRatio < canvasRatio && useCover)) {
          dw = w;
          dh = w / mediaRatio;
        } else {
          dh = h;
          dw = h * mediaRatio;
        }
        dx = (w - dw) / 2;
        dy = (h - dh) / 2;
      }
      ctx.drawImage(sourceEl, dx, dy, dw, dh);
    }
  }

  ctx.filter = 'none';
  // Apply LUT color tint wash if set
  const lut = clip.colorGrade ? COLOR_LUT_DEFINITIONS[clip.colorGrade.lutPreset || 'none'] : null;
  if (lut && lut.tintOpacity > 0) {
    ctx.globalAlpha = lut.tintOpacity * 0.45;
    ctx.fillStyle =
      clip.colorGrade?.lutPreset === 'crimson-noir'
        ? '#E11D48'
        : clip.colorGrade?.lutPreset === 'makoto-sky'
          ? '#38BDF8'
          : clip.colorGrade?.lutPreset === 'cyberpunk-neon'
            ? '#D946EF'
            : '#F59E0B';
    ctx.fillRect(0, 0, w, h);
  }

  // Vignette
  if (fx.vignette > 0) {
    ctx.globalAlpha = (fx.vignette / 100) * ((fx.effectMix ?? 100) / 100);
    const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.68);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.88)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // Text / SFX overlay
  if (clip.textOverlay) {
    const ov = clip.textOverlay;
    ctx.globalAlpha = 1;
    const fontPx = Math.round((ov.fontSize / 1080) * h);
    ctx.font = `${ov.italic ? 'italic ' : ''}${ov.fontWeight} ${fontPx}px "${ov.fontFamily}", sans-serif`;
    ctx.textAlign = ov.align;
    ctx.textBaseline = 'middle';
    const tx = ov.align === 'left' ? w * 0.08 : ov.align === 'right' ? w * 0.92 : w * 0.5;
    const ty = ov.kind === 'progress-bar' ? h * 0.88 : h * 0.5;
    if (ov.strokeWidth > 0) {
      ctx.lineWidth = ov.strokeWidth;
      ctx.strokeStyle = ov.strokeColor;
      ctx.strokeText(ov.text, tx, ty);
    }
    ctx.fillStyle = ov.textColor;
    ctx.fillText(ov.text, tx, ty);
  }

  ctx.restore();

  // Unused param lint guard for currentTime
  void currentTime;
}

function drawActiveLyricToCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  markers: Marker[],
  currentTime: number,
) {
  const active = markers.find(
    (m) => m.kind === 'lyric' && currentTime >= m.time && currentTime <= (m.endTime ?? m.time + 2.5),
  );
  if (!active) return;
  const text = active.commentText || active.label;
  ctx.save();
  const fontPx = Math.max(20, Math.round(h * 0.036));
  ctx.font = `600 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const metrics = ctx.measureText(text);
  const padX = 20;
  const boxW = Math.min(w * 0.9, metrics.width + padX * 2);
  const boxH = fontPx + 18;
  const bx = (w - boxW) / 2;
  const by = h - boxH - h * 0.05;
  ctx.fillStyle = 'rgba(0,0,0,0.72)';
  ctx.fillRect(bx, by, boxW, boxH);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(text, w / 2, by + boxH / 2);
  ctx.restore();
}

export async function captureFrameSnapshot(
  project: AmvProject,
  currentTime: number,
  format: 'png' | 'jpeg',
): Promise<Blob> {
  const w = project.settings.width || 1920;
  const h = project.settings.height || 1080;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create snapshot canvas.');

  ctx.fillStyle = project.settings.bgColor || '#090B10';
  ctx.fillRect(0, 0, w, h);

  const anyVideoSolo = project.tracks.some((t) => t.type !== 'audio' && t.solo);
  const visibleTracks = project.tracks.filter(
    (t) => t.type !== 'audio' && !t.muted && t.visible !== false && (!anyVideoSolo || Boolean(t.solo)),
  );

  for (const track of [...visibleTracks].reverse()) {
    const activeClips = project.clips.filter(
      (c) => c.trackId === track.id && currentTime >= c.startTime && currentTime < c.startTime + c.duration,
    );
    for (const clip of activeClips) {
      let el: HTMLVideoElement | HTMLImageElement | null = null;
      let createdVid: HTMLVideoElement | null = null;
      const objUrls: string[] = [];
      try {
        if (!clip.textOverlay) {
          const media = project.mediaManifest.find((m) => m.id === clip.mediaId);
          const blob = media && !media.needsRelink ? await getMediaBlob(media.id, 'orig') : null;
          if (blob && media?.kind === 'video') {
            const url = URL.createObjectURL(blob);
            objUrls.push(url);
            const vid = document.createElement('video');
            vid.muted = true;
            vid.preload = 'metadata';
            vid.src = url;
            createdVid = vid;
            await new Promise<void>((resolve) => {
              vid.onloadeddata = () => resolve();
              vid.onerror = () => resolve();
            });
            const localT = Math.max(0, currentTime - clip.startTime);
            const { sourceTime } = computeEffectiveSourceTime(clip, localT, media.durationSec || clip.duration);
            vid.currentTime = Math.max(0, Math.min(vid.duration || sourceTime, sourceTime));
            await new Promise<void>((resolve) => {
              vid.onseeked = () => resolve();
              setTimeout(resolve, 250);
            });
            el = vid;
          } else if (blob && media?.kind === 'image') {
            const url = URL.createObjectURL(blob);
            objUrls.push(url);
            const img = new Image();
            img.src = url;
            await new Promise<void>((resolve) => {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            });
            el = img;
          }
        }
        drawVisualClipToCanvas(ctx, w, h, clip, el, Math.max(0, currentTime - clip.startTime), currentTime);
      } finally {
        if (createdVid) {
          try {
            createdVid.pause();
            createdVid.removeAttribute('src');
            createdVid.load();
          } catch {
            // ignore
          }
        }
        objUrls.forEach((u) => URL.revokeObjectURL(u));
      }
    }
  }

  drawActiveLyricToCanvas(ctx, w, h, project.markers, currentTime);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode frame snapshot.'))),
      format === 'png' ? 'image/png' : 'image/jpeg',
      0.94,
    );
  });
}

function encodeWavFromAudioBuffer(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length * numChannels * 2;
  const wav = new ArrayBuffer(44 + length);
  const view = new DataView(wav);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, length, true);

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([wav], { type: 'audio/wav' });
}

export async function exportAudioMixdownWav(project: AmvProject): Promise<Blob> {
  const sampleRate = project.settings.audioSampleRate || 48000;
  const duration = Math.max(1, project.settings.durationSec);
  const offline = new OfflineAudioContext(2, Math.ceil(duration * sampleRate), sampleRate);

  const anyAudioSolo = project.tracks.some((t) => t.type === 'audio' && t.solo);
  const activeTracks = project.tracks.filter(
    (t) => t.type === 'audio' && !t.muted && (!anyAudioSolo || Boolean(t.solo)),
  );
  const trackIds = new Set(activeTracks.map((t) => t.id));
  const audioClips = project.clips.filter((c) => trackIds.has(c.trackId));

  const decodedCache = new Map<string, AudioBuffer>();

  for (const clip of audioClips) {
    try {
      let decoded = decodedCache.get(clip.mediaId);
      if (!decoded) {
        const blob = await getMediaBlob(clip.mediaId, 'orig');
        if (!blob) continue;
        decoded = await offline.decodeAudioData(await blob.arrayBuffer());
        decodedCache.set(clip.mediaId, decoded);
      }
      const src = offline.createBufferSource();
      src.buffer = decoded;
      const cfg = clip.audio || DEFAULT_CLIP_AUDIO;
      const gain = offline.createGain();
      const baseGain = Math.pow(10, (cfg.gainDb || 0) / 20);
      gain.gain.setValueAtTime(baseGain, clip.startTime);
      if (cfg.fadeInSec > 0) {
        gain.gain.setValueAtTime(0.001, clip.startTime);
        gain.gain.linearRampToValueAtTime(baseGain, clip.startTime + cfg.fadeInSec);
      }
      if (cfg.fadeOutSec > 0) {
        const outStart = Math.max(clip.startTime, clip.startTime + clip.duration - cfg.fadeOutSec);
        gain.gain.setValueAtTime(baseGain, outStart);
        gain.gain.linearRampToValueAtTime(0.001, clip.startTime + clip.duration);
      }
      const panner = offline.createStereoPanner();
      panner.pan.value = cfg.pan || 0;
      src.connect(gain).connect(panner).connect(offline.destination);
      src.start(clip.startTime, clip.inPoint, clip.duration);
    } catch {
      // Skip undecodable audio clip
    }
  }

  decodedCache.clear();
  const rendered = await offline.startRendering();
  return encodeWavFromAudioBuffer(rendered);
}

export function buildSubtitleExportString(markers: Marker[], format: 'srt' | 'vtt'): string {
  const cues = markers
    .filter((m) => m.kind === 'lyric')
    .sort((a, b) => a.time - b.time);

  const fmtTime = (sec: number, sep: ',' | '.') => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.round((sec % 1) * 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${sep}${String(ms).padStart(3, '0')}`;
  };

  if (format === 'vtt') {
    const lines = ['WEBVTT', ''];
    cues.forEach((c) => {
      const end = c.endTime ?? c.time + 2.5;
      lines.push(`${fmtTime(c.time, '.')} --> ${fmtTime(end, '.')}`);
      lines.push(c.commentText || c.label);
      lines.push('');
    });
    return lines.join('\n');
  }

  return cues
    .map((c, idx) => {
      const end = c.endTime ?? c.time + 2.5;
      return `${idx + 1}\n${fmtTime(c.time, ',')} --> ${fmtTime(end, ',')}\n${c.commentText || c.label}\n`;
    })
    .join('\n');
}

export async function renderProjectVideo(
  project: AmvProject,
  options: VideoExportOptions,
  onProgress: (pct: number) => void,
  signal: AbortSignal,
): Promise<{ blob: Blob; mimeType: string; extension: string }> {
  const canvas = document.createElement('canvas');
  canvas.width = options.width;
  canvas.height = options.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize 2D render canvas.');

  const anyVideoSolo = project.tracks.some((t) => t.type !== 'audio' && t.solo);
  const anyAudioSolo = project.tracks.some((t) => t.type === 'audio' && t.solo);
  const visibleTracks = project.tracks.filter(
    (t) => t.type !== 'audio' && !t.muted && t.visible !== false && (!anyVideoSolo || Boolean(t.solo)),
  );
  const audioTracks = project.tracks.filter(
    (t) => t.type === 'audio' && !t.muted && (!anyAudioSolo || Boolean(t.solo)),
  );

  // Bounded LRU pool of visual elements keyed by mediaId so 4GB RAM devices never open 40 decoders at once
  const maxPoolSize = Math.max(2, options.maxVideoDecoders ?? 4);
  const mediaPool = new Map<
    string,
    { el: HTMLVideoElement | HTMLImageElement; url: string; lastUsed: number }
  >();
  let poolTick = 0;

  const evictPoolItem = (mediaId: string) => {
    const entry = mediaPool.get(mediaId);
    if (!entry) return;
    if (entry.el instanceof HTMLVideoElement) {
      try {
        entry.el.pause();
        entry.el.removeAttribute('src');
        entry.el.load();
      } catch {
        // ignore
      }
    }
    URL.revokeObjectURL(entry.url);
    mediaPool.delete(mediaId);
  };

  const getVisualElement = async (
    mediaId: string,
  ): Promise<HTMLVideoElement | HTMLImageElement | null> => {
    const existing = mediaPool.get(mediaId);
    if (existing) {
      existing.lastUsed = ++poolTick;
      return existing.el;
    }

    const media = project.mediaManifest.find((m) => m.id === mediaId);
    if (!media || media.needsRelink) return null;

    if (mediaPool.size >= maxPoolSize) {
      let oldestKey: string | null = null;
      let oldestTick = Infinity;
      for (const [k, v] of mediaPool.entries()) {
        if (v.lastUsed < oldestTick) {
          oldestTick = v.lastUsed;
          oldestKey = k;
        }
      }
      if (oldestKey) evictPoolItem(oldestKey);
    }

    const blob = await getMediaBlob(media.id, 'orig');
    if (!blob) return null;
    const url = URL.createObjectURL(blob);

    if (media.kind === 'video') {
      const vid = document.createElement('video');
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'metadata';
      vid.src = url;
      await new Promise<void>((res) => {
        const t = setTimeout(res, 2500);
        vid.onloadeddata = () => {
          clearTimeout(t);
          res();
        };
        vid.onerror = () => {
          clearTimeout(t);
          res();
        };
      });
      mediaPool.set(mediaId, { el: vid, url, lastUsed: ++poolTick });
      return vid;
    }

    if (media.kind === 'image') {
      const img = new Image();
      img.src = url;
      await new Promise<void>((res) => {
        img.onload = () => res();
        img.onerror = () => res();
      });
      mediaPool.set(mediaId, { el: img, url, lastUsed: ++poolTick });
      return img;
    }

    URL.revokeObjectURL(url);
    return null;
  };

  // Setup Web Audio mix into MediaStreamDestination (deduplicate AudioBuffers by mediaId)
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();
  const audioTrackIds = new Set(audioTracks.map((t) => t.id));
  const audioClips = project.clips.filter((c) => audioTrackIds.has(c.trackId));

  const scheduledSources: AudioBufferSourceNode[] = [];
  const decodedAudioCache = new Map<string, AudioBuffer>();
  const renderStartCtxTime = audioCtx.currentTime + 0.05;

  for (const aClip of audioClips) {
    if (aClip.startTime + aClip.duration < options.startTime || aClip.startTime > options.endTime) {
      continue;
    }
    try {
      let decoded = decodedAudioCache.get(aClip.mediaId);
      if (!decoded) {
        const blob = await getMediaBlob(aClip.mediaId, 'orig');
        if (!blob) continue;
        decoded = await audioCtx.decodeAudioData(await blob.arrayBuffer());
        decodedAudioCache.set(aClip.mediaId, decoded);
      }
      const src = audioCtx.createBufferSource();
      src.buffer = decoded;
      const cfg = aClip.audio || DEFAULT_CLIP_AUDIO;
      const gain = audioCtx.createGain();
      const baseGain = Math.pow(10, (cfg.gainDb || 0) / 20);
      const startDelay = Math.max(0, aClip.startTime - options.startTime);
      const offsetIntoClip = Math.max(0, options.startTime - aClip.startTime);
      const playDur = Math.max(
        0.05,
        Math.min(
          aClip.duration - offsetIntoClip,
          options.endTime - Math.max(options.startTime, aClip.startTime),
        ),
      );

      const when = renderStartCtxTime + startDelay;
      gain.gain.setValueAtTime(
        baseGain * computeFadeGain(offsetIntoClip, aClip.duration, cfg),
        when,
      );
      if (cfg.fadeOutSec > 0) {
        const endWhen = when + playDur;
        gain.gain.linearRampToValueAtTime(0.001, endWhen);
      }

      const panner = audioCtx.createStereoPanner();
      panner.pan.value = cfg.pan || 0;
      src.connect(gain).connect(panner).connect(dest);
      src.start(when, aClip.inPoint + offsetIntoClip, playDur);
      scheduledSources.push(src);
    } catch {
      // ignore undecodable audio
    }
  }
  decodedAudioCache.clear();

  const stream = canvas.captureStream(options.fps);
  dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));

  const preferredMime =
    options.container === 'mp4' && MediaRecorder.isTypeSupported('video/mp4')
      ? 'video/mp4'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType: preferredMime,
    videoBitsPerSecond: options.videoBitsPerSecond,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  try {
    const totalDuration = Math.max(0.5, options.endTime - options.startTime);
    const frameIntervalMs = 1000 / Math.max(12, Math.min(60, options.fps));

    const finished = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: preferredMime }));
      recorder.onerror = () => reject(new Error('MediaRecorder encoding failed.'));
    });

    recorder.start(250);
    const wallStart = performance.now();

    while (true) {
      if (signal.aborted) {
        recorder.stop();
        throw new Error('Export cancelled.');
      }

      const elapsedSec = (performance.now() - wallStart) / 1000;
      const curTime = options.startTime + elapsedSec;
      if (curTime >= options.endTime) break;

      onProgress(Math.min(99, Math.round((elapsedSec / totalDuration) * 100)));

      ctx.fillStyle = project.settings.bgColor || '#090B10';
      ctx.fillRect(0, 0, options.width, options.height);

      for (const track of [...visibleTracks].reverse()) {
        const activeClips = project.clips.filter(
          (c) => c.trackId === track.id && curTime >= c.startTime && curTime < c.startTime + c.duration,
        );
        for (const clip of activeClips) {
          const el = clip.textOverlay ? null : await getVisualElement(clip.mediaId);
          if (el instanceof HTMLVideoElement) {
            const media = project.mediaManifest.find((m) => m.id === clip.mediaId);
            const localT = Math.max(0, curTime - clip.startTime);
            const { sourceTime } = computeEffectiveSourceTime(
              clip,
              localT,
              media?.durationSec || clip.duration,
            );
            if (Math.abs(el.currentTime - sourceTime) > 0.12) {
              el.currentTime = Math.max(0, Math.min(el.duration || sourceTime, sourceTime));
            }
          }
          drawVisualClipToCanvas(
            ctx,
            options.width,
            options.height,
            clip,
            el,
            Math.max(0, curTime - clip.startTime),
            curTime,
          );
        }
      }

      drawActiveLyricToCanvas(ctx, options.width, options.height, project.markers, curTime);
      await new Promise((r) => setTimeout(r, frameIntervalMs));
    }

    recorder.stop();
    const outBlob = await finished;
    onProgress(100);
    return {
      blob: outBlob,
      mimeType: preferredMime,
      extension: preferredMime.includes('mp4') ? 'mp4' : 'webm',
    };
  } finally {
    scheduledSources.forEach((s) => {
      try {
        s.stop();
      } catch {
        // ignore
      }
    });
    stream.getTracks().forEach((t) => t.stop());
    for (const mediaId of Array.from(mediaPool.keys())) {
      evictPoolItem(mediaId);
    }
    await audioCtx.close().catch(() => {});
  }
}

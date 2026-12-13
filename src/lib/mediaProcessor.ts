import type { MediaKind, MediaManifestItem } from '../types/amv';
import { getMediaBlob, saveFilmstripData, saveMediaBlob, saveSequenceBlobs } from './storage';
import { generateId } from './templates';

const VIDEO_EXTENSIONS = ['.mp4', '.mkv', '.webm', '.mov', '.m4v'];
const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.flac', '.ogg', '.aac', '.m4a'];
const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];

function getExt(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
}

export function detectMediaKind(file: File): MediaKind | null {
  const ext = getExt(file.name);
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('video/') || VIDEO_EXTENSIONS.includes(ext)) return 'video';
  if (mime.startsWith('audio/') || AUDIO_EXTENSIONS.includes(ext)) return 'audio';
  if (mime.startsWith('image/') || IMAGE_EXTENSIONS.includes(ext)) return 'image';
  return null;
}

export function getFormatLabel(file: File): string {
  const ext = getExt(file.name).replace('.', '').toUpperCase();
  if (ext) return ext;
  const parts = (file.type || '').split('/');
  return (parts[1] || 'RAW').toUpperCase();
}

export async function computeFileFingerprint(file: Blob, nameHint?: string): Promise<string> {
  try {
    const head = await file.slice(0, 4096).arrayBuffer();
    const tailStart = Math.max(0, file.size - 4096);
    const tail = await file.slice(tailStart, file.size).arrayBuffer();
    const combined = new Uint8Array(head.byteLength + tail.byteLength);
    combined.set(new Uint8Array(head), 0);
    combined.set(new Uint8Array(tail), head.byteLength);

    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const hashBuf = await crypto.subtle.digest('SHA-256', combined);
      const hex = Array.from(new Uint8Array(hashBuf))
        .slice(0, 8)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `${file.size}:${hex}`;
    }
  } catch {
    // Fallback
  }
  return `${file.size}:${nameHint || 'blob'}`;
}

async function extractVideoMetadataAndFilmstrip(blob: Blob): Promise<{
  durationSec: number;
  width?: number;
  height?: number;
  thumbnailDataUrl?: string;
  filmstripFrames: string[];
}> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let finished = false;
    const finish = (res: {
      durationSec: number;
      width?: number;
      height?: number;
      thumbnailDataUrl?: string;
      filmstripFrames: string[];
    }) => {
      if (finished) return;
      finished = true;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore cleanup error
      }
      URL.revokeObjectURL(url);
      resolve(res);
    };

    const timer = setTimeout(() => {
      finish({ durationSec: 5, filmstripFrames: [] });
    }, 6500);

    video.onloadedmetadata = async () => {
      const durationSec =
        Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
      const width = video.videoWidth || undefined;
      const height = video.videoHeight || undefined;

      const sampleRatios = [0.08, 0.25, 0.42, 0.6, 0.78, 0.92];
      const frames: string[] = [];
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 90;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        clearTimeout(timer);
        finish({ durationSec, width, height, filmstripFrames: [] });
        return;
      }

      for (const ratio of sampleRatios) {
        const targetTime = Math.max(0, Math.min(durationSec - 0.05, durationSec * ratio));
        await new Promise<void>((seekDone) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            try {
              ctx.drawImage(video, 0, 0, 160, 90);
              frames.push(canvas.toDataURL('image/jpeg', 0.48));
            } catch {
              // ignore draw failure
            }
            seekDone();
          };
          video.addEventListener('seeked', onSeeked);
          video.currentTime = targetTime;
        });
      }

      clearTimeout(timer);
      finish({
        durationSec,
        width,
        height,
        thumbnailDataUrl: frames[1] || frames[0],
        filmstripFrames: frames,
      });
    };

    video.onerror = () => {
      clearTimeout(timer);
      finish({ durationSec: 5, filmstripFrames: [] });
    };

    video.src = url;
  });
}

async function extractImageMetadata(
  blob: Blob,
): Promise<{ width?: number; height?: number; thumbnailDataUrl?: string }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      let thumbnailDataUrl: string | undefined;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 90;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, 160, 90);
          thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.55);
        }
      } catch {
        // ignore
      }
      URL.revokeObjectURL(url);
      resolve({
        width: img.naturalWidth || undefined,
        height: img.naturalHeight || undefined,
        thumbnailDataUrl,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({});
    };
    img.src = url;
  });
}

async function extractAudioMetadata(
  blob: Blob,
): Promise<{ durationSec: number; waveformPeaks: number[]; sampleRateInfo?: string }> {
  let ctx: AudioContext | null = null;
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const channelData = audioBuffer.getChannelData(0);
    const samples = 80;
    const blockSize = Math.max(1, Math.floor(channelData.length / samples));
    const peaks: number[] = [];

    for (let i = 0; i < samples; i++) {
      let max = 0;
      const start = i * blockSize;
      const end = Math.min(channelData.length, start + blockSize);
      for (let j = start; j < end; j++) {
        const val = Math.abs(channelData[j]);
        if (val > max) max = val;
      }
      peaks.push(Math.max(0.08, Math.min(1, Number(max.toFixed(3)))));
    }

    const durationSec = audioBuffer.duration || 10;
    const sampleRateInfo = `${(audioBuffer.sampleRate / 1000).toFixed(1)} kHz · ${audioBuffer.numberOfChannels}ch`;
    return { durationSec, waveformPeaks: peaks, sampleRateInfo };
  } catch {
    return {
      durationSec: 15,
      waveformPeaks: Array.from({ length: 64 }, (_, i) =>
        Number((0.25 + 0.55 * Math.abs(Math.sin(i * 0.45))).toFixed(3)),
      ),
    };
  } finally {
    if (ctx) {
      await ctx.close().catch(() => {});
    }
  }
}

export async function processImportedFiles(
  files: File[],
  options?: {
    asImageSequence?: boolean;
    sequenceFps?: number;
    sequenceName?: string;
    sourceType?: 'file' | 'url';
    sourceUrl?: string;
    folder?: string;
  },
): Promise<MediaManifestItem[]> {
  const results: MediaManifestItem[] = [];

  if (options?.asImageSequence) {
    const imageFiles = files
      .filter((f) => detectMediaKind(f) === 'image')
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    if (imageFiles.length === 0) {
      throw new Error('No PNG, JPG, or WebP images found for image sequence.');
    }

    const seqId = generateId('seq');
    const fps = options.sequenceFps || 24;
    const meta = await extractImageMetadata(imageFiles[0]);
    const totalSize = imageFiles.reduce((acc, f) => acc + f.size, 0);
    await saveSequenceBlobs(seqId, imageFiles);

    // Build 6-frame filmstrip for hover scrub
    const stripFrames: string[] = [];
    const step = Math.max(1, Math.floor(imageFiles.length / 6));
    for (let i = 0; i < imageFiles.length && stripFrames.length < 6; i += step) {
      const m = await extractImageMetadata(imageFiles[i]);
      if (m.thumbnailDataUrl) stripFrames.push(m.thumbnailDataUrl);
    }
    if (stripFrames.length > 0) {
      await saveFilmstripData(seqId, stripFrames);
    }

    results.push({
      id: seqId,
      name:
        options.sequenceName?.trim() ||
        `${imageFiles[0].name.replace(/\.[^.]+$/, '')} [${imageFiles.length} frames]`,
      kind: 'image-sequence',
      format: `${getFormatLabel(imageFiles[0])} SEQ`,
      mimeType: imageFiles[0].type || 'image/png',
      durationSec: Math.max(0.5, imageFiles.length / fps),
      width: meta.width,
      height: meta.height,
      sizeBytes: totalSize,
      sourceType: 'sequence',
      sequenceFps: fps,
      sequenceCount: imageFiles.length,
      thumbnailDataUrl: meta.thumbnailDataUrl,
      proxyStatus: 'none',
      needsRelink: false,
      folder: options.folder || 'All Media',
      tags: ['sequence'],
      fingerprint: `seq:${totalSize}:${imageFiles.length}`,
      codecInfo: `${imageFiles.length} frames @ ${fps}fps`,
    });

    return results;
  }

  for (const file of files) {
    const kind = detectMediaKind(file);
    if (!kind) continue;

    const mediaId = generateId('med');
    const format = getFormatLabel(file);
    const fingerprint = await computeFileFingerprint(file, file.name);
    await saveMediaBlob(mediaId, 'orig', file, file.type || 'application/octet-stream');

    if (kind === 'video') {
      const meta = await extractVideoMetadataAndFilmstrip(file);
      if (meta.filmstripFrames.length > 0) {
        await saveFilmstripData(mediaId, meta.filmstripFrames);
      }
      results.push({
        id: mediaId,
        name: file.name,
        kind: 'video',
        format,
        mimeType: file.type || (format === 'MKV' ? 'video/x-matroska' : 'video/mp4'),
        durationSec: meta.durationSec,
        width: meta.width,
        height: meta.height,
        sizeBytes: file.size,
        sourceType: options?.sourceType || 'file',
        sourceUrl: options?.sourceUrl,
        thumbnailDataUrl: meta.thumbnailDataUrl,
        proxyStatus: 'none',
        needsRelink: false,
        folder: options?.folder || 'Main Cuts',
        tags: [],
        fingerprint,
        codecInfo: file.type || `${format} Video`,
      });
    } else if (kind === 'audio') {
      const meta = await extractAudioMetadata(file);
      results.push({
        id: mediaId,
        name: file.name,
        kind: 'audio',
        format,
        mimeType: file.type || 'audio/mpeg',
        durationSec: meta.durationSec,
        sizeBytes: file.size,
        sourceType: options?.sourceType || 'file',
        sourceUrl: options?.sourceUrl,
        waveformPeaks: meta.waveformPeaks,
        proxyStatus: 'none',
        needsRelink: false,
        folder: options?.folder || 'Audio / SFX',
        tags: [],
        fingerprint,
        codecInfo: meta.sampleRateInfo || `${format} Audio`,
      });
    } else if (kind === 'image') {
      const meta = await extractImageMetadata(file);
      results.push({
        id: mediaId,
        name: file.name,
        kind: 'image',
        format,
        mimeType: file.type || 'image/png',
        durationSec: 5,
        width: meta.width,
        height: meta.height,
        sizeBytes: file.size,
        sourceType: options?.sourceType || 'file',
        sourceUrl: options?.sourceUrl,
        thumbnailDataUrl: meta.thumbnailDataUrl,
        proxyStatus: 'none',
        needsRelink: false,
        folder: options?.folder || 'Overlays',
        tags: [],
        fingerprint,
        codecInfo: `${format} Still`,
      });
    }
  }

  return results;
}

export async function relinkMediaItem(
  existingItem: MediaManifestItem,
  file: File,
): Promise<MediaManifestItem> {
  await saveMediaBlob(existingItem.id, 'orig', file, file.type || existingItem.mimeType);
  const fingerprint = await computeFileFingerprint(file, file.name);
  let width = existingItem.width;
  let height = existingItem.height;
  let durationSec = existingItem.durationSec;
  let thumbnailDataUrl = existingItem.thumbnailDataUrl;

  if (existingItem.kind === 'video') {
    const meta = await extractVideoMetadataAndFilmstrip(file);
    if (meta.filmstripFrames.length > 0) {
      await saveFilmstripData(existingItem.id, meta.filmstripFrames);
    }
    width = meta.width || width;
    height = meta.height || height;
    durationSec = meta.durationSec || durationSec;
    thumbnailDataUrl = meta.thumbnailDataUrl || thumbnailDataUrl;
  } else if (existingItem.kind === 'audio') {
    const meta = await extractAudioMetadata(file);
    durationSec = meta.durationSec || durationSec;
  } else if (existingItem.kind === 'image') {
    const meta = await extractImageMetadata(file);
    width = meta.width || width;
    height = meta.height || height;
    thumbnailDataUrl = meta.thumbnailDataUrl || thumbnailDataUrl;
  }

  return {
    ...existingItem,
    sizeBytes: file.size,
    width,
    height,
    durationSec,
    thumbnailDataUrl,
    fingerprint,
    needsRelink: false,
  };
}

export async function importMediaFromUrl(url: string): Promise<MediaManifestItem[]> {
  const probeRes = await fetch('/api/probe-media', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });

  if (!probeRes.ok) {
    const errBody = await probeRes.json().catch(() => ({}));
    throw new Error(errBody.error || `URL probe failed (HTTP ${probeRes.status}).`);
  }

  const probeInfo = (await probeRes.json()) as {
    filename: string;
    contentType: string;
    contentLength: number;
  };

  const downloadRes = await fetch(`/api/proxy-media?url=${encodeURIComponent(url)}`);
  if (!downloadRes.ok) {
    const errBody = await downloadRes.json().catch(() => ({}));
    throw new Error(errBody.error || `Download failed (HTTP ${downloadRes.status}).`);
  }

  const blob = await downloadRes.blob();
  const filename =
    downloadRes.headers.get('X-Media-Filename') || probeInfo.filename || 'remote_clip.mp4';
  const file = new File([blob], filename, {
    type: blob.type || probeInfo.contentType || 'video/mp4',
  });

  const imported = await processImportedFiles([file], {
    sourceType: 'url',
    sourceUrl: url,
  });

  if (imported.length === 0) {
    throw new Error('The downloaded file is not a supported video, audio, or image format.');
  }

  return imported;
}

export async function generateVideoProxy(
  item: MediaManifestItem,
  onProgress: (percent: number) => void,
  options?: { lowRam?: boolean },
): Promise<{ proxySizeBytes: number }> {
  const origBlob = await getMediaBlob(item.id, 'orig');
  if (!origBlob) {
    throw new Error('Original media file not found in local storage. Relink it first.');
  }

  const lowRam = Boolean(options?.lowRam);
  const maxWidth = lowRam ? 426 : 640;
  const captureFps = lowRam ? 15 : 24;
  const bitrate = lowRam ? 280_000 : 450_000;

  const url = URL.createObjectURL(origBlob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = url;

  const cleanupVideo = () => {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      // ignore
    }
    URL.revokeObjectURL(url);
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out loading video for proxy.')), 7000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Browser could not decode this video codec natively for proxy transcoding.'));
      };
    });

    const srcW = video.videoWidth || 1280;
    const srcH = video.videoHeight || 720;
    const targetW = Math.min(maxWidth, srcW);
    const targetH = Math.max(160, Math.round((targetW / srcW) * srcH));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    const duration = Math.min(video.duration || 5, 12);
    const canRecord = typeof MediaRecorder !== 'undefined' && 'captureStream' in canvas;

    if (!canRecord) {
      throw new Error('MediaRecorder is unavailable in this browser.');
    }

    const mimeCandidates = ['video/webm;codecs=vp8', 'video/webm'];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

    const stream = canvas.captureStream(captureFps);
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: bitrate,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const recordingFinished = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: mimeType }));
      };
    });

    video.currentTime = 0;
    video.playbackRate = 2.0;
    recorder.start(200);
    await video.play();

    await new Promise<void>((resolve) => {
      let rafId = 0;
      const drawFrame = () => {
        if (video.ended || video.currentTime >= duration) {
          onProgress(95);
          cancelAnimationFrame(rafId);
          resolve();
          return;
        }
        ctx.drawImage(video, 0, 0, targetW, targetH);
        const pct = Math.min(94, Math.round((video.currentTime / duration) * 94));
        onProgress(pct);
        rafId = requestAnimationFrame(drawFrame);
      };
      rafId = requestAnimationFrame(drawFrame);
    });

    video.pause();
    recorder.stop();
    const proxyBlob = await recordingFinished;
    stream.getTracks().forEach((t) => t.stop());

    await saveMediaBlob(item.id, 'proxy', proxyBlob, mimeType);
    onProgress(100);
    return { proxySizeBytes: proxyBlob.size };
  } finally {
    cleanupVideo();
  }
}

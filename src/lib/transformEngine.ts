import type {
  Clip,
  ClipAudioSettings,
  ClipTransform,
  EasingMode,
  KeyframePoint,
  MaskShapeType,
} from '../types/amv';

export const DEFAULT_CLIP_TRANSFORM: ClipTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  anchorX: 50,
  anchorY: 50,
  opacity: 100,
  flipH: false,
  flipV: false,
  fitMode: 'contain',
  cropTop: 0,
  cropRight: 0,
  cropBottom: 0,
  cropLeft: 0,
  blendMode: 'normal',
  speed: 1,
  reversed: false,
  freezeFrame: false,
  speedRampPreset: 'constant',
  chromaKeyEnabled: false,
  chromaKeyColor: '#00FF00',
  chromaKeyTolerance: 42,
  lumaKeyEnabled: false,
  lumaKeyThreshold: 24,
  maskShape: 'none',
  maskProgress: 100,
  maskInvert: false,
  stabilize: 0,
  denoise: 0,
  sharpen: 0,
  frameInterpMode: 'none',
  motionTrackTarget: null,
  beatPulseEnabled: false,
  beatTransition: 'none',
  isAdjustmentLayer: false,
};

export const DEFAULT_CLIP_AUDIO: ClipAudioSettings = {
  gainDb: 0,
  pan: 0,
  fadeInSec: 0,
  fadeOutSec: 0,
  fadeCurve: 's-curve',
  eqLowDb: 0,
  eqMidDb: 0,
  eqHighDb: 0,
  compressorEnabled: false,
  noiseReduction: 0,
  pitchShiftSemitones: 0,
  timeStretchRate: 1,
  duckingEnabled: false,
};

export function applyEasing(t: number, mode: EasingMode): number {
  const u = Math.max(0, Math.min(1, t));
  switch (mode) {
    case 'ease-in':
      return u * u * u;
    case 'ease-out':
      return 1 - Math.pow(1 - u, 3);
    case 'ease-in-out':
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case 'impact':
      // Cubic-bezier approximation of snappy (0.16, 1, 0.3, 1)
      return 1 - Math.pow(1 - u, 4);
    case 'linear':
    default:
      return u;
  }
}

export function evaluateKeyframeTrack(
  points: KeyframePoint[] | undefined,
  localTime: number,
  fallbackValue: number,
): number {
  if (!points || points.length === 0) return fallbackValue;
  const sorted = [...points].sort((a, b) => a.time - b.time);
  if (localTime <= sorted[0].time) return sorted[0].value;
  if (localTime >= sorted[sorted.length - 1].time) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (localTime >= a.time && localTime <= b.time) {
      const span = Math.max(0.0001, b.time - a.time);
      const rawT = (localTime - a.time) / span;
      const eased = applyEasing(rawT, b.easing || 'ease-in-out');
      return a.value + (b.value - a.value) * eased;
    }
  }
  return fallbackValue;
}

export function getPresetSpeedMultiplier(
  preset: ClipTransform['speedRampPreset'],
  normalizedProgress: number,
): number {
  const p = Math.max(0, Math.min(1, normalizedProgress));
  switch (preset) {
    case 'velocity-in':
      return p < 0.3 ? 2.4 - p * 4.0 : 0.75 + p * 0.4;
    case 'slow-mo-drop':
      return p > 0.35 && p < 0.7 ? 0.35 : 1.5;
    case 'beat-surge':
      return 1 + Math.sin(p * Math.PI * 4) * 0.65;
    case 'constant':
    default:
      return 1;
  }
}

export function computeEffectiveSourceTime(
  clip: Clip,
  localTime: number,
  mediaDurationSec: number,
): { sourceTime: number; instantSpeed: number } {
  const t = clip.transform || DEFAULT_CLIP_TRANSFORM;
  if (t.freezeFrame) {
    return { sourceTime: clip.inPoint, instantSpeed: 0 };
  }

  const baseSpeed = evaluateKeyframeTrack(clip.keyframes?.speed, localTime, t.speed || 1);
  const progress = localTime / Math.max(0.1, clip.duration);
  const presetFactor = getPresetSpeedMultiplier(t.speedRampPreset, progress);
  const instantSpeed = Math.max(0.1, baseSpeed * presetFactor);

  let offset = localTime * instantSpeed;
  if (t.reversed) {
    const maxSrc = Math.max(clip.duration, mediaDurationSec);
    offset = Math.max(0, maxSrc - clip.inPoint - offset);
    return { sourceTime: offset, instantSpeed };
  }

  return {
    sourceTime: Math.max(0, clip.inPoint + offset),
    instantSpeed,
  };
}

export function computeMaskClipPath(
  shape: MaskShapeType | undefined,
  progress: number,
  crop: { top: number; right: number; bottom: number; left: number },
  invert?: boolean,
): string | undefined {
  const p = Math.max(0, Math.min(100, progress));
  const hasCrop = crop.top > 0 || crop.right > 0 || crop.bottom > 0 || crop.left > 0;

  if (!shape || shape === 'none') {
    return hasCrop
      ? `inset(${crop.top}% ${crop.right}% ${crop.bottom}% ${crop.left}%)`
      : undefined;
  }

  if (shape === 'ellipse') {
    const r = Math.max(4, p * 0.52);
    return invert
      ? `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${50 - r}% 50%, 50% ${50 - r}%, ${50 + r}% 50%, 50% ${50 + r}%, ${50 - r}% 50%)`
      : `circle(${r}% at 50% 50%)`;
  }

  if (shape === 'letterbox') {
    const bar = Math.max(0, Math.min(40, (100 - p) * 0.4 + 12));
    return `inset(${bar}% 0% ${bar}% 0%)`;
  }

  if (shape === 'diagonal') {
    const cut = Math.max(5, Math.min(95, p));
    return invert
      ? `polygon(${cut}% 0%, 100% 0%, 100% 100%, ${Math.max(0, cut - 25)}% 100%)`
      : `polygon(0% 0%, ${cut}% 0%, ${Math.max(0, cut - 25)}% 100%, 0% 100%)`;
  }

  if (shape === 'wipe') {
    return invert
      ? `inset(0% 0% 0% ${p}%)`
      : `inset(0% ${100 - p}% 0% 0%)`;
  }

  // 'rect'
  const margin = Math.max(0, (100 - p) * 0.45);
  return `inset(${Math.max(crop.top, margin)}% ${Math.max(crop.right, margin)}% ${Math.max(crop.bottom, margin)}% ${Math.max(crop.left, margin)}%)`;
}

export type LayoutPresetId =
  | 'full'
  | 'pip-tr'
  | 'pip-br'
  | 'split-left'
  | 'split-right'
  | 'split-top'
  | 'split-bottom'
  | 'manga-3col';

export function getLayoutPresetPatch(preset: LayoutPresetId): Partial<ClipTransform> {
  switch (preset) {
    case 'pip-tr':
      return { x: 28, y: -24, scale: 0.34, cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 };
    case 'pip-br':
      return { x: 28, y: 24, scale: 0.34, cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 };
    case 'split-left':
      return { x: -25, y: 0, scale: 1, cropLeft: 0, cropRight: 50, cropTop: 0, cropBottom: 0 };
    case 'split-right':
      return { x: 25, y: 0, scale: 1, cropLeft: 50, cropRight: 0, cropTop: 0, cropBottom: 0 };
    case 'split-top':
      return { x: 0, y: -25, scale: 1, cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 50 };
    case 'split-bottom':
      return { x: 0, y: 25, scale: 1, cropLeft: 0, cropRight: 0, cropTop: 50, cropBottom: 0 };
    case 'manga-3col':
      return { x: 0, y: 0, scale: 1, cropLeft: 32, cropRight: 32, cropTop: 0, cropBottom: 0 };
    case 'full':
    default:
      return { x: 0, y: 0, scale: 1, cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 };
  }
}

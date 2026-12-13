import type {
  ClipColorGrade,
  ClipEffects,
  ClipTextOverlay,
  ColorLutPreset,
} from '../types/amv';

export const DEFAULT_CLIP_EFFECTS: ClipEffects = {
  glow: 0,
  blurAmount: 0,
  blurMode: 'none',
  chromaticAberration: 0,
  glitch: 0,
  vhsRetro: 0,
  filmGrain: 0,
  vignette: 0,
  cameraShake: 0,
  zoomPulse: 0,
  speedLines: 0,
  mangaHalftone: 0,
  lensFlare: 0,
  particles: 'none',
  effectMix: 100,
};

export const DEFAULT_CLIP_COLOR_GRADE: ClipColorGrade = {
  lutPreset: 'none',
  exposure: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  vibrance: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  hueShift: 0,
  shadowTintColor: '#1E293B',
  highlightTintColor: '#FDE68A',
  splitToneMix: 0,
};

export const DEFAULT_CLIP_TEXT_OVERLAY: ClipTextOverlay = {
  kind: 'text',
  text: 'SAKUGA DROP',
  fontFamily: 'Plus Jakarta Sans',
  fontSize: 56,
  fontWeight: '800',
  italic: false,
  textColor: '#FFFFFF',
  strokeColor: '#000000',
  strokeWidth: 3,
  shadowBlur: 12,
  bgEnabled: false,
  bgColor: '#090B10',
  letterSpacing: 2,
  align: 'center',
  animation: 'kinetic-pop',
  accentColor: '#E11D48',
};

export interface EffectPresetItem {
  id: string;
  name: string;
  category: 'Glow & Light' | 'Glitch & Retro' | 'Anime / Manga' | 'Camera & Blur';
  description: string;
  patch: Partial<ClipEffects>;
}

export const EFFECT_PRESETS: EffectPresetItem[] = [
  {
    id: 'sakura-dream',
    name: 'Sakura Dream Bloom',
    category: 'Glow & Light',
    description: 'Soft dreamy bloom + drifting cherry blossom petals',
    patch: { glow: 55, particles: 'sakura', lensFlare: 30, vignette: 20, effectMix: 100 },
  },
  {
    id: 'cyber-glitch',
    name: 'Cyber RGB Glitch',
    category: 'Glitch & Retro',
    description: 'Chromatic split, scan slice jitter, and neon flare',
    patch: { chromaticAberration: 65, glitch: 55, zoomPulse: 35, effectMix: 100 },
  },
  {
    id: 'vhs-90s-ova',
    name: '90s VHS OVA',
    category: 'Glitch & Retro',
    description: 'CRT scanlines, tape tracking noise, and analog grain',
    patch: { vhsRetro: 75, filmGrain: 45, chromaticAberration: 22, vignette: 35, effectMix: 100 },
  },
  {
    id: 'manga-ink-impact',
    name: 'Manga Speed Impact',
    category: 'Anime / Manga',
    description: 'Action speed lines, comic halftone dots, and shake',
    patch: { speedLines: 80, mangaHalftone: 45, cameraShake: 40, effectMix: 100 },
  },
  {
    id: 'ember-climax',
    name: 'Inferno Climax',
    category: 'Glow & Light',
    description: 'Floating fire embers, golden lens flare, and impact pulse',
    patch: { particles: 'embers', glow: 45, lensFlare: 55, cameraShake: 25, effectMix: 100 },
  },
  {
    id: 'radial-focus-rush',
    name: 'Radial Rush Blur',
    category: 'Camera & Blur',
    description: 'Directional rush blur with edge vignette for velocity cuts',
    patch: { blurMode: 'radial', blurAmount: 8, zoomPulse: 50, vignette: 45, effectMix: 100 },
  },
];

export interface LutDefinition {
  id: ColorLutPreset;
  label: string;
  filterCss: string;
  tintOverlay: string;
  tintBlend: 'overlay' | 'screen' | 'soft-light' | 'color';
  tintOpacity: number;
}

export const COLOR_LUT_DEFINITIONS: Record<ColorLutPreset, LutDefinition> = {
  none: {
    id: 'none',
    label: 'Neutral Rec.709',
    filterCss: '',
    tintOverlay: 'transparent',
    tintBlend: 'overlay',
    tintOpacity: 0,
  },
  'makoto-sky': {
    id: 'makoto-sky',
    label: 'Makoto Vivid Sky',
    filterCss: 'saturate(1.32) contrast(1.08) brightness(1.04)',
    tintOverlay: 'linear-gradient(135deg, rgba(56,189,248,0.28), rgba(244,63,94,0.18))',
    tintBlend: 'screen',
    tintOpacity: 0.45,
  },
  'cyberpunk-neon': {
    id: 'cyberpunk-neon',
    label: 'Cyberpunk 2099',
    filterCss: 'contrast(1.22) saturate(1.45) hue-rotate(-10deg)',
    tintOverlay: 'linear-gradient(160deg, rgba(6,182,212,0.34), rgba(217,70,239,0.34))',
    tintBlend: 'overlay',
    tintOpacity: 0.6,
  },
  'retro-ova': {
    id: 'retro-ova',
    label: '80s/90s Cel OVA',
    filterCss: 'sepia(0.22) contrast(1.12) saturate(0.92) brightness(0.98)',
    tintOverlay: 'rgba(245, 158, 11, 0.16)',
    tintBlend: 'soft-light',
    tintOpacity: 0.5,
  },
  'crimson-noir': {
    id: 'crimson-noir',
    label: 'Crimson Noir',
    filterCss: 'grayscale(0.65) contrast(1.35) brightness(0.92)',
    tintOverlay: 'rgba(225, 29, 72, 0.28)',
    tintBlend: 'overlay',
    tintOpacity: 0.65,
  },
  'sakura-pastel': {
    id: 'sakura-pastel',
    label: 'Sakura Soft Pastel',
    filterCss: 'brightness(1.08) contrast(0.94) saturate(1.18)',
    tintOverlay: 'linear-gradient(180deg, rgba(251,113,133,0.24), rgba(253,224,71,0.12))',
    tintBlend: 'screen',
    tintOpacity: 0.5,
  },
  'golden-hour': {
    id: 'golden-hour',
    label: 'Sunset Golden Hour',
    filterCss: 'sepia(0.18) saturate(1.28) contrast(1.06)',
    tintOverlay: 'linear-gradient(120deg, rgba(249,115,22,0.3), rgba(250,204,21,0.18))',
    tintBlend: 'overlay',
    tintOpacity: 0.55,
  },
};

export const SFX_STICKER_PRESETS = [
  { label: 'BOOM!', color: '#F43F5E', accent: '#FACC15' },
  { label: 'SLASH!', color: '#38BDF8', accent: '#FFFFFF' },
  { label: 'WHOOSH!', color: '#A855F7', accent: '#F472B6' },
  { label: 'CRITICAL!', color: '#EF4444', accent: '#FDE047' },
  { label: 'DOOM!!', color: '#E2E8F0', accent: '#F43F5E' },
  { label: 'KOMA!', color: '#10B981', accent: '#FFFFFF' },
];

export function computeColorFilterCss(grade?: ClipColorGrade): string {
  if (!grade) return '';
  const lut = COLOR_LUT_DEFINITIONS[grade.lutPreset || 'none'];
  const brightness = 1 + (grade.brightness + grade.exposure * 0.7) / 100;
  const contrast = 1 + (grade.contrast + (grade.highlights - grade.shadows) * 0.15) / 100;
  const saturate = Math.max(0, 1 + (grade.saturation + grade.vibrance * 0.75) / 100);
  const sepia = grade.temperature > 0 ? (grade.temperature / 100) * 0.45 : 0;
  const hue = grade.hueShift + grade.tint * 0.5 + (grade.temperature < 0 ? grade.temperature * 0.35 : 0);

  const parts = [
    lut?.filterCss || '',
    `brightness(${Math.max(0.2, brightness).toFixed(2)})`,
    `contrast(${Math.max(0.2, contrast).toFixed(2)})`,
    `saturate(${saturate.toFixed(2)})`,
    sepia > 0 ? `sepia(${sepia.toFixed(2)})` : '',
    hue !== 0 ? `hue-rotate(${Math.round(hue)}deg)` : '',
  ].filter(Boolean);

  return parts.join(' ');
}

export function computeEffectsFilterCss(fx?: ClipEffects): string {
  if (!fx) return '';
  const mix = (fx.effectMix ?? 100) / 100;
  if (mix <= 0) return '';

  const parts: string[] = [];
  if (fx.glow > 0) {
    const g = fx.glow * mix;
    parts.push(`brightness(${(1 + g * 0.0028).toFixed(2)})`);
    parts.push(`drop-shadow(0 0 ${(g * 0.16).toFixed(1)}px rgba(255,255,255,0.55))`);
  }
  if (fx.blurAmount > 0 && fx.blurMode !== 'none') {
    const px = fx.blurAmount * mix * (fx.blurMode === 'gaussian' ? 0.6 : 0.4);
    parts.push(`blur(${px.toFixed(1)}px)`);
  }
  if (fx.chromaticAberration > 0) {
    const ca = Math.max(1, (fx.chromaticAberration * mix) / 14);
    parts.push(
      `drop-shadow(${ca.toFixed(1)}px 0 0 rgba(255,0,85,0.55)) drop-shadow(-${ca.toFixed(1)}px 0 0 rgba(0,240,255,0.55))`,
    );
  }
  return parts.join(' ');
}

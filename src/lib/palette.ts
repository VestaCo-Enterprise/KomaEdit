export type PaletteSlotKey = 'main' | 'sub' | 'canvas' | 'surface' | 'border' | 'text';

export type PaletteHarmonyMode = 'analogous' | 'complementary' | 'triadic' | 'monochrome';

export interface PaletteSlots {
  main: string;
  sub: string;
  canvas: string;
  surface: string;
  border: string;
  text: string;
}

export interface StudioPalette {
  id: string;
  name: string;
  isDefault?: boolean;
  isCustom?: boolean;
  slots: PaletteSlots;
}

export interface ColorTypeInfo {
  hex: string;
  hue: number;
  saturation: number;
  lightness: number;
  luminance: number;
  temperature: 'Warm' | 'Cool' | 'Neutral';
  tone: 'Vivid' | 'Pastel' | 'Muted' | 'Deep' | 'Light Neutral' | 'Dark Neutral';
  family: string;
  label: string;
  contrastText: '#FFFFFF' | '#09090B';
  contrastRatio: number;
}

export interface StudioPreferences {
  defaultAutosaveSec: number;
  defaultSnapToBeats: boolean;
  defaultExportFormat: 'webm' | 'mp4';
  autoGenerateProxies: boolean;
}

const PALETTE_STATE_KEY = 'koma_active_palette_v1';
const SAVED_PALETTES_KEY = 'koma_saved_palettes_v1';
const STUDIO_PREFS_KEY = 'koma_studio_prefs_v1';

export const DEFAULT_LIGHT_SLOTS: PaletteSlots = {
  main: '#2563EB',
  sub: '#0284C7',
  canvas: '#FAFAFA',
  surface: '#FFFFFF',
  border: '#E4E4E7',
  text: '#18181B',
};

export const DEFAULT_DARK_SLOTS: PaletteSlots = {
  main: '#3B82F6',
  sub: '#38BDF8',
  canvas: '#0B0C0E',
  surface: '#121317',
  border: '#27272A',
  text: '#F4F4F5',
};

export const PRESET_PALETTES: StudioPalette[] = [
  {
    id: 'default-studio',
    name: 'Default Studio',
    isDefault: true,
    slots: DEFAULT_DARK_SLOTS,
  },
  {
    id: 'cobalt-edit',
    name: 'Cobalt Cutroom',
    slots: {
      main: '#2563EB',
      sub: '#0EA5E9',
      canvas: '#0B101B',
      surface: '#111827',
      border: '#1E293B',
      text: '#F1F5F9',
    },
  },
  {
    id: 'sakura-ink',
    name: 'Sakura Ink',
    slots: {
      main: '#E11D48',
      sub: '#F59E0B',
      canvas: '#FFF9FA',
      surface: '#FFFFFF',
      border: '#F3DCE2',
      text: '#1F1216',
    },
  },
  {
    id: 'amber-cine',
    name: 'Amber Cine',
    slots: {
      main: '#D97706',
      sub: '#EA580C',
      canvas: '#12100E',
      surface: '#1B1815',
      border: '#2E2822',
      text: '#F7F3EE',
    },
  },
  {
    id: 'matcha-studio',
    name: 'Matcha Paper',
    slots: {
      main: '#059669',
      sub: '#0D9488',
      canvas: '#F4F7F5',
      surface: '#FFFFFF',
      border: '#D5E2DA',
      text: '#102119',
    },
  },
  {
    id: 'violet-night',
    name: 'Nocturne Violet',
    slots: {
      main: '#7C3AED',
      sub: '#EC4899',
      canvas: '#0E0B16',
      surface: '#161224',
      border: '#2A2242',
      text: '#F4F1FA',
    },
  },
];

export const SLOT_METADATA: Array<{
  key: PaletteSlotKey;
  label: string;
  role: string;
}> = [
  {
    key: 'main',
    label: 'Main Colour',
    role: 'Primary actions, active tabs, and selection highlights',
  },
  {
    key: 'sub',
    label: 'Subcolour',
    role: 'Secondary accents, progress bars, and cue highlights',
  },
  {
    key: 'canvas',
    label: 'Canvas Background',
    role: 'Main page backdrop and workspace frame',
  },
  {
    key: 'surface',
    label: 'Surface & Panels',
    role: 'Cards, inspector panels, and sidebars',
  },
  {
    key: 'border',
    label: 'Borders & Dividers',
    role: 'Hairline structural edges and input outlines',
  },
  {
    key: 'text',
    label: 'Primary Text',
    role: 'Headings, labels, and body typography',
  },
];

export function normalizeHex(input: string, fallback = '#2563EB'): string {
  const cleaned = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return fallback.toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHex(hex);
  const num = parseInt(norm.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l: Math.round(l * 100) };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  let h = 0;
  switch (max) {
    case rn:
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
      break;
    case gn:
      h = (bn - rn) / d + 2;
      break;
    default:
      h = (rn - gn) / d + 4;
      break;
  }
  h /= 6;

  return {
    h: Math.round(h * 360) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(0, Math.min(100, l)) / 100;

  if (sat === 0) {
    const val = Math.round(lig * 255);
    return rgbToHex(val, val, val);
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  const hNorm = hue / 360;

  return rgbToHex(
    hue2rgb(p, q, hNorm + 1 / 3) * 255,
    hue2rgb(p, q, hNorm) * 255,
    hue2rgb(p, q, hNorm - 1 / 3) * 255,
  );
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lA = getRelativeLuminance(hexA);
  const lB = getRelativeLuminance(hexB);
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function getReadableForeground(bgHex: string): {
  hex: '#FFFFFF' | '#09090B';
  ratio: number;
} {
  const whiteRatio = getContrastRatio(bgHex, '#FFFFFF');
  const darkRatio = getContrastRatio(bgHex, '#09090B');
  if (whiteRatio >= darkRatio) {
    return { hex: '#FFFFFF', ratio: whiteRatio };
  }
  return { hex: '#09090B', ratio: darkRatio };
}

function getHueFamily(h: number, s: number, l: number): string {
  if (s < 10) {
    if (l >= 90) return 'Ivory White';
    if (l >= 65) return 'Silver Mist';
    if (l >= 35) return 'Slate Gray';
    if (l >= 14) return 'Charcoal';
    return 'Obsidian';
  }
  if (h < 15 || h >= 345) return 'Crimson';
  if (h < 35) return 'Coral Orange';
  if (h < 52) return 'Amber Gold';
  if (h < 75) return 'Citrine';
  if (h < 145) return 'Emerald';
  if (h < 180) return 'Teal';
  if (h < 210) return 'Cyan Sky';
  if (h < 245) return 'Cobalt Blue';
  if (h < 275) return 'Indigo';
  if (h < 310) return 'Violet';
  return 'Magenta Rose';
}

export function classifyColor(rawHex: string): ColorTypeInfo {
  const hex = normalizeHex(rawHex);
  const { h, s, l } = hexToHsl(hex);
  const luminance = getRelativeLuminance(hex);
  const fg = getReadableForeground(hex);

  let temperature: ColorTypeInfo['temperature'] = 'Neutral';
  if (s >= 10) {
    temperature = h < 80 || h >= 295 ? 'Warm' : 'Cool';
  }

  let tone: ColorTypeInfo['tone'] = 'Muted';
  if (s < 12) {
    tone = l >= 50 ? 'Light Neutral' : 'Dark Neutral';
  } else if (l >= 70) {
    tone = 'Pastel';
  } else if (l <= 28) {
    tone = 'Deep';
  } else if (s >= 60) {
    tone = 'Vivid';
  } else {
    tone = 'Muted';
  }

  const family = getHueFamily(h, s, l);
  const label = s < 12 ? `${tone} · ${family}` : `${tone} ${temperature} ${family}`;

  return {
    hex,
    hue: h,
    saturation: s,
    lightness: l,
    luminance,
    temperature,
    tone,
    family,
    label,
    contrastText: fg.hex,
    contrastRatio: fg.ratio,
  };
}

export function derivePaletteFromMain(
  rawMainHex: string,
  surfaceTone: 'light' | 'dark',
  harmony: PaletteHarmonyMode = 'analogous',
): PaletteSlots {
  const main = normalizeHex(rawMainHex);
  const { h, s, l } = hexToHsl(main);
  const baseSat = Math.max(24, Math.min(92, s || 55));

  let subHue = (h + 32) % 360;
  let subSat = baseSat;
  let subLight = l;

  if (harmony === 'complementary') {
    subHue = (h + 180) % 360;
  } else if (harmony === 'triadic') {
    subHue = (h + 120) % 360;
  } else if (harmony === 'monochrome') {
    subHue = h;
    subSat = Math.max(18, Math.round(baseSat * 0.72));
    subLight = l > 55 ? Math.max(28, l - 18) : Math.min(72, l + 18);
  }

  const sub = hslToHex(subHue, subSat, Math.max(24, Math.min(76, subLight)));
  const tintSat = s < 10 ? 2 : Math.min(18, Math.max(4, Math.round(s * 0.18)));

  if (surfaceTone === 'light') {
    const canvas = hslToHex(h, tintSat, 97);
    const surface = '#FFFFFF';
    const border = hslToHex(h, Math.min(22, tintSat + 4), 88);
    const text = hslToHex(h, Math.min(20, Math.round(s * 0.25)), 11);
    return { main, sub, canvas, surface, border, text };
  }

  const canvas = hslToHex(h, Math.min(22, tintSat + 4), 6);
  const surface = hslToHex(h, Math.min(20, tintSat + 3), 10);
  const border = hslToHex(h, Math.min(20, tintSat + 3), 20);
  const text = hslToHex(h, Math.min(14, tintSat), 95);

  return { main, sub, canvas, surface, border, text };
}

export function isLightHex(hex: string): boolean {
  return getRelativeLuminance(hex) > 0.35;
}

export function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  return rgbToHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t,
  );
}

export function applyPaletteCssVariables(
  slots: PaletteSlots,
  enabled: boolean,
  themeMode: 'light' | 'dark',
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const activeSlots = enabled
    ? slots
    : themeMode === 'dark'
      ? DEFAULT_DARK_SLOTS
      : DEFAULT_LIGHT_SLOTS;

  const mainFg = getReadableForeground(activeSlots.main).hex;
  const subFg = getReadableForeground(activeSlots.sub).hex;
  const mainHover = isLightHex(activeSlots.main)
    ? mixHex(activeSlots.main, '#000000', 0.14)
    : mixHex(activeSlots.main, '#FFFFFF', 0.14);

  const canvasIsLight = isLightHex(activeSlots.canvas);
  const mutedText = mixHex(activeSlots.text, activeSlots.canvas, 0.42);
  const surfaceAlt = canvasIsLight
    ? mixHex(activeSlots.surface, activeSlots.canvas, 0.55)
    : mixHex(activeSlots.surface, '#FFFFFF', 0.04);

  root.style.setProperty('--koma-main', activeSlots.main);
  root.style.setProperty('--koma-main-hover', mainHover);
  root.style.setProperty('--koma-main-fg', mainFg);
  root.style.setProperty('--koma-main-soft', `${activeSlots.main}1F`);
  root.style.setProperty('--koma-sub', activeSlots.sub);
  root.style.setProperty('--koma-sub-fg', subFg);
  root.style.setProperty('--koma-sub-soft', `${activeSlots.sub}1F`);
  root.style.setProperty('--koma-bg', activeSlots.canvas);
  root.style.setProperty('--koma-surface', activeSlots.surface);
  root.style.setProperty('--koma-surface-alt', surfaceAlt);
  root.style.setProperty('--koma-border', activeSlots.border);
  root.style.setProperty('--koma-text', activeSlots.text);
  root.style.setProperty('--koma-text-muted', mutedText);

  if (enabled) {
    root.setAttribute('data-custom-palette', 'on');
  } else {
    root.removeAttribute('data-custom-palette');
  }
}

export interface StoredPaletteState {
  activePaletteId: string;
  customEnabled: boolean;
  slots: PaletteSlots;
}

export function loadStoredPaletteState(): StoredPaletteState {
  try {
    const raw = localStorage.getItem(PALETTE_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPaletteState>;
      if (parsed.slots && typeof parsed.slots === 'object') {
        return {
          activePaletteId: parsed.activePaletteId || 'default-studio',
          customEnabled: Boolean(parsed.customEnabled),
          slots: {
            main: normalizeHex(parsed.slots.main || DEFAULT_DARK_SLOTS.main),
            sub: normalizeHex(parsed.slots.sub || DEFAULT_DARK_SLOTS.sub),
            canvas: normalizeHex(parsed.slots.canvas || DEFAULT_DARK_SLOTS.canvas),
            surface: normalizeHex(parsed.slots.surface || DEFAULT_DARK_SLOTS.surface),
            border: normalizeHex(parsed.slots.border || DEFAULT_DARK_SLOTS.border),
            text: normalizeHex(parsed.slots.text || DEFAULT_DARK_SLOTS.text),
          },
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    activePaletteId: 'default-studio',
    customEnabled: false,
    slots: { ...DEFAULT_DARK_SLOTS },
  };
}

export function saveStoredPaletteState(state: StoredPaletteState): void {
  try {
    localStorage.setItem(PALETTE_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function loadSavedCustomPalettes(): StudioPalette[] {
  try {
    const raw = localStorage.getItem(SAVED_PALETTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StudioPalette =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && item.slots),
    );
  } catch {
    return [];
  }
}

export function saveCustomPalettesList(list: StudioPalette[]): void {
  try {
    localStorage.setItem(SAVED_PALETTES_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export const DEFAULT_STUDIO_PREFERENCES: StudioPreferences = {
  defaultAutosaveSec: 3,
  defaultSnapToBeats: true,
  defaultExportFormat: 'webm',
  autoGenerateProxies: false,
};

export function loadStudioPreferences(): StudioPreferences {
  try {
    const raw = localStorage.getItem(STUDIO_PREFS_KEY);
    if (!raw) return { ...DEFAULT_STUDIO_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<StudioPreferences>;
    return {
      defaultAutosaveSec:
        typeof parsed.defaultAutosaveSec === 'number' &&
        parsed.defaultAutosaveSec >= 1 &&
        parsed.defaultAutosaveSec <= 60
          ? parsed.defaultAutosaveSec
          : DEFAULT_STUDIO_PREFERENCES.defaultAutosaveSec,
      defaultSnapToBeats:
        typeof parsed.defaultSnapToBeats === 'boolean'
          ? parsed.defaultSnapToBeats
          : DEFAULT_STUDIO_PREFERENCES.defaultSnapToBeats,
      defaultExportFormat: parsed.defaultExportFormat === 'mp4' ? 'mp4' : 'webm',
      autoGenerateProxies: Boolean(parsed.autoGenerateProxies),
    };
  } catch {
    return { ...DEFAULT_STUDIO_PREFERENCES };
  }
}

export function saveStudioPreferences(prefs: StudioPreferences): void {
  try {
    localStorage.setItem(STUDIO_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

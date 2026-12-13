import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  Cloud,
  Cpu,
  CreditCard,
  HardDrive,
  Lock,
  LogIn,
  LogOut,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  classifyColor,
  getContrastRatio,
  loadStudioPreferences,
  normalizeHex,
  saveStudioPreferences,
  SLOT_METADATA,
  type PaletteHarmonyMode,
  type PaletteSlotKey,
  type StudioPreferences,
} from '../lib/palette';
import { detectLowRamHardware, getPerformanceProfile } from '../lib/performance';
import { formatBytes } from '../lib/storage';
import { ThemeToggleButton, useTheme } from '../lib/theme';
import type { StorageBreakdown } from '../types/amv';

export type SettingsSectionId = 'plan' | 'palette' | 'performance' | 'account';

interface SettingsPageProps {
  user: User | null;
  isPro: boolean;
  lowRam: boolean;
  storageStats: StorageBreakdown | null;
  backLabel: string;
  initialSection?: SettingsSectionId;
  onToggleLowRam: () => void;
  onActivatePro: () => void;
  onDeactivatePro: () => void;
  onOpenProModal: () => void;
  onOpenStorageMonitor: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onBack: () => void;
  onNotify: (msg: string) => void;
}

const SECTIONS: Array<{
  id: SettingsSectionId;
  label: string;
  description: string;
}> = [
  {
    id: 'palette',
    label: 'Palettes & Theme',
    description: 'Custom colour slots & matching',
  },
  {
    id: 'plan',
    label: 'Plan & Billing',
    description: 'Free vs Pro & checkout',
  },
  {
    id: 'performance',
    label: 'Performance & 4GB Eco',
    description: 'Memory caps & proxy limits',
  },
  {
    id: 'account',
    label: 'Account & Defaults',
    description: 'Cloud sync & editor defaults',
  },
];

const HARMONY_OPTIONS: Array<{ id: PaletteHarmonyMode; label: string; hint: string }> = [
  { id: 'analogous', label: 'Analogous', hint: 'Adjacent hue harmony' },
  { id: 'complementary', label: 'Complementary', hint: 'High-contrast opposite subcolour' },
  { id: 'triadic', label: 'Triadic', hint: 'Balanced 120° studio accent' },
  { id: 'monochrome', label: 'Monochrome', hint: 'Tonal shade from Main colour' },
];

export function SettingsPage({
  user,
  isPro,
  lowRam,
  storageStats,
  backLabel,
  initialSection = 'palette',
  onToggleLowRam,
  onActivatePro,
  onDeactivatePro,
  onOpenProModal,
  onOpenStorageMonitor,
  onSignIn,
  onSignOut,
  onBack,
  onNotify,
}: SettingsPageProps) {
  const {
    theme,
    setTheme,
    paletteState,
    activeSlots,
    allPalettes,
    selectPalette,
    updatePaletteSlot,
    applyHarmonyFromMain,
    saveCustomPalette,
    deleteCustomPalette,
    resetPalette,
  } = useTheme();

  const [section, setSection] = useState<SettingsSectionId>(initialSection);
  const [autoContrastText, setAutoContrastText] = useState(true);
  const [harmonyMode, setHarmonyMode] = useState<PaletteHarmonyMode>('analogous');
  const [matchSurfaceTone, setMatchSurfaceTone] = useState<'light' | 'dark'>(theme);
  const [paletteNameInput, setPaletteNameInput] = useState('');
  const [hexDrafts, setHexDrafts] = useState<Partial<Record<PaletteSlotKey, string>>>({});
  const [prefs, setPrefs] = useState<StudioPreferences>(loadStudioPreferences);

  const hwDetectedLowRam = useMemo(() => detectLowRamHardware(), []);
  const perfProfile = useMemo(() => getPerformanceProfile(lowRam), [lowRam]);

  const slotAnalysis = useMemo(() => {
    return {
      main: classifyColor(activeSlots.main),
      sub: classifyColor(activeSlots.sub),
      canvas: classifyColor(activeSlots.canvas),
      surface: classifyColor(activeSlots.surface),
      border: classifyColor(activeSlots.border),
      text: classifyColor(activeSlots.text),
    };
  }, [activeSlots]);

  const canvasTextContrast = useMemo(
    () => getContrastRatio(activeSlots.canvas, activeSlots.text),
    [activeSlots.canvas, activeSlots.text],
  );
  const surfaceTextContrast = useMemo(
    () => getContrastRatio(activeSlots.surface, activeSlots.text),
    [activeSlots.surface, activeSlots.text],
  );

  const handleSlotColorChange = (slot: PaletteSlotKey, rawHex: string) => {
    setHexDrafts((prev) => ({ ...prev, [slot]: rawHex }));
    const cleaned = rawHex.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(cleaned) || /^[0-9a-fA-F]{6}$/.test(cleaned)) {
      updatePaletteSlot(slot, rawHex, autoContrastText);
    }
  };

  const handleSlotBlur = (slot: PaletteSlotKey) => {
    const draft = hexDrafts[slot];
    if (draft !== undefined) {
      const normalized = normalizeHex(draft, activeSlots[slot]);
      updatePaletteSlot(slot, normalized, autoContrastText);
      setHexDrafts((prev) => {
        const copy = { ...prev };
        delete copy[slot];
        return copy;
      });
    }
  };

  const handleSavePalette = () => {
    const fallbackName = `${slotAnalysis.main.family} ${matchSurfaceTone === 'dark' ? 'Night' : 'Day'}`;
    const created = saveCustomPalette(paletteNameInput.trim() || fallbackName);
    setPaletteNameInput('');
    onNotify(`Saved custom palette "${created.name}".`);
  };

  const updatePreferences = (patch: Partial<StudioPreferences>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveStudioPreferences(next);
  };

  return (
    <div className="min-h-screen koma-canvas bg-zinc-50 dark:bg-[#0B0C0E] text-zinc-900 dark:text-zinc-100 flex flex-col transition-colors">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 koma-header bg-zinc-50/95 dark:bg-[#0B0C0E]/95 backdrop-blur border-b border-zinc-200 dark:border-white/[0.08]">
        <div className="max-w-[1320px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {backLabel}
            </button>
            <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
              /
            </span>
            <h1 className="font-display text-base font-bold tracking-tight text-zinc-950 dark:text-white whitespace-nowrap shrink-0">
              Studio Settings
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggleButton />
            <button
              type="button"
              onClick={onBack}
              className="koma-btn-primary px-4 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Done
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 max-w-[1320px] w-full mx-auto px-6 py-8 flex flex-col lg:flex-row gap-8">
        {/* Sidebar Navigation */}
        <aside className="lg:w-64 shrink-0 space-y-6">
          <nav aria-label="Settings sections" className="flex lg:flex-col gap-1.5 overflow-x-auto pb-2 lg:pb-0">
            {SECTIONS.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors shrink-0 lg:w-full ${
                    active
                      ? 'koma-surface bg-white dark:bg-[#121317] border-zinc-300 dark:border-white/[0.14]'
                      : 'border-transparent hover:bg-zinc-200/50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold whitespace-nowrap">{item.label}</span>
                    {active && (
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: activeSlots.main }}
                      />
                    )}
                  </div>
                  <div className="text-[11px] opacity-65 mt-0.5 hidden lg:block">
                    {item.description}
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Quiet Active Summary */}
          <div className="hidden lg:block koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
            <div className="text-xs font-semibold">Active Workspace State</div>
            <div className="space-y-2 text-[11px] opacity-80">
              <div className="flex items-center justify-between gap-2">
                <span>Membership</span>
                <span className="font-mono tabular-nums font-semibold">
                  {isPro ? 'KomaEdit Pro' : 'Free Studio'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Memory Mode</span>
                <span className="font-mono tabular-nums">
                  {lowRam ? 'Eco 4GB' : 'Standard'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Palette Type</span>
                <span className="font-mono truncate max-w-[120px]">
                  {paletteState.customEnabled ? slotAnalysis.main.temperature : 'Default'}
                </span>
              </div>
            </div>
            <div className="pt-2 border-t koma-border border-zinc-200 dark:border-white/[0.08] flex items-center gap-1.5">
              {(['main', 'sub', 'canvas', 'surface', 'border', 'text'] as PaletteSlotKey[]).map(
                (slotKey) => (
                  <span
                    key={slotKey}
                    title={`${slotKey}: ${activeSlots[slotKey]}`}
                    className="h-4 flex-1 rounded-xs border border-black/15 dark:border-white/15"
                    style={{ backgroundColor: activeSlots[slotKey] }}
                  />
                ),
              )}
            </div>
          </div>
        </aside>

        {/* Active Settings Section */}
        <main className="flex-1 min-w-0 space-y-8">
          {/* PALETTES & THEME */}
          {section === 'palette' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b koma-border border-zinc-200 dark:border-white/[0.08]">
                <div>
                  <h2 className="font-display text-xl font-semibold tracking-tight">
                    Custom Palettes &amp; Theme Matching
                  </h2>
                  <p className="text-xs opacity-75 mt-1">
                    Pick any colour for Main, Subcolour, Canvas, Surface, Borders, and Text—and automatically match the palette type and contrast to your chosen Main colour.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={resetPalette}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium koma-surface bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.1] rounded-md hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Default
                  </button>
                </div>
              </div>

              {/* Base Appearance Mode & Preset Shelf */}
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold">Studio Palette Presets</h3>
                    <p className="text-xs opacity-70">
                      Select a preset or customize every slot individually below.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 p-1 koma-surface-alt bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.08] rounded-md">
                    {(['light', 'dark'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setTheme(mode);
                          setMatchSurfaceTone(mode);
                          if (paletteState.customEnabled) {
                            applyHarmonyFromMain(mode, harmonyMode);
                          }
                        }}
                        className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                          theme === mode
                            ? 'koma-btn-primary bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        {mode === 'light' ? 'Light Base' : 'Dark Base'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                  {allPalettes.map((pal) => {
                    const isActive =
                      pal.isDefault
                        ? !paletteState.customEnabled
                        : paletteState.customEnabled && paletteState.activePaletteId === pal.id;
                    const mainInfo = classifyColor(pal.slots.main);
                    return (
                      <div
                        key={pal.id}
                        className={`koma-surface bg-white dark:bg-[#121317] border rounded-lg p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                          isActive
                            ? 'border-blue-600 dark:border-blue-400 ring-1 ring-blue-600/30'
                            : 'border-zinc-200 dark:border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => selectPalette(pal)}
                            className="text-left flex-1 min-w-0"
                          >
                            <div className="text-xs font-semibold truncate">{pal.name}</div>
                            <div className="text-[11px] opacity-65 mt-0.5 truncate">
                              {pal.isDefault ? 'Standard Light / Dark' : mainInfo.label}
                            </div>
                          </button>
                          {pal.isCustom && (
                            <button
                              type="button"
                              onClick={() => deleteCustomPalette(pal.id)}
                              title={`Delete ${pal.name}`}
                              className="p-1 opacity-60 hover:opacity-100 hover:text-red-500 transition-opacity"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => selectPalette(pal)}
                          className="flex items-center gap-1.5 w-full"
                        >
                          {(['main', 'sub', 'canvas', 'surface', 'border', 'text'] as PaletteSlotKey[]).map(
                            (k) => (
                              <span
                                key={k}
                                className="h-5 flex-1 rounded-xs border border-black/15 dark:border-white/15"
                                style={{ backgroundColor: pal.slots[k] }}
                              />
                            ),
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Auto-Match Palette Type to Main Colour */}
              <section className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <Wand2 className="w-4 h-4 koma-accent-text text-blue-600 dark:text-blue-400" />
                      Match Palette Type to Your Main Colour
                    </h3>
                    <p className="text-xs opacity-75 mt-0.5">
                      Detected type for Main ({activeSlots.main}):{' '}
                      <span className="font-semibold">{slotAnalysis.main.label}</span>
                      {' · '}Hue {slotAnalysis.main.hue}° · Saturation {slotAnalysis.main.saturation}%
                    </p>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={autoContrastText}
                      onChange={(e) => setAutoContrastText(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <span>Auto-match readable text contrast</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <div className="flex items-center gap-1 p-1 koma-surface-alt bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.08] rounded-md">
                    {HARMONY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setHarmonyMode(opt.id)}
                        title={opt.hint}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                          harmonyMode === opt.id
                            ? 'koma-btn-primary bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 p-1 koma-surface-alt bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.08] rounded-md">
                    {(['light', 'dark'] as const).map((tone) => (
                      <button
                        key={tone}
                        type="button"
                        onClick={() => setMatchSurfaceTone(tone)}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                          matchSurfaceTone === tone
                            ? 'koma-btn-primary bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        {tone === 'light' ? 'Light Surfaces' : 'Dark Surfaces'}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => applyHarmonyFromMain(matchSurfaceTone, harmonyMode)}
                    className="koma-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Match All Slots to Main
                  </button>
                </div>
              </section>

              {/* 6 Interactive Color Slots + Live Preview */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <section className="xl:col-span-7 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Custom Colour Slots</h3>
                    <span className="text-[11px] font-mono tabular-nums opacity-70">
                      Canvas/Text Contrast {canvasTextContrast}:1 · Surface/Text {surfaceTextContrast}:1
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {SLOT_METADATA.map((slot) => {
                      const currentHex = activeSlots[slot.key];
                      const info = slotAnalysis[slot.key];
                      const inputVal = hexDrafts[slot.key] ?? currentHex;
                      return (
                        <div
                          key={slot.key}
                          className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold">{slot.label}</div>
                              <div className="text-[11px] opacity-65 leading-snug mt-0.5">
                                {slot.role}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <label
                              className="relative w-10 h-9 rounded-md border border-black/15 dark:border-white/15 overflow-hidden cursor-pointer shrink-0"
                              style={{ backgroundColor: currentHex }}
                              title={`Pick ${slot.label}`}
                            >
                              <input
                                type="color"
                                value={currentHex}
                                onChange={(e) => updatePaletteSlot(slot.key, e.target.value, autoContrastText)}
                                aria-label={`${slot.label} color picker`}
                                className="opacity-0 w-full h-full cursor-pointer"
                              />
                            </label>

                            <input
                              type="text"
                              value={inputVal}
                              onChange={(e) => handleSlotColorChange(slot.key, e.target.value)}
                              onBlur={() => handleSlotBlur(slot.key)}
                              maxLength={7}
                              aria-label={`${slot.label} hex value`}
                              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono uppercase koma-surface-alt bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.1] rounded-md focus:outline-none focus:border-blue-600"
                            />
                          </div>

                          <div className="pt-1.5 border-t koma-border border-zinc-100 dark:border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium truncate">{info.label}</span>
                            <span className="font-mono tabular-nums opacity-65 shrink-0">
                              {info.temperature} · {info.contrastRatio}:1
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Live Matched Preview + Save Custom Palette */}
                <section className="xl:col-span-5 space-y-4">
                  <div className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-4 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold flex items-center gap-1.5">
                        <Palette className="w-3.5 h-3.5 koma-accent-text" />
                        Live Palette Preview
                      </span>
                      <span className="text-[11px] font-mono opacity-65">
                        {slotAnalysis.main.temperature} · {slotAnalysis.main.tone}
                      </span>
                    </div>

                    {/* Mini Workspace Preview using exact slot colors */}
                    <div
                      className="rounded-lg border p-3.5 space-y-3"
                      style={{
                        backgroundColor: activeSlots.canvas,
                        borderColor: activeSlots.border,
                        color: activeSlots.text,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">Sequence 01 · AMV Preview</span>
                        <span
                          className="text-[10px] font-mono px-2 py-0.5 rounded"
                          style={{
                            backgroundColor: `${activeSlots.sub}24`,
                            color: activeSlots.sub,
                          }}
                        >
                          140 BPM
                        </span>
                      </div>

                      <div
                        className="rounded-md border p-3 space-y-2.5"
                        style={{
                          backgroundColor: activeSlots.surface,
                          borderColor: activeSlots.border,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-medium">Timeline Clips &amp; Cuts</span>
                          <span style={{ color: activeSlots.sub }} className="font-mono">
                            Main + Subcolour
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <div
                            className="h-5 rounded-xs px-2 flex items-center text-[10px] font-mono truncate"
                            style={{
                              backgroundColor: activeSlots.main,
                              color: slotAnalysis.main.contrastText,
                            }}
                          >
                            Clip 01
                          </div>
                          <div
                            className="h-5 rounded-xs px-2 flex items-center text-[10px] font-mono truncate"
                            style={{
                              backgroundColor: activeSlots.sub,
                              color: slotAnalysis.sub.contrastText,
                            }}
                          >
                            FX Beat
                          </div>
                          <div
                            className="h-5 rounded-xs border px-2 flex items-center text-[10px] font-mono truncate"
                            style={{
                              borderColor: activeSlots.border,
                              color: activeSlots.text,
                            }}
                          >
                            Audio
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => applyHarmonyFromMain(matchSurfaceTone, harmonyMode)}
                          className="px-3 py-1.5 text-[11px] font-medium rounded-md"
                          style={{
                            backgroundColor: activeSlots.main,
                            color: slotAnalysis.main.contrastText,
                          }}
                        >
                          Primary Action
                        </button>
                        <span
                          className="px-2.5 py-1 text-[11px] font-medium rounded-md border"
                          style={{
                            borderColor: activeSlots.sub,
                            color: activeSlots.sub,
                          }}
                        >
                          Subcolour Cue
                        </span>
                      </div>
                    </div>

                    {/* Save Custom Palette */}
                    <div className="pt-2 border-t koma-border border-zinc-200 dark:border-white/[0.08] space-y-2">
                      <label className="block text-xs font-medium">Save to Custom Palette Shelf</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={paletteNameInput}
                          onChange={(e) => setPaletteNameInput(e.target.value)}
                          placeholder={`${slotAnalysis.main.family} Studio...`}
                          className="flex-1 min-w-0 px-3 py-1.5 text-xs koma-surface-alt bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.1] rounded-md focus:outline-none focus:border-blue-600"
                        />
                        <button
                          type="button"
                          onClick={handleSavePalette}
                          className="koma-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 rounded-md whitespace-nowrap shrink-0"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                          Save Palette
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* PLAN & BILLING */}
          {section === 'plan' && (
            <div className="space-y-6">
              <div className="pb-5 border-b koma-border border-zinc-200 dark:border-white/[0.08]">
                <h2 className="font-display text-xl font-semibold tracking-tight">
                  Plan &amp; Membership
                </h2>
                <p className="text-xs opacity-75 mt-1">
                  Manage your KomaEdit tier, AI features, and payment options.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                {/* Free Studio Card */}
                <div className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-6 flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold">KomaEdit Studio</h3>
                        <p className="text-xs opacity-65">For independent editors</p>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <span className="text-xl font-bold">$0</span>
                        <span className="text-xs opacity-65"> / month</span>
                      </div>
                    </div>

                    <ul className="space-y-2 text-xs opacity-85 pt-3 border-t koma-border border-zinc-200 dark:border-white/[0.08]">
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        Multi-track timeline, keyframes &amp; LUT grading
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        4 GB RAM Eco Mode &amp; browser proxy builder
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        Offline IndexedDB + Google Cloud Sync
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        Full custom colour palette builder
                      </li>
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={!isPro}
                    onClick={() => {
                      onDeactivatePro();
                      onNotify('Switched to KomaEdit Studio (Free).');
                    }}
                    className="w-full py-2 px-4 text-xs font-medium border koma-border border-zinc-300 dark:border-white/[0.15] rounded-md disabled:opacity-50"
                  >
                    {!isPro ? 'Current Plan' : 'Switch to Free Plan'}
                  </button>
                </div>

                {/* Pro Card */}
                <div className="koma-surface bg-white dark:bg-[#121317] border border-zinc-900 dark:border-white/30 rounded-lg p-6 flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold">KomaEdit Pro</h3>
                        <p className="text-xs opacity-65">Includes AI Director &amp; Edit Coach</p>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <span className="text-xl font-bold">$12</span>
                        <span className="text-xs opacity-65"> / month</span>
                      </div>
                    </div>

                    <ul className="space-y-2 text-xs opacity-85 pt-3 border-t koma-border border-zinc-200 dark:border-white/[0.08]">
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 koma-accent-text text-blue-600 dark:text-blue-400 shrink-0" />
                        Everything in KomaEdit Studio
                      </li>
                      <li className="flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5 koma-accent-text text-blue-600 dark:text-blue-400 shrink-0" />
                        AI Beat Cut Planner synced to BPM drops
                      </li>
                      <li className="flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5 koma-accent-text text-blue-600 dark:text-blue-400 shrink-0" />
                        AI Scene Frame Color &amp; FX Analyzer
                      </li>
                      <li className="flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 koma-accent-text text-blue-600 dark:text-blue-400 shrink-0" />
                        Side-by-Side AI Edit Coach (Standard Mode)
                      </li>
                    </ul>
                  </div>

                  <div className="flex items-center gap-2">
                    {isPro ? (
                      <button
                        type="button"
                        onClick={onOpenProModal}
                        className="koma-btn-primary w-full py-2 px-4 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 rounded-md"
                      >
                        Pro Active · Manage
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onActivatePro();
                          onNotify('KomaEdit Pro activated.');
                        }}
                        className="koma-btn-primary w-full py-2 px-4 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 rounded-md"
                      >
                        Activate KomaEdit Pro
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-semibold flex items-center gap-2">
                    <CreditCard className="w-4 h-4 koma-accent-text text-blue-600 dark:text-blue-400" />
                    Payment Gateway (Razorpay Ready)
                  </div>
                  <p className="text-xs opacity-75">
                    To accept live INR or USD subscriptions with Razorpay, add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings &gt; Secrets before enabling live checkout.
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums opacity-70 whitespace-nowrap shrink-0">
                  {user ? `Linked: ${user.email}` : 'Guest Workspace'}
                </span>
              </div>
            </div>
          )}

          {/* PERFORMANCE & ECO 4GB */}
          {section === 'performance' && (
            <div className="space-y-6">
              <div className="pb-5 border-b koma-border border-zinc-200 dark:border-white/[0.08]">
                <h2 className="font-display text-xl font-semibold tracking-tight">
                  Performance &amp; 4 GB RAM Eco Mode
                </h2>
                <p className="text-xs opacity-75 mt-1">
                  Tune decoding memory, preview framerate, and proxy compression for lightweight laptops and Chromebooks.
                </p>
              </div>

              <div className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold flex items-center gap-2">
                    <Cpu className="w-4 h-4 koma-accent-text text-blue-600 dark:text-blue-400" />
                    4 GB RAM Eco Mode
                  </div>
                  <p className="text-xs opacity-75 max-w-xl">
                    Caps preview playback at 24 fps, reduces undo depth to 15 steps, generates lightweight 426p proxies, and disables the side-by-side AI Edit Coach to keep RAM usage low.
                  </p>
                  <div className="text-[11px] font-mono opacity-65 pt-1">
                    Hardware check: {hwDetectedLowRam ? 'Low-RAM device detected (≤4 GB / ≤4 cores)' : 'Standard memory profile detected'}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onToggleLowRam}
                  className={`px-4 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    lowRam
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'koma-surface-alt bg-zinc-100 dark:bg-zinc-900 border-zinc-300 dark:border-white/[0.12]'
                  }`}
                >
                  {lowRam ? 'Eco 4GB Mode: ON' : 'Enable Eco 4GB Mode'}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Preview Cap', value: `${perfProfile.previewMaxFps} fps` },
                  { label: 'Proxy Width', value: `${perfProfile.proxyWidth}px` },
                  { label: 'Max Decoders', value: `${perfProfile.maxVideoDecoders}` },
                  { label: 'Undo History', value: `${perfProfile.maxUndoSteps} steps` },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-4 space-y-1"
                  >
                    <div className="text-[11px] opacity-65">{stat.label}</div>
                    <div className="text-base font-semibold font-mono tabular-nums">
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ACCOUNT, SYNC & DEFAULTS */}
          {section === 'account' && (
            <div className="space-y-6">
              <div className="pb-5 border-b koma-border border-zinc-200 dark:border-white/[0.08]">
                <h2 className="font-display text-xl font-semibold tracking-tight">
                  Account, Cloud Sync &amp; Editor Defaults
                </h2>
                <p className="text-xs opacity-75 mt-1">
                  Manage Google Cloud Sync, browser media storage, and default settings for new timelines.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-5 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Cloud className="w-4 h-4 koma-accent-text text-blue-600 dark:text-blue-400" />
                    Google Account &amp; Sync
                  </div>

                  {user ? (
                    <div className="space-y-3">
                      <div className="text-xs space-y-1">
                        <div className="font-medium">{user.displayName || 'Studio User'}</div>
                        <div className="opacity-70 font-mono">{user.email}</div>
                      </div>
                      <button
                        type="button"
                        onClick={onSignOut}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border koma-border border-zinc-300 dark:border-white/[0.12] rounded-md"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign Out
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-xs opacity-75">
                        Sign in with Google to sync project timelines and version checkpoints to Firestore.
                      </p>
                      <button
                        type="button"
                        onClick={onSignIn}
                        className="koma-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 rounded-md"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        Sign In with Google
                      </button>
                    </div>
                  )}
                </div>

                <div className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-5 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <HardDrive className="w-4 h-4 koma-accent-text text-blue-600 dark:text-blue-400" />
                    Offline Browser Storage
                  </div>
                  <div className="text-xs opacity-75 space-y-1">
                    <div>
                      Used:{' '}
                      <span className="font-mono tabular-nums font-medium">
                        {storageStats ? formatBytes(storageStats.usageBytes) : 'Calculating...'}
                      </span>
                    </div>
                    <div>
                      Projects stored locally:{' '}
                      <span className="font-mono tabular-nums font-medium">
                        {storageStats ? storageStats.projectCount : 0}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenStorageMonitor}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border koma-border border-zinc-300 dark:border-white/[0.12] rounded-md"
                  >
                    Open Storage Monitor
                  </button>
                </div>
              </div>

              {/* Editor Preferences */}
              <div className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-5 space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sliders className="w-4 h-4 koma-accent-text text-blue-600 dark:text-blue-400" />
                  New Project &amp; Export Defaults
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="space-y-1.5 text-xs">
                    <span className="block font-medium">Autosave Interval (sec)</span>
                    <select
                      value={prefs.defaultAutosaveSec}
                      onChange={(e) =>
                        updatePreferences({ defaultAutosaveSec: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 koma-surface-alt bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.1] rounded-md font-mono"
                    >
                      <option value={2}>2s</option>
                      <option value={3}>3s (Default)</option>
                      <option value={5}>5s</option>
                      <option value={10}>10s</option>
                      <option value={30}>30s</option>
                    </select>
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <span className="block font-medium">Default Export Format</span>
                    <select
                      value={prefs.defaultExportFormat}
                      onChange={(e) =>
                        updatePreferences({
                          defaultExportFormat: e.target.value === 'mp4' ? 'mp4' : 'webm',
                        })
                      }
                      className="w-full px-3 py-2 koma-surface-alt bg-zinc-50 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.1] rounded-md font-mono"
                    >
                      <option value="webm">WebM (VP8/VP9)</option>
                      <option value="mp4">MP4 (H.264)</option>
                    </select>
                  </label>

                  <div className="space-y-2 text-xs pt-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prefs.defaultSnapToBeats}
                        onChange={(e) =>
                          updatePreferences({ defaultSnapToBeats: e.target.checked })
                        }
                      />
                      <span>Enable Beat-Grid Snap</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prefs.autoGenerateProxies}
                        onChange={(e) =>
                          updatePreferences({ autoGenerateProxies: e.target.checked })
                        }
                      />
                      <span>Auto-create proxies on import</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Check, Cloud, Film, HardDrive, X } from 'lucide-react';
import { loadStudioPreferences } from '../lib/palette';
import { getStoredLowRamPreference } from '../lib/performance';
import {
  createProjectFromTemplate,
  FPS_PRESETS,
  RESOLUTION_PRESETS,
  TEMPLATE_PRESETS,
} from '../lib/templates';
import type { AmvProject, TemplatePreset } from '../types/amv';
import { TemplateWireframe } from './TemplateWireframe';

function capSettingsForLowRam(
  settings: { width: number; height: number; fps: number },
  lowRam: boolean,
): { width: number; height: number; fps: number } {
  if (!lowRam) return settings;
  const { width, height, fps } = settings;
  const maxLongEdge = 1280;
  const maxShortEdge = 720;
  const longEdge = Math.max(width, height);
  const shortEdge = Math.min(width, height);
  const scale = Math.min(1, maxLongEdge / longEdge, maxShortEdge / shortEdge);
  const even = (n: number) => Math.max(128, Math.round((n * scale) / 2) * 2);
  return {
    width: scale < 1 ? even(width) : width,
    height: scale < 1 ? even(height) : height,
    fps: Math.min(30, fps),
  };
}

interface NewProjectWizardModalProps {
  isOpen: boolean;
  initialTemplateId?: string;
  isSignedIn: boolean;
  userId: string | null;
  onClose: () => void;
  onCreate: (project: AmvProject) => void;
}

export function NewProjectWizardModal({
  isOpen,
  initialTemplateId,
  isSignedIn,
  userId,
  onClose,
  onCreate,
}: NewProjectWizardModalProps) {
  const lowRamMode = getStoredLowRamPreference();
  const defaultTemplate =
    TEMPLATE_PRESETS.find((t) => t.id === initialTemplateId) || TEMPLATE_PRESETS[0];
  const initialCapped = capSettingsForLowRam(defaultTemplate.settings, lowRamMode);

  const [selectedTemplate, setSelectedTemplate] = useState<TemplatePreset>(defaultTemplate);
  const [name, setName] = useState<string>(`${defaultTemplate.name} Edit`);
  const [width, setWidth] = useState<number>(initialCapped.width);
  const [height, setHeight] = useState<number>(initialCapped.height);
  const [fps, setFps] = useState<number>(initialCapped.fps);
  const [durationSec, setDurationSec] = useState<number>(defaultTemplate.settings.durationSec);
  const [cloudSynced, setCloudSynced] = useState<boolean>(isSignedIn);

  if (!isOpen) return null;

  const handleSelectTemplate = (tpl: TemplatePreset) => {
    const capped = capSettingsForLowRam(tpl.settings, lowRamMode);
    setSelectedTemplate(tpl);
    setName(`${tpl.name} Edit`);
    setWidth(capped.width);
    setHeight(capped.height);
    setFps(capped.fps);
    setDurationSec(tpl.settings.durationSec);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const prefs = loadStudioPreferences();
    const baseProject = createProjectFromTemplate(selectedTemplate, {
      name: name.trim() || selectedTemplate.name,
      ownerId: isSignedIn && cloudSynced ? userId : null,
      cloudSynced: isSignedIn && cloudSynced,
      settingsOverride: {
        width: Math.max(128, Math.min(7680, Number(width) || 1920)),
        height: Math.max(128, Math.min(4320, Number(height) || 1080)),
        fps: Math.max(1, Math.min(240, Number(fps) || 60)),
        durationSec: Math.max(5, Math.min(3600, Number(durationSec) || 45)),
        autosaveIntervalSec: prefs.defaultAutosaveSec,
      },
    });
    const project: AmvProject = {
      ...baseProject,
      snapToBeats: prefs.defaultSnapToBeats,
    };
    onCreate(project);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wizard-title"
    >
      <div className="w-full max-w-4xl bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/10 rounded-xl overflow-hidden flex flex-col max-h-[90vh] shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div>
            <h2 id="wizard-title" className="text-base font-semibold text-zinc-950 dark:text-white">
              New AMV Project
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Choose a sequence template and configure dimensions, frame rate, and storage.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wizard"
            className="p-2 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white rounded-md hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Template selection */}
          <div className="lg:col-span-7 p-6 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-white/[0.08] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                1. Select Starter Template
              </h3>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {TEMPLATE_PRESETS.length} presets
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {TEMPLATE_PRESETS.map((tpl) => {
                const active = tpl.id === selectedTemplate.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleSelectTemplate(tpl)}
                    className={`group text-left rounded-lg border overflow-hidden transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 relative ${
                      active
                        ? 'border-blue-600 dark:border-blue-500 bg-zinc-50 dark:bg-zinc-900'
                        : 'border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#0D0E12] hover:border-zinc-300 dark:hover:border-white/20'
                    }`}
                  >
                    {active && (
                      <span className="absolute top-2 right-2 z-10 w-5 h-5 rounded bg-blue-600 text-white flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                    <TemplateWireframe
                      width={tpl.settings.width}
                      height={tpl.settings.height}
                      tracks={tpl.tracks}
                      markers={tpl.markers}
                      durationSec={tpl.settings.durationSec}
                      compact
                    />
                    <div className="p-3 space-y-1">
                      <div className="text-xs font-semibold text-zinc-950 dark:text-white truncate">
                        {tpl.name}
                      </div>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                        {tpl.description}
                      </div>
                      <div className="pt-1 text-[10px] font-mono text-zinc-500 tabular-nums">
                        {tpl.aspectLabel}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Project settings */}
          <div className="lg:col-span-5 p-6 space-y-4 bg-zinc-50/70 dark:bg-[#0E1014]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                2. Configure Sequence
              </h3>
              {lowRamMode && (
                <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300">
                  4GB Eco defaults (720p/30fps)
                </span>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="proj-name" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Project Name
              </label>
              <input
                id="proj-name"
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sakuga Flow Edit"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="proj-res-preset" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Resolution Preset
              </label>
              <select
                id="proj-res-preset"
                value={`${width}x${height}`}
                onChange={(e) => {
                  const [w, h] = e.target.value.split('x').map(Number);
                  if (w && h) {
                    setWidth(w);
                    setHeight(h);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md text-zinc-900 dark:text-white focus:outline-none focus:border-blue-600"
              >
                {RESOLUTION_PRESETS.map((preset) => (
                  <option key={preset.label} value={`${preset.width}x${preset.height}`}>
                    {preset.label}
                  </option>
                ))}
                {!RESOLUTION_PRESETS.some((p) => p.width === width && p.height === height) && (
                  <option value={`${width}x${height}`}>
                    Custom ({width}×{height})
                  </option>
                )}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="proj-width" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Width (px)
                </label>
                <input
                  id="proj-width"
                  type="number"
                  min={128}
                  max={7680}
                  value={width}
                  onChange={(e) => setWidth(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md text-zinc-900 dark:text-white focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="proj-height" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Height (px)
                </label>
                <input
                  id="proj-height"
                  type="number"
                  min={128}
                  max={4320}
                  value={height}
                  onChange={(e) => setHeight(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md text-zinc-900 dark:text-white focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="proj-fps" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Frame Rate (FPS)
                </label>
                <select
                  id="proj-fps"
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md text-zinc-900 dark:text-white focus:outline-none focus:border-blue-600"
                >
                  {FPS_PRESETS.map((f) => (
                    <option key={f} value={f}>
                      {f} fps
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="proj-duration" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Duration (sec)
                </label>
                <input
                  id="proj-duration"
                  type="number"
                  min={5}
                  max={3600}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md text-zinc-900 dark:text-white focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Storage &amp; Sync
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCloudSynced(false)}
                  className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-md border transition-colors ${
                    !cloudSynced
                      ? 'border-blue-600 bg-blue-600/10 text-zinc-950 dark:text-white'
                      : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0B0C0E] text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <HardDrive className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Local Offline</span>
                </button>
                <button
                  type="button"
                  disabled={!isSignedIn}
                  onClick={() => setCloudSynced(true)}
                  className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-md border transition-colors ${
                    cloudSynced && isSignedIn
                      ? 'border-blue-600 bg-blue-600/10 text-zinc-950 dark:text-white'
                      : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0B0C0E] text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 disabled:opacity-45 disabled:cursor-not-allowed'
                  }`}
                >
                  <Cloud className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Cloud Synced</span>
                </button>
              </div>
              {!isSignedIn && (
                <p className="text-[11px] text-zinc-500">
                  Sign in with Google on the Hub to enable cross-device cloud sync.
                </p>
              )}
            </div>

            <div className="pt-4 border-t border-zinc-200 dark:border-white/[0.08] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white border border-zinc-200 dark:border-white/10 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Film className="w-3.5 h-3.5" />
                Create Project
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

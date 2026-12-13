import { useState } from 'react';
import { Check, Cloud, Film, HardDrive, X } from 'lucide-react';
import {
  createProjectFromTemplate,
  FPS_PRESETS,
  RESOLUTION_PRESETS,
  TEMPLATE_PRESETS,
} from '../lib/templates';
import type { AmvProject, TemplatePreset } from '../types/amv';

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
  const defaultTemplate =
    TEMPLATE_PRESETS.find((t) => t.id === initialTemplateId) || TEMPLATE_PRESETS[0];

  const [selectedTemplate, setSelectedTemplate] = useState<TemplatePreset>(defaultTemplate);
  const [name, setName] = useState<string>(`${defaultTemplate.name} Edit`);
  const [width, setWidth] = useState<number>(defaultTemplate.settings.width);
  const [height, setHeight] = useState<number>(defaultTemplate.settings.height);
  const [fps, setFps] = useState<number>(defaultTemplate.settings.fps);
  const [durationSec, setDurationSec] = useState<number>(defaultTemplate.settings.durationSec);
  const [cloudSynced, setCloudSynced] = useState<boolean>(isSignedIn);

  if (!isOpen) return null;

  const handleSelectTemplate = (tpl: TemplatePreset) => {
    setSelectedTemplate(tpl);
    setName(`${tpl.name} Edit`);
    setWidth(tpl.settings.width);
    setHeight(tpl.settings.height);
    setFps(tpl.settings.fps);
    setDurationSec(tpl.settings.durationSec);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const project = createProjectFromTemplate(selectedTemplate, {
      name: name.trim() || selectedTemplate.name,
      ownerId: isSignedIn && cloudSynced ? userId : null,
      cloudSynced: isSignedIn && cloudSynced,
      settingsOverride: {
        width: Math.max(128, Math.min(7680, Number(width) || 1920)),
        height: Math.max(128, Math.min(4320, Number(height) || 1080)),
        fps: Math.max(1, Math.min(240, Number(fps) || 60)),
        durationSec: Math.max(5, Math.min(3600, Number(durationSec) || 45)),
      },
    });
    onCreate(project);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wizard-title"
    >
      <div className="w-full max-w-4xl bg-[#13161D] border border-white/10 rounded-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div>
            <h2 id="wizard-title" className="text-lg font-semibold text-white">
              New AMV Project Wizard
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Choose a prebuilt timeline layout and configure canvas dimensions, frame rate, and storage.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wizard"
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Template selection */}
          <div className="lg:col-span-7 p-6 border-b lg:border-b-0 lg:border-r border-white/[0.08] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-slate-200">1. Select Starter Template</h3>
              <span className="text-xs text-slate-400 tabular-nums">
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
                    className={`group text-left rounded-lg border overflow-hidden transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                      active
                        ? 'border-rose-500 bg-[#1A1E28]'
                        : 'border-white/[0.08] bg-[#0E1117] hover:border-white/20'
                    }`}
                  >
                    <div className="relative aspect-video bg-[#090B10] overflow-hidden">
                      <img
                        src={tpl.thumbnailUrl}
                        alt={tpl.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                      {active && (
                        <span className="absolute top-2 right-2 w-6 h-6 rounded-md bg-rose-600 text-white flex items-center justify-center">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] text-slate-200 font-mono tabular-nums">
                        <span>{tpl.aspectLabel}</span>
                      </div>
                    </div>
                    <div className="p-3 space-y-1">
                      <div className="text-sm font-medium text-white truncate">{tpl.name}</div>
                      <div className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                        {tpl.description}
                      </div>
                      <div className="pt-1 text-[11px] text-slate-500 tabular-nums">
                        {tpl.tracks.length} tracks · {tpl.markers.length} markers
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Project settings */}
          <div className="lg:col-span-5 p-6 space-y-5 bg-[#10131A]">
            <h3 className="text-sm font-medium text-slate-200">2. Configure Sequence</h3>

            <div className="space-y-1.5">
              <label htmlFor="proj-name" className="block text-xs font-medium text-slate-300">
                Project Name
              </label>
              <input
                id="proj-name"
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Chainsaw Man — Velocity Edit"
                className="w-full px-3 py-2 text-sm bg-[#0B0D11] border border-white/10 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="proj-res-preset" className="block text-xs font-medium text-slate-300">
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
                className="w-full px-3 py-2 text-sm bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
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
                <label htmlFor="proj-width" className="block text-xs font-medium text-slate-300">
                  Width (px)
                </label>
                <input
                  id="proj-width"
                  type="number"
                  min={128}
                  max={7680}
                  value={width}
                  onChange={(e) => setWidth(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="proj-height" className="block text-xs font-medium text-slate-300">
                  Height (px)
                </label>
                <input
                  id="proj-height"
                  type="number"
                  min={128}
                  max={4320}
                  value={height}
                  onChange={(e) => setHeight(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="proj-fps" className="block text-xs font-medium text-slate-300">
                  Frame Rate (FPS)
                </label>
                <select
                  id="proj-fps"
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
                >
                  {FPS_PRESETS.map((f) => (
                    <option key={f} value={f}>
                      {f} fps
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="proj-duration" className="block text-xs font-medium text-slate-300">
                  Duration (sec)
                </label>
                <input
                  id="proj-duration"
                  type="number"
                  min={5}
                  max={3600}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <span className="block text-xs font-medium text-slate-300">Storage &amp; Sync</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCloudSynced(false)}
                  className={`flex items-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors ${
                    !cloudSynced
                      ? 'border-rose-500 bg-rose-500/10 text-white'
                      : 'border-white/10 bg-[#0B0D11] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <HardDrive className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Local Offline</span>
                </button>
                <button
                  type="button"
                  disabled={!isSignedIn}
                  onClick={() => setCloudSynced(true)}
                  className={`flex items-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors ${
                    cloudSynced && isSignedIn
                      ? 'border-rose-500 bg-rose-500/10 text-white'
                      : 'border-white/10 bg-[#0B0D11] text-slate-400 hover:text-slate-200 disabled:opacity-45 disabled:cursor-not-allowed'
                  }`}
                >
                  <Cloud className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Cloud Synced</span>
                </button>
              </div>
              {!isSignedIn && (
                <p className="text-[11px] text-slate-500">
                  Sign in with Google on the Hub to enable cross-device cloud sync.
                </p>
              )}
            </div>

            <div className="pt-4 border-t border-white/[0.08] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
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

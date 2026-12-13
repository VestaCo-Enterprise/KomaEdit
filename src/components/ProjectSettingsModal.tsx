import { useState } from 'react';
import { Cloud, HardDrive, Sliders, X } from 'lucide-react';
import { FPS_PRESETS, RESOLUTION_PRESETS } from '../lib/templates';
import type { AmvProject, ProjectSettings } from '../types/amv';

interface ProjectSettingsModalProps {
  isOpen: boolean;
  project: AmvProject;
  isSignedIn: boolean;
  onClose: () => void;
  onSave: (updates: { name: string; settings: ProjectSettings; cloudSynced: boolean }) => void;
}

export function ProjectSettingsModal({
  isOpen,
  project,
  isSignedIn,
  onClose,
  onSave,
}: ProjectSettingsModalProps) {
  const [name, setName] = useState(project.name);
  const [width, setWidth] = useState(project.settings.width);
  const [height, setHeight] = useState(project.settings.height);
  const [fps, setFps] = useState(project.settings.fps);
  const [durationSec, setDurationSec] = useState(project.settings.durationSec);
  const [bgColor, setBgColor] = useState(project.settings.bgColor);
  const [audioSampleRate, setAudioSampleRate] = useState(project.settings.audioSampleRate);
  const [autosaveIntervalSec, setAutosaveIntervalSec] = useState(
    project.settings.autosaveIntervalSec,
  );
  const [cloudSynced, setCloudSynced] = useState(project.cloudSynced);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      name: name.trim() || project.name,
      settings: {
        width: Math.max(128, Math.min(7680, Number(width) || 1920)),
        height: Math.max(128, Math.min(4320, Number(height) || 1080)),
        fps: Math.max(1, Math.min(240, Number(fps) || 60)),
        durationSec: Math.max(5, Math.min(7200, Number(durationSec) || 60)),
        bgColor,
        audioSampleRate,
        autosaveIntervalSec: Math.max(1, Math.min(300, Number(autosaveIntervalSec) || 3)),
      },
      cloudSynced: isSignedIn ? cloudSynced : false,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="w-full max-w-lg bg-[#13161D] border border-white/10 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-rose-400" />
            <h2 id="settings-title" className="text-base font-semibold text-white">
              Project Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close project settings"
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="set-name" className="block text-xs font-medium text-slate-300">
              Project Title
            </label>
            <input
              id="set-name"
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="set-res" className="block text-xs font-medium text-slate-300">
              Canvas Resolution Preset
            </label>
            <select
              id="set-res"
              value={`${width}x${height}`}
              onChange={(e) => {
                const [w, h] = e.target.value.split('x').map(Number);
                if (w && h) {
                  setWidth(w);
                  setHeight(h);
                }
              }}
              className="w-full px-3 py-2 text-xs bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
            >
              {RESOLUTION_PRESETS.map((p) => (
                <option key={p.label} value={`${p.width}x${p.height}`}>
                  {p.label}
                </option>
              ))}
              {!RESOLUTION_PRESETS.some((p) => p.width === width && p.height === height) && (
                <option value={`${width}x${height}`}>
                  Custom ({width}×{height})
                </option>
              )}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="set-w" className="block text-xs font-medium text-slate-300">
                Width
              </label>
              <input
                id="set-w"
                type="number"
                min={128}
                max={7680}
                value={width}
                onChange={(e) => setWidth(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="set-h" className="block text-xs font-medium text-slate-300">
                Height
              </label>
              <input
                id="set-h"
                type="number"
                min={128}
                max={4320}
                value={height}
                onChange={(e) => setHeight(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="set-fps" className="block text-xs font-medium text-slate-300">
                FPS
              </label>
              <select
                id="set-fps"
                value={fps}
                onChange={(e) => setFps(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
              >
                {FPS_PRESETS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="set-dur" className="block text-xs font-medium text-slate-300">
                Duration (s)
              </label>
              <input
                id="set-dur"
                type="number"
                min={5}
                max={7200}
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="set-sample" className="block text-xs font-medium text-slate-300">
                Audio Rate
              </label>
              <select
                id="set-sample"
                value={audioSampleRate}
                onChange={(e) => setAudioSampleRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
              >
                <option value={44100}>44.1 kHz</option>
                <option value={48000}>48.0 kHz</option>
                <option value={96000}>96.0 kHz</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="set-auto" className="block text-xs font-medium text-slate-300">
                Autosave (s)
              </label>
              <input
                id="set-auto"
                type="number"
                min={1}
                max={120}
                value={autosaveIntervalSec}
                onChange={(e) => setAutosaveIntervalSec(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="space-y-1.5">
              <label htmlFor="set-bg" className="block text-xs font-medium text-slate-300">
                Canvas Matte Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="set-bg"
                  type="color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="h-8 w-10 rounded bg-transparent border border-white/10 cursor-pointer"
                />
                <span className="text-xs font-mono text-slate-300 uppercase">{bgColor}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Cloud Sync</span>
              <button
                type="button"
                disabled={!isSignedIn}
                onClick={() => setCloudSynced((v) => !v)}
                className={`w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  cloudSynced && isSignedIn
                    ? 'border-rose-500 bg-rose-500/10 text-white'
                    : 'border-white/10 bg-[#0B0D11] text-slate-400 disabled:opacity-45'
                }`}
              >
                {cloudSynced && isSignedIn ? (
                  <>
                    <Cloud className="w-3.5 h-3.5 text-rose-400" />
                    Cloud Enabled
                  </>
                ) : (
                  <>
                    <HardDrive className="w-3.5 h-3.5" />
                    Local Only
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white border border-white/10 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-colors"
            >
              Apply Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

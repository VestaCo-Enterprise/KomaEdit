import { useState } from 'react';
import { Cloud, History, Plus, RotateCcw, X } from 'lucide-react';
import type { ProjectVersion } from '../types/amv';

interface VersionHistoryDrawerProps {
  isOpen: boolean;
  versions: ProjectVersion[];
  onClose: () => void;
  onCreateCheckpoint: (label: string) => void;
  onRestoreVersion: (version: ProjectVersion) => void;
}

function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function VersionHistoryDrawer({
  isOpen,
  versions,
  onClose,
  onCreateCheckpoint,
  onRestoreVersion,
}: VersionHistoryDrawerProps) {
  const [label, setLabel] = useState('');

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateCheckpoint(label.trim() || `Checkpoint ${versions.length + 1}`);
    setLabel('');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 dark:bg-black/60" role="dialog" aria-modal="true">
      <div className="w-full max-w-md bg-white dark:bg-[#121317] border-l border-zinc-200 dark:border-white/10 h-full flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">Version History</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close version history"
            className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white rounded-lg hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-4 border-b border-zinc-200 dark:border-white/[0.08] space-y-2.5 bg-zinc-50 dark:bg-[#0E1014]">
          <label htmlFor="checkpoint-label" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
            Save Manual Snapshot
          </label>
          <div className="flex gap-2">
            <input
              id="checkpoint-label"
              type="text"
              maxLength={80}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Before drop transition..."
              className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-lg text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Save
            </button>
          </div>
        </form>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-200 dark:divide-white/[0.06]">
          {versions.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No snapshots recorded yet. Save a checkpoint or edit to trigger autosave milestones.
            </div>
          ) : (
            versions.map((ver, idx) => (
              <div key={ver.id} className="px-5 py-3.5 hover:bg-zinc-50 dark:hover:bg-white/[0.02] space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-950 dark:text-white truncate">{ver.label}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums mt-0.5 flex items-center gap-1.5">
                      <span>{formatDateTime(ver.createdAtMs)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{ver.trigger}</span>
                      {ver.syncedToCloud && <Cloud className="w-3 h-3 text-blue-600 dark:text-blue-400 inline" />}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRestoreVersion(ver)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-zinc-100 dark:bg-white/[0.07] hover:bg-zinc-900 dark:hover:bg-zinc-100 text-zinc-800 dark:text-zinc-200 hover:text-white dark:hover:text-zinc-950 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore
                  </button>
                </div>

                <div className="text-[11px] text-zinc-500 font-mono tabular-nums">
                  {ver.clipCount} clips · {ver.mediaCount} media · {ver.snapshot.settings.width}×
                  {ver.snapshot.settings.height} @ {ver.snapshot.settings.fps}fps
                  {idx === 0 && ' · Latest'}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { HardDrive, History, Layers, RefreshCw, Trash2, X } from 'lucide-react';
import {
  computeStorageBreakdown,
  formatBytes,
  pruneOldVersions,
  purgeAllProxyBlobs,
  purgeOrphanMediaBlobs,
} from '../lib/storage';
import type { StorageBreakdown } from '../types/amv';

interface StorageMonitorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStorageChanged?: () => void;
}

export function StorageMonitorModal({
  isOpen,
  onClose,
  onStorageChanged,
}: StorageMonitorModalProps) {
  const [stats, setStats] = useState<StorageBreakdown | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStats = async () => {
    setLoading(true);
    try {
      const res = await computeStorageBreakdown();
      setStats(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setNotice(null);
      loadStats();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const usagePercent =
    stats && stats.quotaBytes > 0
      ? Math.min(100, Math.max(0.2, (stats.usageBytes / stats.quotaBytes) * 100))
      : 0;

  const handlePurgeProxies = async () => {
    const count = await purgeAllProxyBlobs();
    setNotice(`Cleared ${count} cached proxy ${count === 1 ? 'file' : 'files'}.`);
    await loadStats();
    onStorageChanged?.();
  };

  const handlePruneVersions = async () => {
    const count = await pruneOldVersions(8);
    setNotice(`Removed ${count} older snapshot${count === 1 ? '' : 's'} beyond 8 per project.`);
    await loadStats();
    onStorageChanged?.();
  };

  const handlePurgeOrphans = async () => {
    const count = await purgeOrphanMediaBlobs();
    setNotice(`Cleaned up ${count} unreferenced media blob${count === 1 ? '' : 's'}.`);
    await loadStats();
    onStorageChanged?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 dark:bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="storage-title"
    >
      <div className="w-full max-w-xl bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/10 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 id="storage-title" className="text-base font-semibold text-zinc-950 dark:text-white">
              Browser Storage Monitor
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close storage monitor"
            className="p-2 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white rounded-lg hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Quota Meter */}
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-zinc-700 dark:text-zinc-300 font-medium">IndexedDB Offline Allocation</span>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-200">
                {stats ? `${formatBytes(stats.usageBytes)} / ${formatBytes(stats.quotaBytes)}` : 'Calculating...'}
              </span>
            </div>
            <div className="h-2.5 w-full bg-zinc-100 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/[0.08] rounded-md overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  usagePercent > 80
                    ? 'bg-red-600'
                    : usagePercent > 55
                      ? 'bg-amber-500'
                      : 'bg-blue-600'
                }`}
                style={{ width: `${Math.max(usagePercent, 2)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
              <span>{usagePercent.toFixed(2)}% of browser quota utilized</span>
              <button
                type="button"
                onClick={loadStats}
                disabled={loading}
                className="inline-flex items-center gap-1 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {/* Breakdown Table */}
          {stats && (
            <div className="border border-zinc-200 dark:border-white/[0.08] rounded-lg divide-y divide-zinc-200 dark:divide-white/[0.06] bg-zinc-50 dark:bg-[#0E1014]">
              <div className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <div className="font-medium text-zinc-900 dark:text-zinc-200">Original Media &amp; Sequences</div>
                  <div className="text-zinc-500 tabular-nums">{stats.mediaCount} local assets</div>
                </div>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-200">
                  {formatBytes(stats.originalMediaBytes)}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <div className="font-medium text-zinc-900 dark:text-zinc-200">Lightweight Proxy Cache</div>
                  <div className="text-zinc-500 tabular-nums">{stats.proxyCount} generated proxies</div>
                </div>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-200">
                  {formatBytes(stats.proxyMediaBytes)}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <div className="font-medium text-zinc-900 dark:text-zinc-200">Projects &amp; Timelines</div>
                  <div className="text-zinc-500 tabular-nums">{stats.projectCount} saved projects</div>
                </div>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-200">
                  {formatBytes(stats.projectsBytes)}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <div className="font-medium text-zinc-900 dark:text-zinc-200">Version History Snapshots</div>
                  <div className="text-zinc-500 tabular-nums">{stats.versionCount} checkpoints</div>
                </div>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-200">
                  {formatBytes(stats.versionsBytes)}
                </span>
              </div>
            </div>
          )}

          {notice && (
            <div className="px-3 py-2 text-xs text-zinc-800 dark:text-zinc-200 bg-zinc-100 dark:bg-white/[0.05] border border-zinc-200 dark:border-white/10 rounded-lg">
              {notice}
            </div>
          )}

          {/* Cleanup Actions */}
          <div className="space-y-2">
            <h3 className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Storage Maintenance</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={handlePurgeProxies}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-zinc-50 dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                Clear Proxies
              </button>
              <button
                type="button"
                onClick={handlePruneVersions}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-zinc-50 dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <History className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                Prune Snapshots
              </button>
              <button
                type="button"
                onClick={handlePurgeOrphans}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-zinc-50 dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                Remove Orphans
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

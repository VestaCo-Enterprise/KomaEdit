import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FolderSync,
  Images,
  Link2,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { importMediaFromUrl, processImportedFiles, relinkMediaItem } from '../lib/mediaProcessor';
import { formatBytes } from '../lib/storage';
import type { MediaManifestItem } from '../types/amv';

interface UrlImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (items: MediaManifestItem[]) => void;
}

export function UrlImportModal({ isOpen, onClose, onImported }: UrlImportModalProps) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const items = await importMediaFromUrl(trimmed);
      onImported(items);
      setUrl('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import media from URL.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="url-import-title"
    >
      <div className="w-full max-w-lg bg-[#13161D] border border-white/10 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-rose-400" />
            <h2 id="url-import-title" className="text-base font-semibold text-white">
              Import Media from URL
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close URL import"
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="media-url-input" className="block text-xs font-medium text-slate-300">
              Direct Media Link (MP4, WebM, MKV, MP3, WAV, FLAC, PNG, JPG)
            </label>
            <input
              id="media-url-input"
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/clips/sakuga_cut.mp4"
              className="w-full px-3 py-2 text-sm bg-[#0B0D11] border border-white/10 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
            />
            <p className="text-[11px] text-slate-500">
              Pulled securely via studio proxy (80 MB limit) and cached offline in browser storage.
            </p>
          </div>

          {error && (
            <div className="px-3 py-2 text-xs text-red-300 bg-red-500/10 border border-red-500/20 rounded-lg">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white border border-white/10 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !url.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-lg transition-colors"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {loading ? 'Pulling Clip...' : 'Pull Clip into Bin'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ImageSequenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (items: MediaManifestItem[]) => void;
}

export function ImageSequenceModal({ isOpen, onClose, onImported }: ImageSequenceModalProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [seqName, setSeqName] = useState('');
  const [fps, setFps] = useState(24);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const sortedFiles = [...files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );

  const handleSelectFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const imgs = Array.from(fileList).filter((f) =>
      /\.(png|jpe?g|webp)$/i.test(f.name) || f.type.startsWith('image/'),
    );
    setFiles(imgs);
    if (imgs.length > 0 && !seqName) {
      setSeqName(`${imgs[0].name.replace(/\.[^.]+$/, '')}_seq`);
    }
    setError(null);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sortedFiles.length === 0) {
      setError('Select at least 1 PNG, JPG, or WebP frame.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const items = await processImportedFiles(sortedFiles, {
        asImageSequence: true,
        sequenceFps: fps,
        sequenceName: seqName,
      });
      onImported(items);
      setFiles([]);
      setSeqName('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import image sequence.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="seq-import-title"
    >
      <div className="w-full max-w-lg bg-[#13161D] border border-white/10 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Images className="w-4 h-4 text-rose-400" />
            <h2 id="seq-import-title" className="text-base font-semibold text-white">
              Import Image Sequence
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sequence import"
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleImport} className="p-5 space-y-4">
          <div
            onClick={() => inputRef.current?.click()}
            className="border border-dashed border-white/20 hover:border-rose-500/60 bg-[#0B0D11] rounded-lg p-5 text-center cursor-pointer transition-colors space-y-1.5"
          >
            <Upload className="w-5 h-5 text-slate-400 mx-auto" />
            <div className="text-xs font-medium text-white">
              {sortedFiles.length > 0
                ? `${sortedFiles.length} frames selected (${sortedFiles[0].name} → ${sortedFiles[sortedFiles.length - 1].name})`
                : 'Click to select ordered PNG / JPG / WebP frames'}
            </div>
            <div className="text-[11px] text-slate-500">
              Frames are naturally sorted by frame index (e.g. frame_001.png, frame_002.png)
            </div>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handleSelectFiles(e.target.files)}
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <label htmlFor="seq-name" className="block text-xs font-medium text-slate-300">
                Sequence Name
              </label>
              <input
                id="seq-name"
                type="text"
                value={seqName}
                onChange={(e) => setSeqName(e.target.value)}
                placeholder="Sakuga_Frame_Seq"
                className="w-full px-3 py-2 text-xs bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="seq-fps" className="block text-xs font-medium text-slate-300">
                Frame Rate
              </label>
              <select
                id="seq-fps"
                value={fps}
                onChange={(e) => setFps(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded-lg text-white focus:outline-none focus:border-rose-500"
              >
                <option value={12}>12 fps</option>
                <option value={24}>24 fps</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </div>
          </div>

          {sortedFiles.length > 0 && (
            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
              Estimated duration: {(sortedFiles.length / fps).toFixed(2)}s across {sortedFiles.length} frames
            </div>
          )}

          {error && (
            <div className="px-3 py-2 text-xs text-red-300 bg-red-500/10 border border-red-500/20 rounded-lg">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white border border-white/10 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || sortedFiles.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-lg transition-colors"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Import Sequence
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface MediaRelinkModalProps {
  isOpen: boolean;
  mediaManifest: MediaManifestItem[];
  onClose: () => void;
  onUpdateMediaItem: (updated: MediaManifestItem) => void;
}

export function MediaRelinkModal({
  isOpen,
  mediaManifest,
  onClose,
  onUpdateMediaItem,
}: MediaRelinkModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const singleInputRef = useRef<HTMLInputElement>(null);
  const batchInputRef = useRef<HTMLInputElement>(null);
  const targetItemRef = useRef<MediaManifestItem | null>(null);

  if (!isOpen) return null;

  const missingCount = mediaManifest.filter((m) => m.needsRelink).length;

  const handleSingleFileSelected = async (file: File | undefined) => {
    const target = targetItemRef.current;
    if (!file || !target) return;
    setBusyId(target.id);
    setStatusMsg(null);
    try {
      const updated = await relinkMediaItem(target, file);
      onUpdateMediaItem(updated);
      setStatusMsg(`Relinked "${target.name}" successfully.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to relink file.');
    } finally {
      setBusyId(null);
      targetItemRef.current = null;
    }
  };

  const handleBatchFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    let matched = 0;

    for (const item of mediaManifest) {
      if (!item.needsRelink) continue;
      const match = files.find((f) => f.name.toLowerCase() === item.name.toLowerCase());
      if (match) {
        setBusyId(item.id);
        const updated = await relinkMediaItem(item, match);
        onUpdateMediaItem(updated);
        matched += 1;
      }
    }
    setBusyId(null);
    setStatusMsg(
      matched > 0
        ? `Auto-matched and relinked ${matched} offline media file${matched === 1 ? '' : 's'}.`
        : 'No filenames matched the offline media items.',
    );
  };

  const handleRefetchUrl = async (item: MediaManifestItem) => {
    if (!item.sourceUrl) return;
    setBusyId(item.id);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/proxy-media?url=${encodeURIComponent(item.sourceUrl)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const file = new File([blob], item.name, { type: blob.type || item.mimeType });
      const updated = await relinkMediaItem(item, file);
      onUpdateMediaItem(updated);
      setStatusMsg(`Re-fetched "${item.name}" from source URL.`);
    } catch (err) {
      setStatusMsg(
        `Could not re-fetch URL (${err instanceof Error ? err.message : 'error'}). Select file manually.`,
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="relink-title"
    >
      <div className="w-full max-w-2xl bg-[#13161D] border border-white/10 rounded-xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h2 id="relink-title" className="text-base font-semibold text-white">
              Media Relink Tool
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
              {missingCount > 0
                ? `${missingCount} offline asset${missingCount === 1 ? '' : 's'} need reconnection to local source files`
                : 'All project media files are linked and ready'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close media relink tool"
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={singleInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            handleSingleFileSelected(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={batchInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            handleBatchFilesSelected(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="px-5 py-3 bg-[#0E1117] border-b border-white/[0.06] flex items-center justify-between gap-3">
          <span className="text-xs text-slate-400">
            Select multiple source files to auto-match moved clips by filename.
          </span>
          <button
            type="button"
            onClick={() => batchInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/[0.07] hover:bg-white/[0.12] text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FolderSync className="w-3.5 h-3.5 text-rose-400" />
            Auto-Match Files
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
          {mediaManifest.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No media assets in this project yet.
            </div>
          ) : (
            mediaManifest.map((item) => (
              <div
                key={item.id}
                className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-white/[0.02]"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    {item.needsRelink ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                    <span className="text-xs font-medium text-white truncate">{item.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums pl-5">
                    {item.format} · {item.durationSec.toFixed(1)}s · {formatBytes(item.sizeBytes)} ·{' '}
                    {item.needsRelink ? (
                      <span className="text-amber-400">Offline — Missing local blob</span>
                    ) : (
                      <span className="text-emerald-400">Linked</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.sourceUrl && item.needsRelink && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleRefetchUrl(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-[#0B0D11] border border-white/10 hover:border-white/25 text-slate-200 rounded-md transition-colors"
                    >
                      <RefreshCw className={`w-3 h-3 ${busyId === item.id ? 'animate-spin' : ''}`} />
                      Re-fetch URL
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => {
                      targetItemRef.current = item;
                      singleInputRef.current?.click();
                    }}
                    className="px-2.5 py-1.5 text-[11px] font-medium bg-white/[0.07] hover:bg-rose-600 text-white rounded-md transition-colors whitespace-nowrap"
                  >
                    {busyId === item.id ? 'Linking...' : item.needsRelink ? 'Locate File' : 'Replace'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {statusMsg && (
          <div className="px-5 py-2.5 bg-[#0E1117] border-t border-white/[0.08] text-xs text-slate-200">
            {statusMsg}
          </div>
        )}
      </div>
    </div>
  );
}

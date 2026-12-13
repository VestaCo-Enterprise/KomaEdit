import { memo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  FileAudio,
  FileVideo,
  Folder,
  FolderPlus,
  Images,
  Info,
  LayoutGrid,
  Link2,
  List,
  Plus,
  RotateCcw,
  Search,
  Square,
  Star,
  Tag,
  Trash2,
  Upload,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { deleteMediaBlobs, formatBytes, getFilmstripData } from '../lib/storage';
import type { Clip, MediaManifestItem } from '../types/amv';

interface MediaBinPanelProps {
  mediaManifest: MediaManifestItem[];
  clips: Clip[];
  folders: string[];
  proxyProgress: Record<string, number>;
  importError: string | null;
  lowRam?: boolean;
  onClearError: () => void;
  onImportFiles: (files: FileList | File[], folder?: string) => void;
  onOpenSeqModal: () => void;
  onOpenUrlModal: () => void;
  onOpenRelinkModal: () => void;
  onGenerateProxy: (item: MediaManifestItem) => void;
  onAddClipToTrack: (item: MediaManifestItem) => void;
  onStartDragMedia: (mediaId: string) => void;
  onUpdateManifest: (nextManifest: MediaManifestItem[], nextFolders?: string[]) => void;
  onJumpToMediaUsage: (mediaId: string) => void;
}

const DEFAULT_FOLDERS = ['Main Cuts', 'Audio / SFX', 'Overlays'];

export const MediaBinPanel = memo(function MediaBinPanel({
  mediaManifest,
  clips,
  folders,
  proxyProgress,
  importError,
  lowRam = false,
  onClearError,
  onImportFiles,
  onOpenSeqModal,
  onOpenUrlModal,
  onOpenRelinkModal,
  onGenerateProxy,
  onAddClipToTrack,
  onStartDragMedia,
  onUpdateManifest,
  onJumpToMediaUsage,
}: MediaBinPanelProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'video' | 'audio' | 'sequence' | 'favorites' | 'trash'>('all');
  const [activeFolder, setActiveFolder] = useState<string>('All');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [newFolderInput, setNewFolderInput] = useState('');
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [tagInput, setTagInput] = useState('');

  // Hover-scrub state
  const [scrubCache, setScrubCache] = useState<Record<string, string[]>>({});
  const [hoverScrub, setHoverScrub] = useState<{ id: string; ratio: number; frameIdx: number } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const allFolders = Array.from(new Set([...DEFAULT_FOLDERS, ...folders]));

  // Usage count map
  const usageCounts = new Map<string, number>();
  for (const c of clips) {
    usageCounts.set(c.mediaId, (usageCounts.get(c.mediaId) || 0) + 1);
  }

  // Duplicate detection map (by fingerprint or name+size)
  const seenSignatures = new Map<string, string>();
  const duplicateMap = new Map<string, string>();
  for (const item of mediaManifest) {
    if (item.trashed) continue;
    const sig = item.fingerprint || `${item.name.toLowerCase()}:${item.sizeBytes}`;
    const firstOwner = seenSignatures.get(sig);
    if (firstOwner) {
      duplicateMap.set(item.id, firstOwner);
    } else {
      seenSignatures.set(sig, item.name);
    }
  }

  // All tags used across non-trashed media
  const allTags = Array.from(
    new Set(
      mediaManifest
        .filter((m) => !m.trashed)
        .flatMap((m) => m.tags || []),
    ),
  ).sort();

  const filteredMedia = mediaManifest.filter((item) => {
    if (typeFilter === 'trash') {
      if (!item.trashed) return false;
    } else {
      if (item.trashed) return false;
      if (typeFilter === 'favorites' && !item.favorite) return false;
      if (typeFilter === 'video' && item.kind !== 'video') return false;
      if (typeFilter === 'audio' && item.kind !== 'audio') return false;
      if (typeFilter === 'sequence' && item.kind !== 'image-sequence' && item.kind !== 'image') return false;
    }

    if (activeFolder !== 'All' && typeFilter !== 'trash') {
      if ((item.folder || 'Main Cuts') !== activeFolder) return false;
    }

    if (activeTag && !(item.tags || []).includes(activeTag)) {
      return false;
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      const hitName = item.name.toLowerCase().includes(q);
      const hitFormat = item.format.toLowerCase().includes(q);
      const hitTag = (item.tags || []).some((t) => t.toLowerCase().includes(q));
      if (!hitName && !hitFormat && !hitTag) return false;
    }

    return true;
  });

  const trashedCount = mediaManifest.filter((m) => m.trashed).length;
  const inspectedItem = mediaManifest.find((m) => m.id === inspectedId) || null;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    if (selectedIds.size === filteredMedia.length && filteredMedia.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredMedia.map((m) => m.id)));
    }
  };

  const handleToggleFavorite = (id: string) => {
    onUpdateManifest(
      mediaManifest.map((m) => (m.id === id ? { ...m, favorite: !m.favorite } : m)),
    );
  };

  const handleTrashItems = (ids: string[]) => {
    const idSet = new Set(ids);
    onUpdateManifest(
      mediaManifest.map((m) => (idSet.has(m.id) ? { ...m, trashed: true } : m)),
    );
    setSelectedIds(new Set());
  };

  const handleRestoreItems = (ids: string[]) => {
    const idSet = new Set(ids);
    onUpdateManifest(
      mediaManifest.map((m) => (idSet.has(m.id) ? { ...m, trashed: false } : m)),
    );
    setSelectedIds(new Set());
  };

  const handlePermanentDelete = async (ids: string[]) => {
    const idSet = new Set(ids);
    for (const id of ids) {
      await deleteMediaBlobs(id);
    }
    onUpdateManifest(mediaManifest.filter((m) => !idSet.has(m.id)));
    if (inspectedId && idSet.has(inspectedId)) setInspectedId(null);
    setSelectedIds(new Set());
  };

  const handleBulkMoveFolder = (folder: string) => {
    onUpdateManifest(
      mediaManifest.map((m) => (selectedIds.has(m.id) ? { ...m, folder } : m)),
    );
    setSelectedIds(new Set());
  };

  const handleBulkFavorite = () => {
    onUpdateManifest(
      mediaManifest.map((m) => (selectedIds.has(m.id) ? { ...m, favorite: true } : m)),
    );
    setSelectedIds(new Set());
  };

  const handleBulkAddToTimeline = () => {
    for (const m of mediaManifest) {
      if (selectedIds.has(m.id) && !m.trashed) {
        onAddClipToTrack(m);
      }
    }
    setSelectedIds(new Set());
  };

  const handleBulkProxies = () => {
    for (const m of mediaManifest) {
      if (selectedIds.has(m.id) && m.kind === 'video' && m.proxyStatus !== 'ready' && !m.needsRelink) {
        onGenerateProxy(m);
      }
    }
    setSelectedIds(new Set());
  };

  const handleAddFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderInput.trim();
    if (!trimmed) return;
    const nextFolders = Array.from(new Set([...allFolders, trimmed]));
    onUpdateManifest(mediaManifest, nextFolders);
    setActiveFolder(trimmed);
    setNewFolderInput('');
    setShowNewFolder(false);
  };

  const handleAddTag = (item: MediaManifestItem, rawTag: string) => {
    const clean = rawTag.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!clean) return;
    const existing = item.tags || [];
    if (existing.includes(clean)) return;
    onUpdateManifest(
      mediaManifest.map((m) => (m.id === item.id ? { ...m, tags: [...existing, clean] } : m)),
    );
    setTagInput('');
  };

  const handleRemoveTag = (item: MediaManifestItem, tagToRemove: string) => {
    onUpdateManifest(
      mediaManifest.map((m) =>
        m.id === item.id ? { ...m, tags: (m.tags || []).filter((t) => t !== tagToRemove) } : m,
      ),
    );
  };

  const maxScrubCacheItems = lowRam ? 10 : 24;

  const handleThumbnailHover = async (item: MediaManifestItem, e: React.MouseEvent<HTMLDivElement>) => {
    if (item.kind !== 'video' && item.kind !== 'image-sequence') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width));

    let frames = scrubCache[item.id];
    if (!frames) {
      const loaded = await getFilmstripData(item.id);
      frames = loaded || (item.thumbnailDataUrl ? [item.thumbnailDataUrl] : []);
      setScrubCache((prev) => {
        const next: Record<string, string[]> = {};
        const entries = Object.entries(prev).filter(([k]) => k !== item.id);
        const keep = entries.slice(-Math.max(0, maxScrubCacheItems - 1));
        for (const [k, v] of keep) {
          next[k] = v;
        }
        next[item.id] = frames!;
        return next;
      });
    }

    const frameIdx = frames.length > 0 ? Math.floor(ratio * frames.length) : 0;
    setHoverScrub({ id: item.id, ratio, frameIdx });
  };

  return (
    <aside className="lg:col-span-4 xl:col-span-3 bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-xl flex flex-col min-h-0 overflow-hidden">
      {/* Top Header */}
      <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-zinc-950 dark:text-white">Media Bin</span>
          <span className="text-[11px] font-mono tabular-nums text-zinc-500">
            {mediaManifest.filter((m) => !m.trashed).length}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-md transition-colors whitespace-nowrap"
          >
            <Upload className="w-3 h-3" />
            Import
          </button>
          <button
            type="button"
            onClick={onOpenSeqModal}
            title="Import PNG/JPG Image Sequence"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 rounded-md transition-colors whitespace-nowrap"
          >
            <Images className="w-3 h-3 text-zinc-500 dark:text-zinc-400" />
            Seq
          </button>
          <button
            type="button"
            onClick={onOpenUrlModal}
            title="Import Clip from URL"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 rounded-md transition-colors whitespace-nowrap"
          >
            <Link2 className="w-3 h-3 text-zinc-500 dark:text-zinc-400" />
            URL
          </button>
          <button
            type="button"
            onClick={onOpenRelinkModal}
            title="Media Relink Tool"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 rounded-md transition-colors whitespace-nowrap"
          >
            <Wrench className="w-3 h-3 text-zinc-500 dark:text-zinc-400" />
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".mp4,.mkv,.webm,.mov,.m4v,.mp3,.wav,.flac,.ogg,.aac,.m4a,.png,.jpg,.jpeg,.webp,video/*,audio/*,image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            onImportFiles(e.target.files, activeFolder !== 'All' ? activeFolder : undefined);
          }
          e.target.value = '';
        }}
      />

      {/* Search & View Toggle */}
      <div className="px-3 py-2 border-b border-zinc-200 dark:border-white/[0.06] bg-zinc-50 dark:bg-[#0E1014] flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clips, tags, formats..."
            className="w-full pl-8 pr-2.5 py-1 text-xs bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-600"
          />
        </div>

        <button
          type="button"
          onClick={selectAllVisible}
          title="Select all visible assets"
          className="p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md transition-colors"
        >
          <CheckSquare className="w-3.5 h-3.5" />
        </button>

        <div className="flex items-center p-0.5 bg-zinc-100 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            title="List view"
            className={`p-1 rounded ${viewMode === 'list' ? 'bg-white dark:bg-white/10 text-zinc-950 dark:text-white shadow-2xs' : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'}`}
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            title="Grid view"
            className={`p-1 rounded ${viewMode === 'grid' ? 'bg-white dark:bg-white/10 text-zinc-950 dark:text-white shadow-2xs' : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'}`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Category & Status Filter Bar */}
      <div className="px-3 py-1.5 border-b border-zinc-200 dark:border-white/[0.06] bg-zinc-50 dark:bg-[#0E1014] flex items-center gap-1 overflow-x-auto">
        {([
          { id: 'all', label: 'All' },
          { id: 'video', label: 'Video' },
          { id: 'audio', label: 'Audio' },
          { id: 'sequence', label: 'Seq/Img' },
          { id: 'favorites', label: 'Starred' },
          { id: 'trash', label: `Trash (${trashedCount})` },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTypeFilter(tab.id)}
            className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              typeFilter === tab.id
                ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Folder Strip + Tag Filter */}
      {typeFilter !== 'trash' && (
        <div className="px-3 py-1.5 border-b border-zinc-200 dark:border-white/[0.06] bg-white dark:bg-[#0B0C0E] flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveFolder('All')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded transition-colors whitespace-nowrap shrink-0 ${
              activeFolder === 'All' ? 'bg-zinc-200 dark:bg-white/10 text-zinc-950 dark:text-white font-medium' : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <Folder className="w-3 h-3" />
            All
          </button>
          {allFolders.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setActiveFolder(f)}
              className={`px-2 py-0.5 text-[11px] rounded transition-colors whitespace-nowrap shrink-0 ${
                activeFolder === f ? 'bg-zinc-200 dark:bg-white/10 text-zinc-950 dark:text-white font-medium' : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              {f}
            </button>
          ))}
          {showNewFolder ? (
            <form onSubmit={handleAddFolder} className="inline-flex items-center gap-1 shrink-0">
              <input
                type="text"
                autoFocus
                value={newFolderInput}
                onChange={(e) => setNewFolderInput(e.target.value)}
                placeholder="Folder..."
                className="w-20 px-1.5 py-0.5 text-[11px] bg-white dark:bg-[#121317] border border-zinc-300 dark:border-white/20 rounded text-zinc-900 dark:text-white focus:outline-none"
              />
              <button type="submit" className="text-[11px] text-blue-600 dark:text-blue-400 px-1 font-medium">
                Add
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowNewFolder(true)}
              title="Create new folder"
              className="p-1 text-zinc-400 dark:text-zinc-500 hover:text-zinc-900 dark:hover:text-white shrink-0"
            >
              <FolderPlus className="w-3 h-3" />
            </button>
          )}

          {allTags.length > 0 && (
            <div className="flex items-center gap-1 pl-2 ml-1 border-l border-zinc-200 dark:border-white/10 shrink-0">
              <Tag className="w-3 h-3 text-zinc-400 dark:text-zinc-500" />
              {allTags.slice(0, 6).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setActiveTag(activeTag === t ? null : t)}
                  className={`px-1.5 py-0.5 text-[10px] rounded transition-colors whitespace-nowrap ${
                    activeTag === t ? 'bg-blue-600 text-white' : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  #{t}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="px-3 py-2 bg-zinc-100 dark:bg-[#171920] border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-mono tabular-nums text-zinc-950 dark:text-white font-medium">
            {selectedIds.size} selected
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {typeFilter === 'trash' ? (
              <>
                <button
                  type="button"
                  onClick={() => handleRestoreItems(Array.from(selectedIds))}
                  className="inline-flex items-center gap-1 px-2 py-1 bg-zinc-200 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/20 text-zinc-900 dark:text-white rounded"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restore
                </button>
                <button
                  type="button"
                  onClick={() => handlePermanentDelete(Array.from(selectedIds))}
                  className="px-2 py-1 bg-red-600 hover:bg-red-500 text-white rounded"
                >
                  Delete Forever
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleBulkAddToTimeline}
                  className="px-2 py-1 bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded font-medium"
                >
                  + Timeline
                </button>
                <button
                  type="button"
                  onClick={handleBulkFavorite}
                  className="px-2 py-1 bg-zinc-200 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/20 text-zinc-900 dark:text-white rounded"
                >
                  Star
                </button>
                <button
                  type="button"
                  onClick={handleBulkProxies}
                  className="px-2 py-1 bg-zinc-200 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/20 text-zinc-900 dark:text-white rounded"
                >
                  Proxies
                </button>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) handleBulkMoveFolder(e.target.value);
                    e.target.value = '';
                  }}
                  className="px-1.5 py-1 bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-800 dark:text-zinc-200"
                >
                  <option value="" disabled>
                    Move...
                  </option>
                  {allFolders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleTrashItems(Array.from(selectedIds))}
                  className="px-2 py-1 bg-red-500/15 hover:bg-red-500/25 text-red-700 dark:text-red-300 rounded"
                >
                  Trash
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {importError && (
        <div className="mx-3 mt-2 px-3 py-2 text-[11px] text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/20 rounded-lg flex items-center justify-between gap-2">
          <span>{importError}</span>
          <button type="button" onClick={onClearError} className="text-red-600 dark:text-red-200 hover:text-zinc-950 dark:hover:text-white">
            ×
          </button>
        </div>
      )}

      {/* Trash Banner */}
      {typeFilter === 'trash' && filteredMedia.length > 0 && (
        <div className="px-3 py-2 bg-zinc-50 dark:bg-[#0E1014] border-b border-zinc-200 dark:border-white/[0.06] flex items-center justify-between text-[11px]">
          <span className="text-zinc-500 dark:text-zinc-400">Deleted media can be restored or purged permanently.</span>
          <button
            type="button"
            onClick={() => handlePermanentDelete(filteredMedia.map((m) => m.id))}
            className="text-red-600 dark:text-red-400 hover:underline font-medium"
          >
            Empty Trash
          </button>
        </div>
      )}

      {/* Asset List / Grid */}
      <div className="flex-1 overflow-y-auto p-3">
        {filteredMedia.length === 0 ? (
          <div className="h-full min-h-[140px] border border-dashed border-zinc-300 dark:border-white/10 rounded-lg flex flex-col items-center justify-center p-5 text-center space-y-2">
            <Upload className="w-5 h-5 text-zinc-400 dark:text-zinc-500" />
            <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {typeFilter === 'trash'
                ? 'Trash is empty'
                : 'Drag & drop clips or audio here'}
            </div>
            <p className="text-[11px] text-zinc-500 max-w-[240px]">
              {typeFilter === 'trash'
                ? 'Soft-deleted assets appear here for recovery.'
                : 'Supports MP4, MKV, WebM video, MP3, WAV, FLAC audio, PNG/JPG sequences, and remote URLs.'}
            </p>
          </div>
        ) : (
          <div className={viewMode === 'grid' ? 'grid grid-cols-2 gap-2.5' : 'space-y-2'}>
            {filteredMedia.map((item) => {
              const prog = proxyProgress[item.id];
              const isSelected = selectedIds.has(item.id);
              const usedCount = usageCounts.get(item.id) || 0;
              const duplicateOf = duplicateMap.get(item.id);
              const activeScrub = hoverScrub?.id === item.id ? hoverScrub : null;
              const scrubFrames = scrubCache[item.id];
              const displayThumb =
                activeScrub && scrubFrames && scrubFrames[activeScrub.frameIdx]
                  ? scrubFrames[activeScrub.frameIdx]
                  : item.thumbnailDataUrl;

              return (
                <div
                  key={item.id}
                  draggable={!item.trashed}
                  onDragStart={() => onStartDragMedia(item.id)}
                  className={`bg-zinc-50 dark:bg-[#0E1014] border rounded-lg p-2 transition-colors ${
                    inspectedId === item.id
                      ? 'border-blue-600'
                      : isSelected
                        ? 'border-zinc-900 dark:border-white/40'
                        : 'border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                  } ${viewMode === 'grid' ? 'flex flex-col gap-2' : 'flex items-center gap-2.5'}`}
                >
                  {/* Thumbnail with Hover-Scrub */}
                  <div
                    onMouseMove={(e) => handleThumbnailHover(item, e)}
                    onMouseLeave={() => setHoverScrub(null)}
                    className={`relative rounded bg-zinc-900 border border-zinc-200 dark:border-white/[0.06] shrink-0 overflow-hidden flex items-center justify-center ${
                      viewMode === 'grid' ? 'w-full aspect-video' : 'w-20 h-12'
                    }`}
                  >
                    {displayThumb ? (
                      <img
                        src={displayThumb}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                    ) : item.kind === 'audio' ? (
                      <div className="w-full h-full px-1.5 flex items-center justify-center gap-0.5">
                        {(item.waveformPeaks || [0.4, 0.7, 0.5, 0.9, 0.3])
                          .slice(0, viewMode === 'grid' ? 24 : 12)
                          .map((p, i) => (
                            <div
                              key={i}
                              className="w-1 bg-blue-400/85 rounded-full"
                              style={{ height: `${Math.max(18, Math.round(p * 85))}%` }}
                            />
                          ))}
                      </div>
                    ) : (
                      <FileVideo className="w-4 h-4 text-zinc-500" />
                    )}

                    {/* Hover scrub bar */}
                    {activeScrub && (
                      <div
                        style={{ left: `${activeScrub.ratio * 100}%` }}
                        className="absolute top-0 bottom-0 w-0.5 bg-blue-500 pointer-events-none"
                      />
                    )}

                    {/* Bulk Checkbox */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(item.id);
                      }}
                      aria-label={`Select ${item.name}`}
                      className="absolute top-1 left-1 p-0.5 rounded bg-black/65 text-zinc-200 hover:text-white"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-3.5 h-3.5 text-blue-400" />
                      ) : (
                        <Square className="w-3.5 h-3.5 opacity-75" />
                      )}
                    </button>

                    {/* Favorite Star */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleFavorite(item.id);
                      }}
                      aria-label={item.favorite ? 'Remove favorite' : 'Mark favorite'}
                      className="absolute top-1 right-1 p-0.5 rounded bg-black/65 text-zinc-300 hover:text-amber-400"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${item.favorite ? 'fill-amber-400 text-amber-400' : ''}`}
                      />
                    </button>
                  </div>

                  {/* Metadata & Quick Actions */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {item.kind === 'audio' && (
                          <FileAudio className="w-3 h-3 text-blue-500 dark:text-blue-400 shrink-0" />
                        )}
                        <span className="text-xs font-medium text-zinc-950 dark:text-white truncate">{item.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectedId(inspectedId === item.id ? null : item.id)}
                        title="Asset Metadata Inspector"
                        className={`p-1 rounded transition-colors shrink-0 ${
                          inspectedId === item.id
                            ? 'text-blue-600 dark:text-blue-400 bg-blue-600/10'
                            : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
                      {item.format} · {item.durationSec.toFixed(1)}s · {formatBytes(item.sizeBytes)}
                      {usedCount > 0 && (
                        <>
                          {' · '}
                          <button
                            type="button"
                            onClick={() => onJumpToMediaUsage(item.id)}
                            className="text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            Used {usedCount}×
                          </button>
                        </>
                      )}
                    </div>

                    {duplicateOf && (
                      <div className="flex items-center justify-between gap-2 text-[10px] text-amber-600 dark:text-amber-400">
                        <span className="inline-flex items-center gap-1 truncate">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          Duplicate of {duplicateOf}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleTrashItems([item.id])}
                          className="underline shrink-0"
                        >
                          Trash
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {item.trashed ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRestoreItems([item.id])}
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-zinc-200 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/20 text-zinc-900 dark:text-white rounded"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePermanentDelete([item.id])}
                            className="px-2 py-0.5 text-[11px] font-medium text-red-600 dark:text-red-400 hover:underline"
                          >
                            Purge
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onAddClipToTrack(item)}
                            className="px-2 py-0.5 text-[11px] font-medium bg-zinc-200 dark:bg-white/[0.08] hover:bg-blue-600 hover:text-white text-zinc-900 dark:text-white rounded transition-colors"
                          >
                            + Timeline
                          </button>
                          {item.kind === 'video' && !item.needsRelink && (
                            <>
                              {prog !== undefined ? (
                                <span className="text-[11px] font-mono tabular-nums text-amber-600 dark:text-amber-300">
                                  Proxy {prog}%
                                </span>
                              ) : item.proxyStatus === 'ready' ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                                  <Zap className="w-3 h-3" />
                                  Proxy
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onGenerateProxy(item)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-white dark:bg-[#121317] hover:bg-zinc-100 dark:hover:bg-white/10 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 rounded transition-colors"
                                >
                                  <Zap className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                                  Proxy
                                </button>
                              )}
                            </>
                          )}
                          {item.needsRelink && (
                            <button
                              type="button"
                              onClick={onOpenRelinkModal}
                              className="text-[11px] text-amber-600 dark:text-amber-400 hover:underline"
                            >
                              Relink
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleTrashItems([item.id])}
                            title="Move to Trash"
                            className="ml-auto p-0.5 text-zinc-400 dark:text-zinc-500 hover:text-red-500"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Asset Metadata Inspector Panel */}
      {inspectedItem && (
        <div className="border-t border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0C0E] p-3 space-y-2.5 max-h-56 overflow-y-auto shrink-0">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-zinc-950 dark:text-white truncate">
              Asset Inspector · {inspectedItem.name}
            </span>
            <button
              type="button"
              onClick={() => setInspectedId(null)}
              className="text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums">
            <div className="text-zinc-500">Codec / MIME</div>
            <div className="text-zinc-800 dark:text-zinc-200 truncate">
              {inspectedItem.codecInfo || inspectedItem.mimeType}
            </div>
            <div className="text-zinc-500">Dimensions</div>
            <div className="text-zinc-800 dark:text-zinc-200">
              {inspectedItem.width && inspectedItem.height
                ? `${inspectedItem.width}×${inspectedItem.height}`
                : 'Audio / N/A'}
            </div>
            <div className="text-zinc-500">Duration / Size</div>
            <div className="text-zinc-800 dark:text-zinc-200">
              {inspectedItem.durationSec.toFixed(2)}s · {formatBytes(inspectedItem.sizeBytes)}
            </div>
            <div className="text-zinc-500">Timeline Usage</div>
            <div className="text-zinc-800 dark:text-zinc-200">
              {usageCounts.get(inspectedItem.id) || 0} placed clips
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <span className="text-zinc-500 shrink-0">Folder:</span>
            <select
              value={inspectedItem.folder || 'Main Cuts'}
              onChange={(e) =>
                onUpdateManifest(
                  mediaManifest.map((m) =>
                    m.id === inspectedItem.id ? { ...m, folder: e.target.value } : m,
                  ),
                )
              }
              className="flex-1 px-2 py-1 bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-zinc-200"
            >
              {allFolders.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-zinc-500">Tags:</span>
              {(inspectedItem.tags || []).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleRemoveTag(inspectedItem, tag)}
                  title="Click to remove tag"
                  className="text-zinc-700 dark:text-zinc-300 hover:text-red-500 font-mono"
                >
                  #{tag} ×
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddTag(inspectedItem, tagInput);
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                placeholder="Add tag (e.g. sakuga)..."
                className="flex-1 px-2 py-1 text-[11px] bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/10 rounded text-zinc-900 dark:text-white focus:outline-none focus:border-blue-600"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-zinc-200 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/20 text-zinc-900 dark:text-white rounded"
              >
                <Plus className="w-3 h-3" />
                Tag
              </button>
            </form>
          </div>
        </div>
      )}
    </aside>
  );
});

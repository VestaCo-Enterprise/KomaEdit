import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Cloud,
  Download,
  HardDrive,
  History,
  Keyboard,
  Move,
  Music2,
  Plus,
  Sliders,
  Upload,
} from 'lucide-react';
import { BeatAudioPanel } from './BeatAudioPanel';
import { generateVideoProxy, processImportedFiles } from '../lib/mediaProcessor';
import { loadShortcuts } from '../lib/shortcuts';
import { generateId } from '../lib/templates';
import type {
  AmvProject,
  Clip,
  EditToolMode,
  KeyboardShortcutMap,
  MediaManifestItem,
  ProjectSettings,
  ProjectVersion,
} from '../types/amv';
import { MediaBinPanel } from './MediaBinPanel';
import {
  ImageSequenceModal,
  MediaRelinkModal,
  UrlImportModal,
} from './MediaImportModals';
import { ProgramMonitor } from './ProgramMonitor';
import { ProjectSettingsModal } from './ProjectSettingsModal';
import { KeyboardShortcutsModal, TimelineCommentsDrawer } from './StudioToolModals';
import { TimelinePanel } from './TimelinePanel';
import { TransformPanel } from './TransformPanel';
import { VersionHistoryDrawer } from './VersionHistoryDrawer';

interface StudioWorkspaceProps {
  project: AmvProject;
  versions: ProjectVersion[];
  user: User | null;
  saveStatus: 'saved' | 'saving' | 'dirty';
  onUpdateProject: (updated: AmvProject) => void;
  onCreateCheckpoint: (label: string, trigger: ProjectVersion['trigger'], targetProject?: AmvProject) => void;
  onRestoreVersion: (version: ProjectVersion) => void;
  onExportProject: (project: AmvProject) => void;
  onOpenStorageMonitor: () => void;
  onBackToHub: () => void;
}

export function StudioWorkspace({
  project,
  versions,
  user,
  saveStatus,
  onUpdateProject,
  onCreateCheckpoint,
  onRestoreVersion,
  onExportProject,
  onOpenStorageMonitor,
  onBackToHub,
}: StudioWorkspaceProps) {
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [useProxies, setUseProxies] = useState(true);
  const [toolMode, setToolMode] = useState<EditToolMode>('select');
  const [selectedClipIds, setSelectedClipIds] = useState<Set<string>>(new Set());
  const [clipboardClips, setClipboardClips] = useState<Clip[]>([]);
  const [shortcuts, setShortcuts] = useState<KeyboardShortcutMap>(() => loadShortcuts());

  // 50-step Undo/Redo stack
  const [undoStack, setUndoStack] = useState<AmvProject[]>([]);
  const [redoStack, setRedoStack] = useState<AmvProject[]>([]);

  const [proxyProgress, setProxyProgress] = useState<Record<string, number>>({});
  const [isDraggingMedia, setIsDraggingMedia] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [showUrlModal, setShowUrlModal] = useState(false);
  const [showSeqModal, setShowSeqModal] = useState(false);
  const [showRelinkModal, setShowRelinkModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showCommentsDrawer, setShowCommentsDrawer] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'transform' | 'beat-audio'>('transform');

  const dragMediaIdRef = useRef<string | null>(null);

  const offlineCount = project.mediaManifest.filter((m) => m.needsRelink).length;
  const selectedClips = project.clips.filter((c) => selectedClipIds.has(c.id));

  const commitProjectChange = useCallback(
    (updated: AmvProject, recordUndo = true) => {
      if (recordUndo) {
        setUndoStack((prev) => [...prev.slice(-49), project]);
        setRedoStack([]);
      }
      onUpdateProject({ ...updated, updatedAtMs: Date.now() });
    },
    [onUpdateProject, project],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, project]);
    onUpdateProject({ ...prev, updatedAtMs: Date.now() });
  }, [onUpdateProject, project, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, project]);
    onUpdateProject({ ...next, updatedAtMs: Date.now() });
  }, [onUpdateProject, project, redoStack]);

  // Playback loop supporting JKL shuttle speeds and Loop Region
  useEffect(() => {
    if (!isPlaying) return;
    let last = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * playbackRate;
      last = now;
      setCurrentTime((prev) => {
        let next = prev + dt;
        const loopIn = project.loopIn ?? 0;
        const loopOut = project.loopOut ?? project.settings.durationSec;

        if (project.loopEnabled && loopOut > loopIn) {
          if (next >= loopOut) next = loopIn;
          if (next < loopIn) next = loopIn;
          return next;
        }

        if (next >= project.settings.durationSec) {
          setIsPlaying(false);
          setPlaybackRate(1);
          return 0;
        }
        if (next < 0) {
          setIsPlaying(false);
          setPlaybackRate(1);
          return 0;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, playbackRate, project.loopEnabled, project.loopIn, project.loopOut, project.settings.durationSec]);

  const handleCopyClips = useCallback(() => {
    const selected = project.clips.filter((c) => selectedClipIds.has(c.id));
    if (selected.length > 0) setClipboardClips(selected);
  }, [project.clips, selectedClipIds]);

  const handlePasteClips = useCallback(() => {
    if (clipboardClips.length === 0) return;
    const minStart = Math.min(...clipboardClips.map((c) => c.startTime));
    const pasted: Clip[] = clipboardClips.map((c) => ({
      ...c,
      id: generateId('clip'),
      startTime: Math.min(
        project.settings.durationSec - 0.5,
        Math.max(0, Number((currentTime + (c.startTime - minStart)).toFixed(3))),
      ),
    }));
    commitProjectChange({
      ...project,
      clips: [...project.clips, ...pasted],
    });
    setSelectedClipIds(new Set(pasted.map((p) => p.id)));
  }, [clipboardClips, commitProjectChange, currentTime, project]);

  const handleGroupToggle = useCallback(() => {
    if (selectedClipIds.size === 0) return;
    const selected = project.clips.filter((c) => selectedClipIds.has(c.id));
    const allGrouped = selected.every((c) => Boolean(c.groupId));
    const nextGroupId = allGrouped ? undefined : generateId('grp');

    commitProjectChange({
      ...project,
      clips: project.clips.map((c) =>
        selectedClipIds.has(c.id) ? { ...c, groupId: nextGroupId } : c,
      ),
    });
  }, [commitProjectChange, project, selectedClipIds]);

  const handleCreateNestedSequence = useCallback(() => {
    const selected = project.clips
      .filter((c) => selectedClipIds.has(c.id))
      .sort((a, b) => a.startTime - b.startTime);
    if (selected.length < 2) return;

    const minStart = Math.min(...selected.map((c) => c.startTime));
    const maxEnd = Math.max(...selected.map((c) => c.startTime + c.duration));
    const targetTrackId = selected[0].trackId;

    const nestedClip: Clip = {
      id: generateId('nest'),
      trackId: targetTrackId,
      mediaId: selected[0].mediaId,
      name: `Nested Sequence (${selected.length} clips)`,
      startTime: minStart,
      duration: Number((maxEnd - minStart).toFixed(3)),
      inPoint: 0,
      color: '#7C3AED',
      isNestedSequence: true,
      nestedClips: selected.map((c) => ({
        ...c,
        startTime: Number((c.startTime - minStart).toFixed(3)),
      })),
    };

    commitProjectChange({
      ...project,
      clips: [...project.clips.filter((c) => !selectedClipIds.has(c.id)), nestedClip],
    });
    setSelectedClipIds(new Set([nestedClip.id]));
  }, [commitProjectChange, project, selectedClipIds]);

  const handleDeleteSelectedClips = useCallback(() => {
    if (selectedClipIds.size === 0) return;
    let nextClips = project.clips.filter((c) => !selectedClipIds.has(c.id));

    if (toolMode === 'ripple') {
      const removed = project.clips.filter((c) => selectedClipIds.has(c.id));
      for (const rem of removed) {
        nextClips = nextClips.map((c) =>
          c.trackId === rem.trackId && c.startTime > rem.startTime
            ? { ...c, startTime: Math.max(0, Number((c.startTime - rem.duration).toFixed(3))) }
            : c,
        );
      }
    }

    commitProjectChange({ ...project, clips: nextClips });
    setSelectedClipIds(new Set());
  }, [commitProjectChange, project, selectedClipIds, toolMode]);

  // Comprehensive NLE Keyboard Shortcuts (JKL, Space, Tools, Loop, Undo/Redo, Copy/Paste)
  useEffect(() => {
    const matchCombo = (e: KeyboardEvent, target: string): boolean => {
      const norm = target.toLowerCase();
      const parts = norm.split('+');
      const keyName = parts[parts.length - 1];
      const needCtrl = parts.includes('ctrl');
      const needShift = parts.includes('shift');
      const pressed = e.key === ' ' ? 'space' : e.key.toLowerCase();
      return (
        pressed === keyName &&
        Boolean(e.ctrlKey || e.metaKey) === needCtrl &&
        Boolean(e.shiftKey) === needShift
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (matchCombo(e, shortcuts.playPause)) {
        e.preventDefault();
        setIsPlaying((p) => !p);
        setPlaybackRate(1);
      } else if (matchCombo(e, shortcuts.shuttleReverse)) {
        e.preventDefault();
        setIsPlaying(true);
        setPlaybackRate((r) => (r >= 0 ? -1 : Math.max(-4, r * 2)));
      } else if (matchCombo(e, shortcuts.shuttlePause)) {
        e.preventDefault();
        setIsPlaying(false);
        setPlaybackRate(1);
      } else if (matchCombo(e, shortcuts.shuttleForward)) {
        e.preventDefault();
        setIsPlaying(true);
        setPlaybackRate((r) => (r <= 0 ? 1 : Math.min(4, r * 2)));
      } else if (matchCombo(e, shortcuts.toolSelect)) {
        setToolMode('select');
      } else if (matchCombo(e, shortcuts.toolRazor)) {
        setToolMode('razor');
      } else if (matchCombo(e, shortcuts.toolRipple)) {
        setToolMode('ripple');
      } else if (matchCombo(e, shortcuts.toolRoll)) {
        setToolMode('roll');
      } else if (matchCombo(e, shortcuts.toolSlip)) {
        setToolMode('slip');
      } else if (matchCombo(e, shortcuts.toolSlide)) {
        setToolMode('slide');
      } else if (matchCombo(e, shortcuts.setLoopIn)) {
        commitProjectChange({ ...project, loopIn: Number(currentTime.toFixed(2)), loopEnabled: true }, false);
      } else if (matchCombo(e, shortcuts.setLoopOut)) {
        commitProjectChange({ ...project, loopOut: Number(currentTime.toFixed(2)), loopEnabled: true }, false);
      } else if (matchCombo(e, shortcuts.toggleLoop)) {
        commitProjectChange({ ...project, loopEnabled: !project.loopEnabled }, false);
      } else if (matchCombo(e, shortcuts.addMarker)) {
        commitProjectChange({
          ...project,
          markers: [
            ...project.markers,
            { id: generateId('mrk'), time: Number(currentTime.toFixed(2)), label: `Beat ${project.markers.length + 1}`, kind: 'beat' },
          ],
        });
      } else if (matchCombo(e, shortcuts.undo)) {
        e.preventDefault();
        handleUndo();
      } else if (matchCombo(e, shortcuts.redo)) {
        e.preventDefault();
        handleRedo();
      } else if (matchCombo(e, shortcuts.copyClip)) {
        e.preventDefault();
        handleCopyClips();
      } else if (matchCombo(e, shortcuts.pasteClip)) {
        e.preventDefault();
        handlePasteClips();
      } else if (matchCombo(e, shortcuts.groupClips)) {
        e.preventDefault();
        handleGroupToggle();
      } else if (e.key === 'Backspace' || matchCombo(e, shortcuts.deleteClip)) {
        handleDeleteSelectedClips();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentTime((t) => Math.max(0, t - 1 / (project.settings.fps || 60)));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentTime((t) => Math.min(project.settings.durationSec, t + 1 / (project.settings.fps || 60)));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        onCreateCheckpoint(`Manual Save (${versions.length + 1})`, 'manual');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortcuts,
    project,
    currentTime,
    versions.length,
    commitProjectChange,
    handleUndo,
    handleRedo,
    handleCopyClips,
    handlePasteClips,
    handleGroupToggle,
    handleDeleteSelectedClips,
    onCreateCheckpoint,
  ]);

  const appendMediaItems = useCallback(
    (items: MediaManifestItem[]) => {
      if (items.length === 0) return;
      commitProjectChange({
        ...project,
        mediaManifest: [...items, ...project.mediaManifest],
      });
    },
    [commitProjectChange, project],
  );

  const handleFilesImport = async (files: FileList | File[], folder?: string) => {
    setImportError(null);
    const arr = Array.from(files);
    if (arr.length === 0) return;
    try {
      const imported = await processImportedFiles(arr, { folder });
      if (imported.length === 0) {
        setImportError(
          'Unsupported file type. Drop MP4, MKV, WebM, MP3, WAV, FLAC, PNG, or JPG files.',
        );
        return;
      }
      appendMediaItems(imported);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import media.');
    }
  };

  const handleGenerateProxy = async (item: MediaManifestItem) => {
    if (item.kind !== 'video') return;
    setImportError(null);
    setProxyProgress((p) => ({ ...p, [item.id]: 1 }));

    const markingGenerating: AmvProject = {
      ...project,
      mediaManifest: project.mediaManifest.map((m) =>
        m.id === item.id ? { ...m, proxyStatus: 'generating' as const } : m,
      ),
    };
    onUpdateProject(markingGenerating);

    try {
      const { proxySizeBytes } = await generateVideoProxy(item, (pct) => {
        setProxyProgress((p) => ({ ...p, [item.id]: pct }));
      });
      commitProjectChange(
        {
          ...markingGenerating,
          mediaManifest: markingGenerating.mediaManifest.map((m) =>
            m.id === item.id ? { ...m, proxyStatus: 'ready' as const, proxySizeBytes } : m,
          ),
        },
        false,
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Proxy generation failed.');
      commitProjectChange(
        {
          ...markingGenerating,
          mediaManifest: markingGenerating.mediaManifest.map((m) =>
            m.id === item.id ? { ...m, proxyStatus: 'failed' as const } : m,
          ),
        },
        false,
      );
    } finally {
      setProxyProgress((p) => {
        const next = { ...p };
        delete next[item.id];
        return next;
      });
    }
  };

  const addClipToTrack = (media: MediaManifestItem, targetTrackId?: string, atTime?: number) => {
    const desiredType = media.kind === 'audio' ? 'audio' : 'video';
    const track =
      project.tracks.find((t) => t.id === targetTrackId && !t.locked) ||
      project.tracks.find((t) => t.type === desiredType && !t.locked);

    if (!track) {
      setImportError(`No unlocked ${desiredType} track available.`);
      return;
    }

    const startTime =
      atTime !== undefined
        ? Math.max(0, Math.min(project.settings.durationSec - 0.5, atTime))
        : currentTime;

    const clipDuration = Math.min(
      Math.max(1, media.durationSec || 5),
      Math.max(1, project.settings.durationSec - startTime),
    );

    const newClip: Clip = {
      id: generateId('clip'),
      trackId: track.id,
      mediaId: media.id,
      name: media.name,
      startTime: Number(startTime.toFixed(2)),
      duration: Number(clipDuration.toFixed(2)),
      inPoint: 0,
      color: track.color || (media.kind === 'audio' ? '#0284C7' : media.kind === 'image-sequence' ? '#D97706' : '#E11D48'),
    };

    commitProjectChange({
      ...project,
      clips: [...project.clips, newClip],
    });
    setSelectedClipIds(new Set([newClip.id]));
  };

  const handleJumpToMediaUsage = (mediaId: string) => {
    const matching = project.clips.filter((c) => c.mediaId === mediaId);
    if (matching.length === 0) return;
    setSelectedClipIds(new Set(matching.map((c) => c.id)));
    setCurrentTime(matching[0].startTime);
  };

  const handleUpdateMediaItem = (updatedItem: MediaManifestItem) => {
    commitProjectChange({
      ...project,
      mediaManifest: project.mediaManifest.map((m) => (m.id === updatedItem.id ? updatedItem : m)),
    });
  };

  const handleSaveSettings = (updates: {
    name: string;
    settings: ProjectSettings;
    cloudSynced: boolean;
  }) => {
    commitProjectChange({
      ...project,
      name: updates.name,
      settings: updates.settings,
      cloudSynced: updates.cloudSynced,
      ownerId: updates.cloudSynced && user ? user.uid : project.ownerId,
    });
  };

  const lastSavedText = new Date(project.lastSavedAtMs).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div
      className="h-screen bg-[#0B0D11] text-slate-100 flex flex-col overflow-hidden"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDraggingMedia(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDraggingMedia(false);
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          setIsDraggingMedia(false);
          handleFilesImport(e.dataTransfer.files);
        }
      }}
    >
      {/* Top Studio Bar */}
      <header className="h-14 shrink-0 bg-[#13161D] border-b border-white/[0.08] px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-[#0B0D11] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Projects
          </button>

          <div className="min-w-0 flex items-center gap-2">
            <h1 className="text-sm font-semibold text-white truncate max-w-[220px]">
              {project.name}
            </h1>
            <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap hidden sm:inline">
              · {saveStatus === 'saving' ? 'Saving...' : saveStatus === 'dirty' ? 'Unsaved edits' : `Saved ${lastSavedText}`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 overflow-x-auto">
          {offlineCount > 0 && (
            <button
              type="button"
              onClick={() => setShowRelinkModal(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-amber-500/15 border border-amber-500/35 text-amber-300 rounded-lg transition-colors whitespace-nowrap"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Relink ({offlineCount})
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowShortcutsModal(true)}
            title="Keyboard Shortcut Editor"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#0B0D11] hover:bg-white/5 border border-white/10 text-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Keyboard className="w-3.5 h-3.5 text-slate-400" />
            Keys
          </button>

          <button
            type="button"
            onClick={() => setShowHistoryDrawer(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#0B0D11] hover:bg-white/5 border border-white/10 text-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <History className="w-3.5 h-3.5 text-slate-400" />
            History ({versions.length})
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#0B0D11] hover:bg-white/5 border border-white/10 text-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Sliders className="w-3.5 h-3.5 text-slate-400" />
            Settings
          </button>

          <button
            type="button"
            onClick={onOpenStorageMonitor}
            title="Browser Storage Usage"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#0B0D11] hover:bg-white/5 border border-white/10 text-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <HardDrive className="w-3.5 h-3.5 text-slate-400" />
            Storage
          </button>

          <button
            type="button"
            onClick={() => onExportProject(project)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#0B0D11] hover:bg-white/5 border border-white/10 text-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-400" />
            Export .koma
          </button>

          <button
            type="button"
            onClick={() => onCreateCheckpoint(`Checkpoint ${versions.length + 1}`, 'manual')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-colors whitespace-nowrap"
          >
            {project.cloudSynced ? <Cloud className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            Save Snapshot
          </button>
        </div>
      </header>

      {/* Drag-drop media overlay */}
      {isDraggingMedia && (
        <div className="fixed inset-0 z-40 bg-black/75 border-2 border-dashed border-rose-500 flex items-center justify-center pointer-events-none">
          <div className="bg-[#13161D] px-6 py-5 rounded-xl border border-white/10 text-center space-y-1.5">
            <Upload className="w-6 h-6 text-rose-400 mx-auto" />
            <div className="text-sm font-medium text-white">
              Drop MP4, MKV, WebM, MP3, WAV, FLAC, PNG or JPG
            </div>
            <div className="text-xs text-slate-400">
              Files will be processed and stored in your local Media Bin
            </div>
          </div>
        </div>
      )}

      {/* Main Split: Media Bin + Program Monitor */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 overflow-hidden">
        <MediaBinPanel
          mediaManifest={project.mediaManifest}
          clips={project.clips}
          folders={project.folders || []}
          proxyProgress={proxyProgress}
          importError={importError}
          onClearError={() => setImportError(null)}
          onImportFiles={handleFilesImport}
          onOpenSeqModal={() => setShowSeqModal(true)}
          onOpenUrlModal={() => setShowUrlModal(true)}
          onOpenRelinkModal={() => setShowRelinkModal(true)}
          onGenerateProxy={handleGenerateProxy}
          onAddClipToTrack={(item) => addClipToTrack(item)}
          onStartDragMedia={(id) => {
            dragMediaIdRef.current = id;
          }}
          onUpdateManifest={(nextManifest, nextFolders) =>
            commitProjectChange({
              ...project,
              mediaManifest: nextManifest,
              folders: nextFolders ?? project.folders,
            })
          }
          onJumpToMediaUsage={handleJumpToMediaUsage}
        />

        <section className="lg:col-span-4 xl:col-span-5 min-h-0 flex flex-col">
          <ProgramMonitor
            project={project}
            currentTime={currentTime}
            isPlaying={isPlaying}
            playbackRate={playbackRate}
            useProxies={useProxies}
            onTogglePlay={() => {
              setIsPlaying((p) => !p);
              setPlaybackRate(1);
            }}
            onSeek={(t) => setCurrentTime(t)}
            onToggleProxies={() => setUseProxies((v) => !v)}
          />
        </section>

        <aside className="lg:col-span-4 xl:col-span-4 min-h-0 flex flex-col gap-2">
          <div className="flex items-center p-1 bg-[#13161D] border border-white/[0.08] rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setInspectorTab('transform')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                inspectorTab === 'transform'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              Transform &amp; FX
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('beat-audio')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                inspectorTab === 'beat-audio'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Music2 className="w-3.5 h-3.5" />
              Beat &amp; Audio
            </button>
          </div>

          <div className="flex-1 min-h-0">
            {inspectorTab === 'transform' ? (
              <TransformPanel
                project={project}
                currentTime={currentTime}
                selectedClips={selectedClips}
                onSeek={(t) => setCurrentTime(t)}
                onUpdateProject={commitProjectChange}
              />
            ) : (
              <BeatAudioPanel
                project={project}
                currentTime={currentTime}
                selectedClips={selectedClips}
                onSeek={(t) => setCurrentTime(t)}
                onUpdateProject={commitProjectChange}
              />
            )}
          </div>
        </aside>
      </div>

      {/* Bottom: Pro NLE Multi-Track Timeline */}
      <TimelinePanel
        project={project}
        currentTime={currentTime}
        isPlaying={isPlaying}
        toolMode={toolMode}
        selectedClipIds={selectedClipIds}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        hasClipboard={clipboardClips.length > 0}
        onChangeToolMode={setToolMode}
        onSelectClips={setSelectedClipIds}
        onSeek={(t) => setCurrentTime(t)}
        onUpdateProject={commitProjectChange}
        onAddClipToTrack={addClipToTrack}
        onDropMediaIdRef={dragMediaIdRef}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onCopyClips={handleCopyClips}
        onPasteClips={handlePasteClips}
        onGroupToggle={handleGroupToggle}
        onCreateNestedSequence={handleCreateNestedSequence}
        onDeleteSelectedClips={handleDeleteSelectedClips}
        onOpenCommentsDrawer={() => setShowCommentsDrawer(true)}
      />

      {/* Editor Modals & Drawers */}
      <UrlImportModal
        isOpen={showUrlModal}
        onClose={() => setShowUrlModal(false)}
        onImported={appendMediaItems}
      />

      <ImageSequenceModal
        isOpen={showSeqModal}
        onClose={() => setShowSeqModal(false)}
        onImported={appendMediaItems}
      />

      <MediaRelinkModal
        isOpen={showRelinkModal}
        mediaManifest={project.mediaManifest}
        onClose={() => setShowRelinkModal(false)}
        onUpdateMediaItem={handleUpdateMediaItem}
      />

      <ProjectSettingsModal
        isOpen={showSettingsModal}
        project={project}
        isSignedIn={Boolean(user)}
        onClose={() => setShowSettingsModal(false)}
        onSave={handleSaveSettings}
      />

      <VersionHistoryDrawer
        isOpen={showHistoryDrawer}
        versions={versions}
        onClose={() => setShowHistoryDrawer(false)}
        onCreateCheckpoint={(label) => onCreateCheckpoint(label, 'manual')}
        onRestoreVersion={(ver) => {
          onRestoreVersion(ver);
          setShowHistoryDrawer(false);
        }}
      />

      <KeyboardShortcutsModal
        isOpen={showShortcutsModal}
        shortcuts={shortcuts}
        onClose={() => setShowShortcutsModal(false)}
        onChangeShortcuts={setShortcuts}
      />

      <TimelineCommentsDrawer
        isOpen={showCommentsDrawer}
        markers={project.markers}
        currentTime={currentTime}
        onClose={() => setShowCommentsDrawer(false)}
        onSeek={(t) => setCurrentTime(t)}
        onAddComment={(time, label, commentText) =>
          commitProjectChange({
            ...project,
            markers: [
              ...project.markers,
              {
                id: generateId('cmt'),
                time: Number(time.toFixed(2)),
                label,
                kind: 'comment',
                commentText,
                resolved: false,
              },
            ],
          })
        }
        onToggleResolved={(markerId) =>
          commitProjectChange({
            ...project,
            markers: project.markers.map((m) =>
              m.id === markerId ? { ...m, resolved: !m.resolved } : m,
            ),
          })
        }
        onDeleteMarker={(markerId) =>
          commitProjectChange({
            ...project,
            markers: project.markers.filter((m) => m.id !== markerId),
          })
        }
      />
    </div>
  );
}

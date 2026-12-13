import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Cloud,
  Cpu,
  Download,
  Film,
  HardDrive,
  History,
  Keyboard,
  Lock,
  MessageSquare,
  Move,
  Music2,
  Plus,
  Settings,
  Sliders,
  Sparkles,
  Type,
  Upload,
} from 'lucide-react';
import { ThemeToggleButton } from '../lib/theme';
import { AiDirectorPanel } from './AiDirectorPanel';
import { BeatAudioPanel } from './BeatAudioPanel';
import { EditingAiChatPanel } from './EditingAiChatPanel';
import { EffectsColorPanel } from './EffectsColorPanel';
import { ExportModal } from './ExportModal';
import { generateVideoProxy, processImportedFiles } from '../lib/mediaProcessor';
import { getPerformanceProfile } from '../lib/performance';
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
import type { SettingsSectionId } from './SettingsPage';
import { KeyboardShortcutsModal, TimelineCommentsDrawer } from './StudioToolModals';
import { TextOverlayPanel } from './TextOverlayPanel';
import { TimelinePanel } from './TimelinePanel';
import { TransformPanel } from './TransformPanel';
import { VersionHistoryDrawer } from './VersionHistoryDrawer';

interface StudioWorkspaceProps {
  project: AmvProject;
  versions: ProjectVersion[];
  user: User | null;
  saveStatus: 'saved' | 'saving' | 'dirty';
  isPro: boolean;
  lowRam: boolean;
  onToggleLowRam: () => void;
  onOpenProModal: () => void;
  onOpenSettings: (section?: SettingsSectionId) => void;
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
  isPro,
  lowRam,
  onToggleLowRam,
  onOpenProModal,
  onOpenSettings,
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

  const profile = getPerformanceProfile(lowRam);

  // Bounded Undo/Redo stack (15 steps in 4 GB Eco Mode, 30 standard)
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
  const [showExportModal, setShowExportModal] = useState(false);
  const [showAiChat, setShowAiChat] = useState(false);
  const [recentActions, setRecentActions] = useState<string[]>([]);
  const [inspectorTab, setInspectorTab] = useState<
    'transform' | 'fx-color' | 'text-gfx' | 'beat-audio' | 'ai-director'
  >('transform');

  const dragMediaIdRef = useRef<string | null>(null);
  const effectiveAiChatOpen = showAiChat && !lowRam;

  const logEditAction = useCallback(
    (summary: string) => {
      if (lowRam) return;
      const stamp = new Date().toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setRecentActions((prev) => [...prev.slice(-14), `${stamp} · ${summary}`]);
    },
    [lowRam],
  );

  const handleToggleLowRam = useCallback(() => {
    if (!lowRam) {
      setShowAiChat(false);
    }
    onToggleLowRam();
  }, [lowRam, onToggleLowRam]);

  const offlineCount = project.mediaManifest.filter((m) => m.needsRelink).length;
  const selectedClips = project.clips.filter((c) => selectedClipIds.has(c.id));

  const commitProjectChange = useCallback(
    (updated: AmvProject, recordUndo = true) => {
      if (recordUndo) {
        setUndoStack((prev) => [...prev.slice(-(profile.maxUndoSteps - 1)), project]);
        setRedoStack([]);
        if (!lowRam) {
          logEditAction(
            `Updated timeline (${updated.clips.length} clips, ${updated.markers.length} markers, tool: ${toolMode})`,
          );
        }
      }
      onUpdateProject({ ...updated, updatedAtMs: Date.now() });
    },
    [logEditAction, lowRam, onUpdateProject, profile.maxUndoSteps, project, toolMode],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r.slice(-(profile.maxUndoSteps - 1)), project]);
    logEditAction('Undo previous edit');
    onUpdateProject({ ...prev, updatedAtMs: Date.now() });
  }, [logEditAction, onUpdateProject, profile.maxUndoSteps, project, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u.slice(-(profile.maxUndoSteps - 1)), project]);
    logEditAction('Redo edit');
    onUpdateProject({ ...next, updatedAtMs: Date.now() });
  }, [logEditAction, onUpdateProject, profile.maxUndoSteps, project, redoStack]);

  // Playback loop supporting JKL shuttle speeds, Loop Region, and Eco FPS throttling
  useEffect(() => {
    if (!isPlaying) return;
    const minFrameMs = 1000 / profile.previewMaxFps;
    let lastTick = performance.now();
    let lastCommit = lastTick;
    let pendingDt = 0;
    let raf = 0;

    const tick = (now: number) => {
      pendingDt += ((now - lastTick) / 1000) * playbackRate;
      lastTick = now;

      if (now - lastCommit >= minFrameMs) {
        const dt = pendingDt;
        pendingDt = 0;
        lastCommit = now;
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
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [
    isPlaying,
    playbackRate,
    profile.previewMaxFps,
    project.loopEnabled,
    project.loopIn,
    project.loopOut,
    project.settings.durationSec,
  ]);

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
      color: '#4F46E5',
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

  const handleFilesImport = useCallback(
    async (files: FileList | File[], folder?: string) => {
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
    },
    [appendMediaItems],
  );

  const handleGenerateProxy = useCallback(
    async (item: MediaManifestItem) => {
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
        const { proxySizeBytes } = await generateVideoProxy(
          item,
          (pct) => {
            setProxyProgress((p) => ({ ...p, [item.id]: pct }));
          },
          { lowRam },
        );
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
    },
    [commitProjectChange, lowRam, onUpdateProject, project],
  );

  const addClipToTrack = useCallback(
    (media: MediaManifestItem, targetTrackId?: string, atTime?: number) => {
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
        color:
          track.color ||
          (media.kind === 'audio'
            ? '#0284C7'
            : media.kind === 'image-sequence'
              ? '#D97706'
              : '#2563EB'),
      };

      commitProjectChange({
        ...project,
        clips: [...project.clips, newClip],
      });
      setSelectedClipIds(new Set([newClip.id]));
    },
    [commitProjectChange, currentTime, project],
  );

  const handleJumpToMediaUsage = useCallback(
    (mediaId: string) => {
      const matching = project.clips.filter((c) => c.mediaId === mediaId);
      if (matching.length === 0) return;
      setSelectedClipIds(new Set(matching.map((c) => c.id)));
      setCurrentTime(matching[0].startTime);
    },
    [project.clips],
  );

  const handleClearImportError = useCallback(() => setImportError(null), []);
  const handleOpenSeqModal = useCallback(() => setShowSeqModal(true), []);
  const handleOpenUrlModal = useCallback(() => setShowUrlModal(true), []);
  const handleOpenRelinkModal = useCallback(() => setShowRelinkModal(true), []);
  const handleAddMediaToTrack = useCallback((item: MediaManifestItem) => addClipToTrack(item), [addClipToTrack]);
  const handleStartDragMedia = useCallback((id: string) => {
    dragMediaIdRef.current = id;
  }, []);
  const handleUpdateManifest = useCallback(
    (nextManifest: MediaManifestItem[], nextFolders?: string[]) =>
      commitProjectChange({
        ...project,
        mediaManifest: nextManifest,
        folders: nextFolders ?? project.folders,
      }),
    [commitProjectChange, project],
  );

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
      className="h-screen koma-canvas bg-zinc-50 dark:bg-[#0B0C0E] text-zinc-900 dark:text-zinc-100 flex flex-col overflow-hidden"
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
      <header className="h-14 shrink-0 koma-header bg-white dark:bg-[#121317] border-b border-zinc-200 dark:border-white/[0.08] px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white bg-zinc-100 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Projects
          </button>

          <div className="min-w-0 flex items-center gap-2">
            <h1 className="text-sm font-semibold text-zinc-950 dark:text-white truncate max-w-[220px]">
              {project.name}
            </h1>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap hidden sm:inline">
              · {saveStatus === 'saving' ? 'Saving...' : saveStatus === 'dirty' ? 'Unsaved edits' : `Saved ${lastSavedText}`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto">
          {offlineCount > 0 && (
            <button
              type="button"
              onClick={() => setShowRelinkModal(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Relink ({offlineCount})
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowShortcutsModal(true)}
            title="Keyboard Shortcut Editor"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Keyboard className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
            Keys
          </button>

          <button
            type="button"
            onClick={() => setShowHistoryDrawer(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <History className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
            History ({versions.length})
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            title="Sequence resolution, FPS, and cloud sync settings"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Sliders className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
            Sequence
          </button>

          <button
            type="button"
            onClick={() => onOpenSettings('palette')}
            title="Studio Settings, Plan & Custom Palettes"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Settings className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
            Settings
          </button>

          <button
            type="button"
            onClick={onOpenStorageMonitor}
            title="Browser Storage Usage"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <HardDrive className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
            Storage
          </button>

          <button
            type="button"
            onClick={() => onExportProject(project)}
            title="Export editable .koma.json project archive"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
            .koma
          </button>

          <button
            type="button"
            onClick={handleToggleLowRam}
            title={
              lowRam
                ? '4 GB RAM Eco Mode ON (24fps preview, lighter proxies & AI Chat disabled)'
                : 'Enable 4 GB RAM Eco Mode'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              lowRam
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                : 'bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            {lowRam ? 'Eco 4GB' : 'Std'}
          </button>

          <button
            type="button"
            disabled={lowRam}
            onClick={() => setShowAiChat((v) => !v)}
            title={
              lowRam
                ? 'AI Edit Coach is disabled while Eco 4GB mode is active'
                : isPro
                  ? 'Toggle Side-by-Side AI Edit Coach'
                  : 'AI Edit Coach (KomaEdit Pro)'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
              effectiveAiChatOpen
                ? 'bg-blue-600/15 border-blue-500/40 text-blue-700 dark:text-blue-300'
                : 'bg-zinc-100 dark:bg-[#0B0C0E] hover:bg-zinc-200 dark:hover:bg-white/5 border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200'
            }`}
          >
            {isPro || lowRam ? (
              <MessageSquare className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            )}
            <span>AI Chat</span>
          </button>

          <ThemeToggleButton />

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="koma-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Film className="w-3.5 h-3.5" />
            Export
          </button>

          <button
            type="button"
            onClick={() => onCreateCheckpoint(`Checkpoint ${versions.length + 1}`, 'manual')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {project.cloudSynced ? <Cloud className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            Save
          </button>
        </div>
      </header>

      {/* Drag-drop media overlay */}
      {isDraggingMedia && (
        <div className="fixed inset-0 z-40 bg-zinc-950/60 backdrop-blur-xs border-2 border-dashed border-blue-600 flex items-center justify-center pointer-events-none">
          <div className="bg-white dark:bg-[#121317] px-6 py-5 rounded-xl border border-zinc-200 dark:border-white/10 text-center space-y-1.5 shadow-xl">
            <Upload className="w-6 h-6 text-blue-600 dark:text-blue-400 mx-auto" />
            <div className="text-sm font-medium text-zinc-950 dark:text-white">
              Drop MP4, MKV, WebM, MP3, WAV, FLAC, PNG or JPG
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              Files will be processed and stored in your local Media Bin
            </div>
          </div>
        </div>
      )}

      {/* Main Workspace + Optional Side-by-Side AI Chat */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {/* Main Split: Media Bin + Program Monitor + Inspector */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 overflow-hidden">
        <MediaBinPanel
          mediaManifest={project.mediaManifest}
          clips={project.clips}
          folders={project.folders || []}
          proxyProgress={proxyProgress}
          importError={importError}
          lowRam={lowRam}
          onClearError={handleClearImportError}
          onImportFiles={handleFilesImport}
          onOpenSeqModal={handleOpenSeqModal}
          onOpenUrlModal={handleOpenUrlModal}
          onOpenRelinkModal={handleOpenRelinkModal}
          onGenerateProxy={handleGenerateProxy}
          onAddClipToTrack={handleAddMediaToTrack}
          onStartDragMedia={handleStartDragMedia}
          onUpdateManifest={handleUpdateManifest}
          onJumpToMediaUsage={handleJumpToMediaUsage}
        />

        <section className="lg:col-span-4 xl:col-span-5 min-h-0 flex flex-col">
          <ProgramMonitor
            project={project}
            currentTime={currentTime}
            isPlaying={isPlaying}
            playbackRate={playbackRate}
            useProxies={useProxies}
            lowRam={lowRam}
            onTogglePlay={() => {
              setIsPlaying((p) => !p);
              setPlaybackRate(1);
            }}
            onSeek={(t) => setCurrentTime(t)}
            onToggleProxies={() => setUseProxies((v) => !v)}
          />
        </section>

        <aside className="lg:col-span-4 xl:col-span-4 min-h-0 flex flex-col gap-2">
          <div className="grid grid-cols-5 gap-1 p-1 bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setInspectorTab('transform')}
              className={`inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap ${
                inspectorTab === 'transform'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <Move className="w-3 h-3" />
              Motion
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('fx-color')}
              className={`inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap ${
                inspectorTab === 'fx-color'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              FX/LUT
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('text-gfx')}
              className={`inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap ${
                inspectorTab === 'text-gfx'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <Type className="w-3 h-3" />
              Text
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('beat-audio')}
              className={`inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap ${
                inspectorTab === 'beat-audio'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <Music2 className="w-3 h-3" />
              Audio
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('ai-director')}
              className={`inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap ${
                inspectorTab === 'ai-director'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              {isPro ? (
                <Sparkles className="w-3 h-3" />
              ) : (
                <Lock className="w-3 h-3 text-blue-600 dark:text-blue-400" />
              )}
              AI
            </button>
          </div>

          <div className="flex-1 min-h-0">
            {inspectorTab === 'transform' && (
              <TransformPanel
                project={project}
                currentTime={currentTime}
                selectedClips={selectedClips}
                onSeek={(t) => setCurrentTime(t)}
                onUpdateProject={commitProjectChange}
              />
            )}
            {inspectorTab === 'fx-color' && (
              <EffectsColorPanel
                project={project}
                currentTime={currentTime}
                selectedClips={selectedClips}
                onSelectClips={setSelectedClipIds}
                onUpdateProject={commitProjectChange}
              />
            )}
            {inspectorTab === 'text-gfx' && (
              <TextOverlayPanel
                project={project}
                currentTime={currentTime}
                selectedClips={selectedClips}
                onSelectClips={setSelectedClipIds}
                onUpdateProject={commitProjectChange}
              />
            )}
            {inspectorTab === 'beat-audio' && (
              <BeatAudioPanel
                project={project}
                currentTime={currentTime}
                selectedClips={selectedClips}
                onSeek={(t) => setCurrentTime(t)}
                onUpdateProject={commitProjectChange}
              />
            )}
            {inspectorTab === 'ai-director' && (
              <AiDirectorPanel
                project={project}
                currentTime={currentTime}
                selectedClips={selectedClips}
                isPro={isPro}
                onOpenProModal={onOpenProModal}
                onSeek={(t) => setCurrentTime(t)}
                onSelectClips={setSelectedClipIds}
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
        </div>

        {effectiveAiChatOpen && (
          <EditingAiChatPanel
            project={project}
            currentTime={currentTime}
            selectedClips={selectedClips}
            toolMode={toolMode}
            recentActions={recentActions}
            isPro={isPro}
            lowRam={lowRam}
            onOpenProModal={onOpenProModal}
            onSeek={(t) => setCurrentTime(t)}
            onClose={() => setShowAiChat(false)}
          />
        )}
      </div>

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

      <ExportModal
        key={showExportModal ? `export-${lowRam}` : 'export-closed'}
        isOpen={showExportModal}
        project={project}
        currentTime={currentTime}
        lowRam={lowRam}
        onClose={() => setShowExportModal(false)}
      />
    </div>
  );
}

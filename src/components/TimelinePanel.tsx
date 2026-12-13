import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Flag,
  Group,
  Layers,
  Lock,
  Magnet,
  MessageSquare,
  MousePointer,
  MoveHorizontal,
  Redo2,
  Repeat,
  Scissors,
  Trash2,
  Undo2,
  Ungroup,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { buildBeatGridTimes } from '../lib/audioBeatEngine';
import { generateId } from '../lib/templates';
import type { AmvProject, Clip, EditToolMode, MediaManifestItem, Track } from '../types/amv';

interface TimelinePanelProps {
  project: AmvProject;
  currentTime: number;
  isPlaying: boolean;
  toolMode: EditToolMode;
  selectedClipIds: Set<string>;
  canUndo: boolean;
  canRedo: boolean;
  hasClipboard: boolean;
  onChangeToolMode: (mode: EditToolMode) => void;
  onSelectClips: (ids: Set<string>) => void;
  onSeek: (time: number) => void;
  onUpdateProject: (updated: AmvProject, recordUndo?: boolean) => void;
  onAddClipToTrack: (media: MediaManifestItem, trackId?: string, atTime?: number) => void;
  onDropMediaIdRef: React.MutableRefObject<string | null>;
  onUndo: () => void;
  onRedo: () => void;
  onCopyClips: () => void;
  onPasteClips: () => void;
  onGroupToggle: () => void;
  onCreateNestedSequence: () => void;
  onDeleteSelectedClips: () => void;
  onOpenCommentsDrawer: () => void;
}

const TRACK_COLORS = ['#2563EB', '#0284C7', '#059669', '#D97706', '#4F46E5', '#52525B'];

export const TimelinePanel = memo(function TimelinePanel({
  project,
  currentTime,
  isPlaying,
  toolMode,
  selectedClipIds,
  canUndo,
  canRedo,
  hasClipboard,
  onChangeToolMode,
  onSelectClips,
  onSeek,
  onUpdateProject,
  onAddClipToTrack,
  onDropMediaIdRef,
  onUndo,
  onRedo,
  onCopyClips,
  onPasteClips,
  onGroupToggle,
  onCreateNestedSequence,
  onDeleteSelectedClips,
  onOpenCommentsDrawer,
}: TimelinePanelProps) {
  const [pixelsPerSec, setPixelsPerSec] = useState(28);
  const [snapGrid, setSnapGrid] = useState(true);
  const [snapEdges, setSnapEdges] = useState(true);
  const [snapPlayhead, setSnapPlayhead] = useState(true);
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [trackSizePreset, setTrackSizePreset] = useState<'compact' | 'standard' | 'tall'>('standard');
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(900);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const rulerScrubbingRef = useRef(false);

  // Active drag operation ref
  const dragOpRef = useRef<{
    kind: 'move' | 'trim-left' | 'trim-right' | 'slip' | 'slide' | 'roll';
    clipId: string;
    trackId: string;
    startClientX: number;
    origClips: Clip[];
    undoRecorded?: boolean;
  } | null>(null);

  const trackHeightDefault =
    trackSizePreset === 'compact' ? 36 : trackSizePreset === 'tall' ? 74 : 50;

  const timelineWidthPx = Math.max(850, Math.ceil(project.settings.durationSec * pixelsPerSec));

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const updateWidth = () => setViewportWidth(el.clientWidth || 900);
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Follow playhead during playback
  useEffect(() => {
    if (!isPlaying || !followPlayhead) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const px = currentTime * pixelsPerSec;
    if (px < el.scrollLeft + 40 || px > el.scrollLeft + el.clientWidth - 80) {
      el.scrollLeft = Math.max(0, px - el.clientWidth * 0.25);
    }
  }, [currentTime, isPlaying, followPlayhead, pixelsPerSec]);

  const beatGrid = useMemo(() => {
    if (!project.beatGridVisible && !project.snapToBeats) return [];
    return buildBeatGridTimes(
      project.settings.durationSec,
      project.bpm || 128,
      project.beatOffsetSec || 0,
      project.beatsPerBar || 4,
      project.markers,
    );
  }, [
    project.beatGridVisible,
    project.snapToBeats,
    project.settings.durationSec,
    project.bpm,
    project.beatOffsetSec,
    project.beatsPerBar,
    project.markers,
  ]);

  const snapTime = (rawTime: number, excludeIds: Set<string>): number => {
    const thresholdSec = 9 / pixelsPerSec;
    let best = rawTime;
    let minDist = thresholdSec;

    const candidates: number[] = [];
    if (snapPlayhead) candidates.push(currentTime);
    if (snapGrid) {
      const step = pixelsPerSec >= 80 ? 1 / (project.settings.fps || 60) : pixelsPerSec >= 35 ? 0.5 : 1;
      candidates.push(Math.round(rawTime / step) * step);
    }
    if (project.snapToBeats) {
      for (const b of beatGrid) {
        candidates.push(b.time);
      }
    }
    if (snapEdges) {
      for (const c of project.clips) {
        if (!excludeIds.has(c.id)) {
          candidates.push(c.startTime, c.startTime + c.duration);
        }
      }
      for (const m of project.markers) {
        candidates.push(m.time);
      }
    }

    for (const cand of candidates) {
      const d = Math.abs(rawTime - cand);
      if (d < minDist) {
        minDist = d;
        best = cand;
      }
    }

    if (best !== rawTime && (snapEdges || snapPlayhead || project.snapToBeats)) {
      setSnapGuideTime(best);
    } else {
      setSnapGuideTime(null);
    }

    return Math.max(0, Math.min(project.settings.durationSec, Number(best.toFixed(3))));
  };

  // Global mouse move / up for ruler scrubbing and clip dragging/trimming
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (rulerScrubbingRef.current && scrollContainerRef.current) {
        const rect = scrollContainerRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left + scrollContainerRef.current.scrollLeft;
        const frameStep = 1 / (project.settings.fps || 60);
        const raw = Math.max(0, Math.min(project.settings.durationSec, x / pixelsPerSec));
        onSeek(Math.round(raw / frameStep) * frameStep);
        return;
      }

      const op = dragOpRef.current;
      if (!op) return;
      const dxSec = (e.clientX - op.startClientX) / pixelsPerSec;
      const origTarget = op.origClips.find((c) => c.id === op.clipId);
      if (!origTarget) return;
      const shouldRecordUndo = !op.undoRecorded && Math.abs(e.clientX - op.startClientX) >= 2;
      if (shouldRecordUndo) op.undoRecorded = true;

      if (op.kind === 'move') {
        const movingIds = new Set(
          op.origClips
            .filter((c) => c.id === op.clipId || selectedClipIds.has(c.id) || (origTarget.groupId && c.groupId === origTarget.groupId))
            .map((c) => c.id),
        );
        const snappedStart = snapTime(origTarget.startTime + dxSec, movingIds);
        const actualDelta = snappedStart - origTarget.startTime;

        const nextClips = op.origClips.map((c) => {
          if (!movingIds.has(c.id)) return c;
          const nextStart = Math.max(0, Math.min(project.settings.durationSec - c.duration, c.startTime + actualDelta));
          return { ...c, startTime: Number(nextStart.toFixed(3)) };
        });
        onUpdateProject({ ...project, clips: nextClips }, shouldRecordUndo);
      } else if (op.kind === 'trim-left') {
        const exclude = new Set([origTarget.id]);
        const newStart = snapTime(
          Math.max(0, Math.min(origTarget.startTime + origTarget.duration - 0.25, origTarget.startTime + dxSec)),
          exclude,
        );
        const delta = newStart - origTarget.startTime;
        const nextDur = Number((origTarget.duration - delta).toFixed(3));
        const nextIn = Math.max(0, Number((origTarget.inPoint + delta).toFixed(3)));

        let nextClips = op.origClips.map((c) =>
          c.id === origTarget.id ? { ...c, startTime: newStart, duration: nextDur, inPoint: nextIn } : c,
        );

        if (toolMode === 'ripple') {
          nextClips = nextClips.map((c) => {
            if (c.trackId === origTarget.trackId && c.id !== origTarget.id && c.startTime >= origTarget.startTime) {
              return { ...c, startTime: Math.max(0, Number((c.startTime - delta).toFixed(3))) };
            }
            return c;
          });
          nextClips = nextClips.map((c) =>
            c.id === origTarget.id ? { ...c, startTime: origTarget.startTime } : c,
          );
        }

        onUpdateProject({ ...project, clips: nextClips }, shouldRecordUndo);
      } else if (op.kind === 'trim-right') {
        const exclude = new Set([origTarget.id]);
        const newEnd = snapTime(
          Math.max(origTarget.startTime + 0.25, Math.min(project.settings.durationSec, origTarget.startTime + origTarget.duration + dxSec)),
          exclude,
        );
        const newDur = Number((newEnd - origTarget.startTime).toFixed(3));
        const delta = newDur - origTarget.duration;

        let nextClips = op.origClips.map((c) =>
          c.id === origTarget.id ? { ...c, duration: newDur } : c,
        );

        if (toolMode === 'ripple') {
          nextClips = nextClips.map((c) => {
            if (c.trackId === origTarget.trackId && c.id !== origTarget.id && c.startTime >= origTarget.startTime + origTarget.duration - 0.05) {
              return { ...c, startTime: Math.max(0, Number((c.startTime + delta).toFixed(3))) };
            }
            return c;
          });
        } else if (toolMode === 'roll') {
          const neighbor = op.origClips.find(
            (c) =>
              c.trackId === origTarget.trackId &&
              c.id !== origTarget.id &&
              Math.abs(c.startTime - (origTarget.startTime + origTarget.duration)) < 0.15,
          );
          if (neighbor) {
            const neighborNewStart = Math.max(
              origTarget.startTime + 0.25,
              Math.min(neighbor.startTime + neighbor.duration - 0.25, neighbor.startTime + delta),
            );
            const actualDelta = neighborNewStart - neighbor.startTime;
            nextClips = nextClips.map((c) => {
              if (c.id === origTarget.id) {
                return { ...c, duration: Number((origTarget.duration + actualDelta).toFixed(3)) };
              }
              if (c.id === neighbor.id) {
                return {
                  ...c,
                  startTime: neighborNewStart,
                  duration: Number((neighbor.duration - actualDelta).toFixed(3)),
                  inPoint: Math.max(0, Number((neighbor.inPoint + actualDelta).toFixed(3))),
                };
              }
              return c;
            });
          }
        }

        onUpdateProject({ ...project, clips: nextClips }, shouldRecordUndo);
      } else if (op.kind === 'slip') {
        const media = project.mediaManifest.find((m) => m.id === origTarget.mediaId);
        const maxIn = Math.max(0, (media?.durationSec || 60) - origTarget.duration);
        const nextIn = Math.max(0, Math.min(maxIn, Number((origTarget.inPoint - dxSec).toFixed(3))));
        const nextClips = op.origClips.map((c) =>
          c.id === origTarget.id ? { ...c, inPoint: nextIn } : c,
        );
        onUpdateProject({ ...project, clips: nextClips }, shouldRecordUndo);
      } else if (op.kind === 'slide') {
        const trackClips = op.origClips
          .filter((c) => c.trackId === origTarget.trackId)
          .sort((a, b) => a.startTime - b.startTime);
        const idx = trackClips.findIndex((c) => c.id === origTarget.id);
        const leftNeighbor = idx > 0 ? trackClips[idx - 1] : null;
        const rightNeighbor = idx < trackClips.length - 1 ? trackClips[idx + 1] : null;

        const minStart = leftNeighbor ? leftNeighbor.startTime + 0.25 : 0;
        const maxStart = rightNeighbor
          ? rightNeighbor.startTime + rightNeighbor.duration - origTarget.duration - 0.25
          : project.settings.durationSec - origTarget.duration;

        const nextStart = Math.max(minStart, Math.min(maxStart, Number((origTarget.startTime + dxSec).toFixed(3))));
        const delta = nextStart - origTarget.startTime;

        const nextClips = op.origClips.map((c) => {
          if (c.id === origTarget.id) return { ...c, startTime: nextStart };
          if (leftNeighbor && c.id === leftNeighbor.id && Math.abs((leftNeighbor.startTime + leftNeighbor.duration) - origTarget.startTime) < 0.15) {
            return { ...c, duration: Math.max(0.25, Number((leftNeighbor.duration + delta).toFixed(3))) };
          }
          if (rightNeighbor && c.id === rightNeighbor.id && Math.abs(rightNeighbor.startTime - (origTarget.startTime + origTarget.duration)) < 0.15) {
            return {
              ...c,
              startTime: Number((rightNeighbor.startTime + delta).toFixed(3)),
              duration: Math.max(0.25, Number((rightNeighbor.duration - delta).toFixed(3))),
              inPoint: Math.max(0, Number((rightNeighbor.inPoint + delta).toFixed(3))),
            };
          }
          return c;
        });
        onUpdateProject({ ...project, clips: nextClips }, shouldRecordUndo);
      }
    };

    const handleMouseUp = () => {
      if (dragOpRef.current) {
        dragOpRef.current = null;
        setSnapGuideTime(null);
      }
      rulerScrubbingRef.current = false;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [pixelsPerSec, project, selectedClipIds, toolMode, snapGrid, snapEdges, snapPlayhead, beatGrid, currentTime, onSeek, onUpdateProject]);

  const handleRazorClickOnClip = (clip: Clip, e: React.MouseEvent<HTMLDivElement>) => {
    const track = project.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;
    const laneEl = e.currentTarget.parentElement;
    if (!laneEl) return;
    const rect = laneEl.getBoundingClientRect();
    const clickSec = Math.max(0, (e.clientX - rect.left) / pixelsPerSec);
    if (clickSec <= clip.startTime + 0.12 || clickSec >= clip.startTime + clip.duration - 0.12) {
      return;
    }

    const firstDur = Number((clickSec - clip.startTime).toFixed(3));
    const secondDur = Number((clip.duration - firstDur).toFixed(3));
    const firstClip: Clip = { ...clip, duration: firstDur };
    const secondClip: Clip = {
      ...clip,
      id: generateId('clip'),
      startTime: Number(clickSec.toFixed(3)),
      duration: secondDur,
      inPoint: Number((clip.inPoint + firstDur).toFixed(3)),
    };

    onUpdateProject(
      {
        ...project,
        clips: project.clips.flatMap((c) => (c.id === clip.id ? [firstClip, secondClip] : [c])),
      },
      true,
    );
    onSelectClips(new Set([secondClip.id]));
  };

  const handleAddTrack = (type: Track['type']) => {
    const count = project.tracks.filter((t) => t.type === type).length + 1;
    const prefix = type === 'video' ? 'V' : type === 'audio' ? 'A' : 'T';
    const color = type === 'video' ? '#2563EB' : type === 'audio' ? '#0284C7' : '#D97706';
    const newTrack: Track = {
      id: generateId(prefix.toLowerCase()),
      name: `${prefix}${count} · ${type === 'video' ? 'Video' : type === 'audio' ? 'Audio' : 'Text'}`,
      type,
      muted: false,
      solo: false,
      visible: true,
      locked: false,
      color,
    };
    onUpdateProject(
      {
        ...project,
        tracks: type === 'audio' ? [...project.tracks, newTrack] : [newTrack, ...project.tracks],
      },
      true,
    );
  };

  const handleMoveTrack = (trackId: string, dir: -1 | 1) => {
    const idx = project.tracks.findIndex((t) => t.id === trackId);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= project.tracks.length) return;
    const next = [...project.tracks];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    onUpdateProject({ ...project, tracks: next }, true);
  };

  const handleAddMarker = (kind: 'beat' | 'section' | 'cut') => {
    onUpdateProject(
      {
        ...project,
        markers: [
          ...project.markers,
          {
            id: generateId('mrk'),
            time: Number(currentTime.toFixed(2)),
            label: `${kind === 'beat' ? 'Beat' : kind === 'cut' ? 'Cut' : 'Section'} ${project.markers.length + 1}`,
            kind,
          },
        ],
      },
      true,
    );
  };

  const handleSetLoopIn = () => {
    onUpdateProject(
      {
        ...project,
        loopIn: Number(currentTime.toFixed(2)),
        loopOut:
          project.loopOut !== null && project.loopOut !== undefined && project.loopOut > currentTime
            ? project.loopOut
            : Math.min(project.settings.durationSec, Number((currentTime + 5).toFixed(2))),
        loopEnabled: true,
      },
      false,
    );
  };

  const handleSetLoopOut = () => {
    const start = project.loopIn ?? 0;
    onUpdateProject(
      {
        ...project,
        loopIn: start < currentTime ? start : 0,
        loopOut: Number(currentTime.toFixed(2)),
        loopEnabled: true,
      },
      false,
    );
  };

  const tickIntervalSec = pixelsPerSec >= 80 ? 1 : pixelsPerSec >= 30 ? 2 : 5;

  const visibleStartSec = Math.max(0, scrollLeft / pixelsPerSec - 2);
  const visibleEndSec = Math.min(
    project.settings.durationSec,
    (scrollLeft + viewportWidth) / pixelsPerSec + 2,
  );

  const visibleTicks = useMemo(() => {
    const startTick = Math.max(0, Math.floor(visibleStartSec / tickIntervalSec) * tickIntervalSec);
    const endTick = Math.min(
      project.settings.durationSec,
      Math.ceil(visibleEndSec / tickIntervalSec) * tickIntervalSec,
    );
    const ticks: number[] = [];
    for (let s = startTick; s <= endTick + 0.0001; s += tickIntervalSec) {
      ticks.push(Math.min(project.settings.durationSec, Math.round(s)));
    }
    return Array.from(new Set(ticks));
  }, [project.settings.durationSec, tickIntervalSec, visibleEndSec, visibleStartSec]);

  const visibleBeatGrid = useMemo(() => {
    if (!project.beatGridVisible || beatGrid.length === 0) return [];
    return beatGrid.filter((pt) => pt.time >= visibleStartSec && pt.time <= visibleEndSec);
  }, [beatGrid, project.beatGridVisible, visibleEndSec, visibleStartSec]);

  return (
    <section className="h-[295px] shrink-0 mx-3 mb-3 bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-xl flex flex-col overflow-hidden">
      {/* Primary Edit Toolbar */}
      <div className="px-3 py-1.5 border-b border-zinc-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-zinc-50 dark:bg-[#0E1014]">
        {/* Left: Edit Modes & History */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <div className="flex items-center p-0.5 bg-zinc-200/70 dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md">
            {(
              [
                { id: 'select', label: 'Select', icon: MousePointer },
                { id: 'razor', label: 'Razor', icon: Scissors },
                { id: 'ripple', label: 'Ripple', icon: ArrowLeftRight },
                { id: 'roll', label: 'Roll', icon: MoveHorizontal },
                { id: 'slip', label: 'Slip', icon: Layers },
                { id: 'slide', label: 'Slide', icon: ArrowLeftRight },
              ] as const
            ).map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => onChangeToolMode(tool.id)}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    toolMode === tool.id
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {tool.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-0.5 border-l border-zinc-200 dark:border-white/10 pl-1.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Undo (Ctrl+Z)"
              className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white disabled:opacity-35 rounded hover:bg-zinc-200 dark:hover:bg-white/5"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title="Redo (Ctrl+Shift+Z)"
              className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white disabled:opacity-35 rounded hover:bg-zinc-200 dark:hover:bg-white/5"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Clipboard, Group & Nested Sequence */}
          <div className="flex items-center gap-1 border-l border-zinc-200 dark:border-white/10 pl-1.5">
            <button
              type="button"
              disabled={selectedClipIds.size === 0}
              onClick={onCopyClips}
              title="Copy selected clips"
              className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white disabled:opacity-35 rounded hover:bg-zinc-200 dark:hover:bg-white/5"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!hasClipboard}
              onClick={onPasteClips}
              title="Paste clips at playhead"
              className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white disabled:opacity-35 rounded hover:bg-zinc-200 dark:hover:bg-white/5"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={selectedClipIds.size < 1}
              onClick={onGroupToggle}
              title="Group / Ungroup selected clips"
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white disabled:opacity-35 bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded"
            >
              {selectedClipIds.size > 1 ? <Group className="w-3 h-3" /> : <Ungroup className="w-3 h-3" />}
              Group
            </button>
            <button
              type="button"
              disabled={selectedClipIds.size < 2}
              onClick={onCreateNestedSequence}
              title="Nest selected clips into a compound sub-sequence"
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white disabled:opacity-35 bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded whitespace-nowrap"
            >
              <Layers className="w-3 h-3" />
              Nest
            </button>
            {selectedClipIds.size > 0 && (
              <button
                type="button"
                onClick={onDeleteSelectedClips}
                title="Delete selected clips"
                className="p-1.5 text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 rounded hover:bg-red-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Right: Snapping, Loop, Markers, Zoom, Tracks */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {/* Snap Toggles */}
          <div className="flex items-center gap-1 bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md px-1.5 py-0.5 text-[10px]">
            <Magnet className="w-3 h-3 text-zinc-400" />
            <button
              type="button"
              onClick={() => setSnapGrid((v) => !v)}
              className={`px-1.5 py-0.5 rounded ${snapGrid ? 'bg-zinc-900 dark:bg-white/15 text-white' : 'text-zinc-500'}`}
            >
              Grid
            </button>
            <button
              type="button"
              onClick={() => setSnapEdges((v) => !v)}
              className={`px-1.5 py-0.5 rounded ${snapEdges ? 'bg-zinc-900 dark:bg-white/15 text-white' : 'text-zinc-500'}`}
            >
              Edges
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateProject(
                  {
                    ...project,
                    snapToBeats: !project.snapToBeats,
                    beatGridVisible: !project.snapToBeats ? true : project.beatGridVisible,
                  },
                  false,
                )
              }
              title="Snap cuts and drags to BPM beat grid"
              className={`px-1.5 py-0.5 rounded ${
                project.snapToBeats ? 'bg-blue-600 text-white' : 'text-zinc-500'
              }`}
            >
              Beats
            </button>
            <button
              type="button"
              onClick={() => setSnapPlayhead((v) => !v)}
              className={`px-1.5 py-0.5 rounded ${snapPlayhead ? 'bg-zinc-900 dark:bg-white/15 text-white' : 'text-zinc-500'}`}
            >
              Cursor
            </button>
          </div>

          {/* Loop Region */}
          <div className="flex items-center gap-0.5 bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md px-1 py-0.5 text-[10px]">
            <button
              type="button"
              onClick={handleSetLoopIn}
              title="Set Loop In (I)"
              className="px-1.5 py-0.5 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white rounded"
            >
              In
            </button>
            <button
              type="button"
              onClick={handleSetLoopOut}
              title="Set Loop Out (O)"
              className="px-1.5 py-0.5 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white rounded"
            >
              Out
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateProject({ ...project, loopEnabled: !project.loopEnabled }, false)
              }
              title="Toggle Loop Playback"
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded ${
                project.loopEnabled ? 'bg-blue-600 text-white' : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <Repeat className="w-3 h-3" />
            </button>
          </div>

          {/* Markers & Comments */}
          <button
            type="button"
            onClick={() => handleAddMarker('beat')}
            title="Add Beat Marker (M)"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-white dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 rounded-md whitespace-nowrap"
          >
            <Flag className="w-3 h-3 text-blue-600 dark:text-blue-400" />
            Marker
          </button>
          <button
            type="button"
            onClick={onOpenCommentsDrawer}
            title="Markers & Timeline Comments"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-white dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 rounded-md whitespace-nowrap"
          >
            <MessageSquare className="w-3 h-3 text-zinc-500 dark:text-zinc-400" />
            Notes ({project.markers.filter((m) => m.kind === 'comment').length})
          </button>

          {/* Follow Playhead */}
          <button
            type="button"
            onClick={() => setFollowPlayhead((v) => !v)}
            className={`px-2 py-1 text-[11px] rounded-md border whitespace-nowrap ${
              followPlayhead
                ? 'bg-zinc-900 dark:bg-white/10 border-zinc-900 dark:border-white/20 text-white'
                : 'bg-white dark:bg-[#0B0C0E] border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400'
            }`}
          >
            Follow
          </button>

          {/* Zoom */}
          <div className="flex items-center gap-1 bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-md px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => setPixelsPerSec((z) => Math.max(8, z - 8))}
              title="Zoom Out"
              className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <input
              type="range"
              min={8}
              max={160}
              value={pixelsPerSec}
              onChange={(e) => setPixelsPerSec(Number(e.target.value))}
              aria-label="Timeline zoom"
              className="w-16 accent-blue-600"
            />
            <button
              type="button"
              onClick={() => setPixelsPerSec((z) => Math.min(160, z + 8))}
              title="Zoom In"
              className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>

          {/* Track Height & Add */}
          <select
            value={trackSizePreset}
            onChange={(e) => setTrackSizePreset(e.target.value as 'compact' | 'standard' | 'tall')}
            aria-label="Track height"
            className="px-1.5 py-1 text-[11px] bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded text-zinc-700 dark:text-zinc-300"
          >
            <option value="compact">Compact</option>
            <option value="standard">Standard</option>
            <option value="tall">Tall</option>
          </select>

          <button
            type="button"
            onClick={() => handleAddTrack('video')}
            className="px-2 py-1 text-[11px] bg-white dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 rounded whitespace-nowrap"
          >
            +V
          </button>
          <button
            type="button"
            onClick={() => handleAddTrack('audio')}
            className="px-2 py-1 text-[11px] bg-white dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 rounded whitespace-nowrap"
          >
            +A
          </button>
          <button
            type="button"
            onClick={() => handleAddTrack('text')}
            className="px-2 py-1 text-[11px] bg-white dark:bg-[#0B0C0E] hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 rounded whitespace-nowrap"
          >
            +T
          </button>
        </div>
      </div>

      {/* Timeline Minimap Overview */}
      <div
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          const targetSec = ratio * project.settings.durationSec;
          onSeek(targetSec);
          if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollLeft = Math.max(
              0,
              targetSec * pixelsPerSec - viewportWidth * 0.4,
            );
          }
        }}
        className="h-5 bg-zinc-100 dark:bg-[#090B10] border-b border-zinc-200 dark:border-white/[0.06] relative cursor-pointer overflow-hidden shrink-0"
        title="Timeline Minimap — Click to jump"
      >
        {project.clips.map((clip) => (
          <div
            key={clip.id}
            style={{
              left: `${(clip.startTime / project.settings.durationSec) * 100}%`,
              width: `${Math.max(0.4, (clip.duration / project.settings.durationSec) * 100)}%`,
              backgroundColor: clip.color || '#2563EB',
            }}
            className="absolute top-1.5 bottom-1.5 opacity-75 rounded-[1px]"
          />
        ))}
        {/* Viewport bracket */}
        <div
          style={{
            left: `${(scrollLeft / timelineWidthPx) * 100}%`,
            width: `${Math.min(100, (viewportWidth / timelineWidthPx) * 100)}%`,
          }}
          className="absolute top-0 bottom-0 border border-zinc-500/50 dark:border-white/40 bg-zinc-900/5 dark:bg-white/[0.05] pointer-events-none"
        />
        {/* Playhead tick */}
        <div
          style={{ left: `${(currentTime / project.settings.durationSec) * 100}%` }}
          className="absolute top-0 bottom-0 w-0.5 bg-red-600 pointer-events-none"
        />
      </div>

      {/* Tracks + Canvas */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Track Headers */}
        <div className="w-56 shrink-0 border-r border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#0E1014] flex flex-col">
          <div className="h-7 border-b border-zinc-200 dark:border-white/[0.08] px-3 flex items-center justify-between text-[11px] font-mono text-zinc-500">
            <span>Tracks ({project.tracks.length})</span>
            <span className="tabular-nums">{pixelsPerSec}px/s</span>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-200 dark:divide-white/[0.06]">
            {project.tracks.map((track, tIdx) => {
              const rowH = track.heightPx || trackHeightDefault;
              return (
                <div
                  key={track.id}
                  style={{ height: `${rowH}px` }}
                  className="px-2.5 flex items-center justify-between gap-1.5 text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        const curIdx = TRACK_COLORS.indexOf(track.color || '#2563EB');
                        const nextColor = TRACK_COLORS[(curIdx + 1) % TRACK_COLORS.length];
                        onUpdateProject(
                          {
                            ...project,
                            tracks: project.tracks.map((t) =>
                              t.id === track.id ? { ...t, color: nextColor } : t,
                            ),
                          },
                          true,
                        );
                      }}
                      title="Cycle track color"
                      style={{ backgroundColor: track.color || (track.type === 'audio' ? '#0284C7' : '#2563EB') }}
                      className="w-2 h-5 rounded-sm shrink-0"
                    />
                    <span className="truncate text-zinc-800 dark:text-zinc-200 font-medium text-[11px]">
                      {track.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveTrack(track.id, -1)}
                      disabled={tIdx === 0}
                      className="p-0.5 text-zinc-400 dark:text-zinc-500 hover:text-zinc-950 dark:hover:text-white disabled:opacity-25"
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveTrack(track.id, 1)}
                      disabled={tIdx === project.tracks.length - 1}
                      className="p-0.5 text-zinc-400 dark:text-zinc-500 hover:text-zinc-950 dark:hover:text-white disabled:opacity-25"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>

                    {track.type !== 'audio' && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProject(
                            {
                              ...project,
                              tracks: project.tracks.map((t) =>
                                t.id === track.id ? { ...t, visible: t.visible === false } : t,
                              ),
                            },
                            true,
                          )
                        }
                        title={track.visible === false ? 'Show track' : 'Hide track'}
                        className={`p-1 rounded ${
                          track.visible === false ? 'text-zinc-300 dark:text-zinc-600' : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                      >
                        {track.visible === false ? (
                          <EyeOff className="w-3 h-3" />
                        ) : (
                          <Eye className="w-3 h-3" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject(
                          {
                            ...project,
                            tracks: project.tracks.map((t) =>
                              t.id === track.id ? { ...t, solo: !t.solo } : t,
                            ),
                          },
                          true,
                        )
                      }
                      title="Solo track"
                      className={`px-1 py-0.5 text-[10px] font-mono rounded ${
                        track.solo ? 'bg-amber-500 text-black font-semibold' : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      S
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject(
                          {
                            ...project,
                            tracks: project.tracks.map((t) =>
                              t.id === track.id ? { ...t, muted: !t.muted } : t,
                            ),
                          },
                          true,
                        )
                      }
                      title={track.muted ? 'Unmute track' : 'Mute track'}
                      className={`p-1 rounded ${
                        track.muted ? 'text-red-600 dark:text-red-400 bg-red-500/10' : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject(
                          {
                            ...project,
                            tracks: project.tracks.map((t) =>
                              t.id === track.id ? { ...t, locked: !t.locked } : t,
                            ),
                          },
                          true,
                        )
                      }
                      title={track.locked ? 'Unlock track' : 'Lock track'}
                      className={`p-1 rounded ${
                        track.locked ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10' : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      {track.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Scrollable Ruler + Clip Lanes */}
        <div
          ref={scrollContainerRef}
          onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
          className="flex-1 overflow-x-auto overflow-y-auto relative bg-zinc-50 dark:bg-[#0B0C0E]"
        >
          <div style={{ width: `${timelineWidthPx}px` }} className="relative min-h-full">
            {/* Time Ruler + Loop Band + Markers */}
            <div
              onMouseDown={(e) => {
                rulerScrubbingRef.current = true;
                const rect = e.currentTarget.getBoundingClientRect();
                const x = Math.max(0, e.clientX - rect.left);
                onSeek(Math.min(project.settings.durationSec, x / pixelsPerSec));
              }}
              className="h-7 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-100 dark:bg-[#0E1014] relative cursor-ew-resize select-none"
            >
              {/* Loop region highlight */}
              {project.loopEnabled &&
                project.loopIn !== null &&
                project.loopIn !== undefined &&
                project.loopOut !== null &&
                project.loopOut !== undefined &&
                project.loopOut > project.loopIn && (
                  <div
                    style={{
                      left: `${project.loopIn * pixelsPerSec}px`,
                      width: `${(project.loopOut - project.loopIn) * pixelsPerSec}px`,
                    }}
                    className="absolute top-0 bottom-0 bg-blue-600/15 border-x border-blue-600/70 pointer-events-none"
                  />
                )}

              {visibleTicks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${sec * pixelsPerSec}px` }}
                  className="absolute top-0 bottom-0 border-l border-zinc-300 dark:border-white/15 pl-1 flex items-center text-[10px] font-mono tabular-nums text-zinc-500 pointer-events-none"
                >
                  {sec}s
                </div>
              ))}

              {project.beatGridVisible &&
                visibleBeatGrid.map((pt) => (
                  <div
                    key={`bar-${pt.beatIndex}`}
                    style={{ left: `${pt.time * pixelsPerSec}px` }}
                    className={`absolute top-0 bottom-0 border-l pointer-events-none ${
                      pt.isDownbeat ? 'border-blue-500/45' : 'border-zinc-300/60 dark:border-white/[0.06]'
                    }`}
                  >
                    {pt.isDownbeat && pixelsPerSec >= 18 && (
                      <span className="text-[9px] font-mono tabular-nums text-blue-600 dark:text-blue-300/80 pl-0.5">
                        B{pt.barNumber}
                      </span>
                    )}
                  </div>
                ))}

              {/* Markers */}
              {project.markers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(m.time);
                  }}
                  style={{ left: `${m.time * pixelsPerSec}px` }}
                  title={`${m.label}${m.commentText ? `: ${m.commentText}` : ''} (${m.time.toFixed(2)}s)`}
                  className="absolute top-0 bottom-0 flex flex-col items-center -ml-1.5 w-3 z-10"
                >
                  <div
                    className={`w-2.5 h-2.5 rotate-45 mt-0.5 ${
                      m.kind === 'comment'
                        ? 'bg-sky-500'
                        : m.kind === 'cut'
                          ? 'bg-orange-500'
                          : m.kind === 'section'
                            ? 'bg-emerald-500'
                            : m.kind === 'tempo'
                              ? 'bg-indigo-500'
                              : m.kind === 'lyric'
                                ? 'bg-amber-500'
                                : 'bg-blue-600'
                    }`}
                  />
                </button>
              ))}
            </div>

            {/* Vertical Beat Grid Lines across Lanes */}
            {project.beatGridVisible &&
              visibleBeatGrid.map((pt) => (
                <div
                  key={`bg-${pt.beatIndex}`}
                  style={{ left: `${pt.time * pixelsPerSec}px` }}
                  className={`absolute top-7 bottom-0 w-px pointer-events-none z-0 ${
                    pt.isDownbeat ? 'bg-blue-500/20' : 'bg-zinc-200/70 dark:bg-white/[0.04]'
                  }`}
                />
              ))}

            {/* Track Lanes */}
            <div className="divide-y divide-zinc-200 dark:divide-white/[0.06]">
              {project.tracks.map((track) => {
                const trackClips = project.clips.filter(
                  (c) =>
                    c.trackId === track.id &&
                    (selectedClipIds.has(c.id) ||
                      (c.startTime + c.duration >= visibleStartSec && c.startTime <= visibleEndSec)),
                );
                const rowH = track.heightPx || trackHeightDefault;

                return (
                  <div
                    key={track.id}
                    style={{ height: `${rowH}px` }}
                    onDragOver={(e) => {
                      if (onDropMediaIdRef.current && !track.locked) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      const mediaId = onDropMediaIdRef.current;
                      if (!mediaId || track.locked) return;
                      e.preventDefault();
                      const media = project.mediaManifest.find((m) => m.id === mediaId);
                      if (media) {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const dropSec = Math.max(0, (e.clientX - rect.left) / pixelsPerSec);
                        onAddClipToTrack(media, track.id, dropSec);
                      }
                      onDropMediaIdRef.current = null;
                    }}
                    onClick={(e) => {
                      if (e.target === e.currentTarget) {
                        onSelectClips(new Set());
                        const rect = e.currentTarget.getBoundingClientRect();
                        onSeek(
                          Math.min(
                            project.settings.durationSec,
                            Math.max(0, (e.clientX - rect.left) / pixelsPerSec),
                          ),
                        );
                      }
                    }}
                    className={`relative ${track.muted || track.visible === false ? 'opacity-45' : ''} ${
                      toolMode === 'razor' ? 'cursor-crosshair' : ''
                    }`}
                  >
                    {trackClips.map((clip) => {
                      const media = project.mediaManifest.find((m) => m.id === clip.mediaId);
                      const isSelected = selectedClipIds.has(clip.id);
                      const clipBg = track.color || clip.color || (track.type === 'audio' ? '#0284C7' : '#2563EB');

                      return (
                        <div
                          key={clip.id}
                          onMouseDown={(e) => {
                            if (track.locked) return;
                            e.stopPropagation();

                            if (toolMode === 'razor') {
                              handleRazorClickOnClip(clip, e);
                              return;
                            }

                            // Selection with Shift or Group
                            if (e.shiftKey) {
                              const next = new Set(selectedClipIds);
                              if (next.has(clip.id)) next.delete(clip.id);
                              else next.add(clip.id);
                              onSelectClips(next);
                            } else if (clip.groupId) {
                              const groupIds = project.clips
                                .filter((c) => c.groupId === clip.groupId)
                                .map((c) => c.id);
                              onSelectClips(new Set(groupIds));
                            } else if (!selectedClipIds.has(clip.id)) {
                              onSelectClips(new Set([clip.id]));
                            }

                            // Start drag operation based on toolMode
                            dragOpRef.current = {
                              kind:
                                toolMode === 'slip'
                                  ? 'slip'
                                  : toolMode === 'slide'
                                    ? 'slide'
                                    : 'move',
                              clipId: clip.id,
                              trackId: track.id,
                              startClientX: e.clientX,
                              origClips: project.clips.map((c) => ({ ...c })),
                            };
                          }}
                          style={{
                            left: `${clip.startTime * pixelsPerSec}px`,
                            width: `${Math.max(20, clip.duration * pixelsPerSec)}px`,
                            borderColor: isSelected ? '#09090B' : clipBg,
                            backgroundColor: isSelected ? clipBg : `${clipBg}D9`,
                          }}
                          className={`group absolute top-1 bottom-1 rounded-md border flex flex-col justify-center overflow-hidden select-none ${
                            isSelected ? 'ring-1 ring-zinc-950 dark:ring-white shadow-xs' : ''
                          }`}
                        >
                          {/* Left Trim Handle */}
                          {!track.locked && toolMode !== 'razor' && (
                            <div
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                dragOpRef.current = {
                                  kind: 'trim-left',
                                  clipId: clip.id,
                                  trackId: track.id,
                                  startClientX: e.clientX,
                                  origClips: project.clips.map((c) => ({ ...c })),
                                };
                              }}
                              className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/40 z-10"
                            />
                          )}

                          <div className="px-2 flex items-center justify-between gap-1 pointer-events-none">
                            <span className="text-[11px] font-medium text-white truncate">
                              {clip.isNestedSequence ? `[Nested] ${clip.name}` : clip.name}
                            </span>
                            <span className="text-[9px] font-mono text-white/85 shrink-0">
                              {[
                                clip.groupId ? 'GRP' : '',
                                clip.transform?.reversed ? 'REV' : '',
                                clip.transform?.speed && clip.transform.speed !== 1
                                  ? `${clip.transform.speed.toFixed(1)}×`
                                  : '',
                                clip.transform?.isAdjustmentLayer ? 'ADJ' : '',
                                clip.transform?.chromaKeyEnabled || clip.transform?.lumaKeyEnabled
                                  ? 'KEY'
                                  : '',
                                clip.effects &&
                                (clip.effects.glow > 0 ||
                                  clip.effects.glitch > 0 ||
                                  clip.effects.speedLines > 0 ||
                                  clip.effects.vhsRetro > 0 ||
                                  clip.effects.particles !== 'none')
                                  ? 'FX'
                                  : '',
                                clip.colorGrade?.lutPreset && clip.colorGrade.lutPreset !== 'none'
                                  ? 'LUT'
                                  : '',
                                clip.textOverlay ? 'TXT' : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </div>

                          {track.type === 'audio' && media?.waveformPeaks && rowH >= 44 && (
                            <div className="px-2 flex items-end gap-[1px] h-3.5 mt-0.5 opacity-85 pointer-events-none">
                              {media.waveformPeaks.slice(0, 42).map((p, idx) => (
                                <div
                                  key={idx}
                                  className="flex-1 bg-white/80 rounded-t-[1px]"
                                  style={{ height: `${Math.max(15, Math.round(p * 100))}%` }}
                                />
                              ))}
                            </div>
                          )}

                          {/* Audio Fade In / Fade Out Envelope Overlay */}
                          {track.type === 'audio' &&
                            ((clip.audio?.fadeInSec || 0) > 0 || (clip.audio?.fadeOutSec || 0) > 0) && (
                              <svg
                                viewBox="0 0 100 100"
                                preserveAspectRatio="none"
                                className="absolute inset-0 w-full h-full pointer-events-none"
                              >
                                {(clip.audio?.fadeInSec || 0) > 0 && (
                                  <polygon
                                    points={`0,0 ${Math.min(48, ((clip.audio?.fadeInSec || 0) / Math.max(0.1, clip.duration)) * 100)},0 0,100`}
                                    fill="rgba(0,0,0,0.45)"
                                  />
                                )}
                                {(clip.audio?.fadeOutSec || 0) > 0 && (
                                  <polygon
                                    points={`100,0 ${Math.max(52, 100 - ((clip.audio?.fadeOutSec || 0) / Math.max(0.1, clip.duration)) * 100)},0 100,100`}
                                    fill="rgba(0,0,0,0.45)"
                                  />
                                )}
                              </svg>
                            )}

                          {/* Right Trim Handle */}
                          {!track.locked && toolMode !== 'razor' && (
                            <div
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                dragOpRef.current = {
                                  kind: 'trim-right',
                                  clipId: clip.id,
                                  trackId: track.id,
                                  startClientX: e.clientX,
                                  origClips: project.clips.map((c) => ({ ...c })),
                                };
                              }}
                              className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/40 z-10"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Magnetic Snap Guide Line */}
            {snapGuideTime !== null && (
              <div
                style={{ left: `${snapGuideTime * pixelsPerSec}px` }}
                className="absolute top-0 bottom-0 w-px bg-blue-500 pointer-events-none z-20"
              />
            )}

            {/* Playhead Needle (Strictly Red-600) */}
            <div
              style={{ left: `${currentTime * pixelsPerSec}px` }}
              className="absolute top-0 bottom-0 w-px bg-red-600 pointer-events-none z-30"
            >
              <div className="w-2.5 h-2.5 bg-red-600 -ml-[4.5px] rounded-b-sm" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});

import { useRef, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  Captions,
  Disc3,
  Loader2,
  Magnet,
  Music2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import {
  analyzeAudioStructure,
  buildBeatGridTimes,
  findNearestBeatTime,
  parseSubtitleFile,
} from '../lib/audioBeatEngine';
import { getMediaBlob } from '../lib/storage';
import { generateId } from '../lib/templates';
import { DEFAULT_CLIP_AUDIO, DEFAULT_CLIP_TRANSFORM } from '../lib/transformEngine';
import type { AmvProject, Clip, ClipAudioSettings, Marker } from '../types/amv';

interface BeatAudioPanelProps {
  project: AmvProject;
  currentTime: number;
  selectedClips: Clip[];
  onSeek: (time: number) => void;
  onUpdateProject: (updated: AmvProject, recordUndo?: boolean) => void;
}

export function BeatAudioPanel({
  project,
  currentTime,
  selectedClips,
  onSeek,
  onUpdateProject,
}: BeatAudioPanelProps) {
  const [subTab, setSubTab] = useState<'beat' | 'lyrics' | 'dsp'>('beat');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisNote, setAnalysisNote] = useState<string | null>(null);

  // Tap tempo state
  const tapTimesRef = useRef<number[]>([]);
  const [tapBpmPreview, setTapBpmPreview] = useState<number | null>(null);

  // Tempo change input
  const [newTempoBpm, setNewTempoBpm] = useState(140);

  // Lyric sync paste queue
  const [lyricDraft, setLyricDraft] = useState('');
  const [lyricQueue, setLyricQueue] = useState<string[]>([]);
  const srtInputRef = useRef<HTMLInputElement>(null);

  const audioAssets = project.mediaManifest.filter((m) => m.kind === 'audio' && !m.trashed);
  const [selectedAudioMediaId, setSelectedAudioMediaId] = useState<string>(
    audioAssets[0]?.id || '',
  );

  const primaryClip = selectedClips[0] || null;
  const primaryAudioClip =
    selectedClips.find((c) => {
      const tr = project.tracks.find((t) => t.id === c.trackId);
      return tr?.type === 'audio';
    }) ||
    project.clips.find((c) => {
      const tr = project.tracks.find((t) => t.id === c.trackId);
      return tr?.type === 'audio';
    }) ||
    null;

  const baseBpm = project.bpm || 128;
  const offsetSec = project.beatOffsetSec || 0;
  const beatsPerBar = project.beatsPerBar || 4;
  const tempoMarkers = project.markers.filter((m) => m.kind === 'tempo');
  const lyricMarkers = project.markers
    .filter((m) => m.kind === 'lyric')
    .sort((a, b) => a.time - b.time);

  const handleAnalyzeAudio = async () => {
    const targetId = selectedAudioMediaId || audioAssets[0]?.id;
    if (!targetId) {
      setAnalysisNote('Import an MP3, WAV, or FLAC audio track into the Media Bin first.');
      return;
    }
    setAnalyzing(true);
    setAnalysisNote(null);
    try {
      const blob = await getMediaBlob(targetId, 'orig');
      if (!blob) {
        setAnalysisNote('Audio file is offline. Relink it first.');
        return;
      }
      const res = await analyzeAudioStructure(blob);
      const nonSectionMarkers = project.markers.filter((m) => m.kind !== 'section');
      onUpdateProject(
        {
          ...project,
          bpm: res.bpm,
          beatOffsetSec: res.offsetSec,
          beatGridVisible: true,
          markers: [...nonSectionMarkers, ...res.sections],
          mediaManifest: project.mediaManifest.map((m) =>
            m.id === targetId ? { ...m, detectedBpm: res.bpm } : m,
          ),
        },
        true,
      );
      setAnalysisNote(
        `Detected ${res.bpm} BPM (${res.offsetSec}s phase) and ${res.sections.length} song sections.`,
      );
    } catch (err) {
      setAnalysisNote(err instanceof Error ? err.message : 'Audio analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const taps = tapTimesRef.current.filter((t) => now - t < 2500);
    taps.push(now);
    tapTimesRef.current = taps;

    if (taps.length >= 2) {
      const intervals: number[] = [];
      for (let i = 1; i < taps.length; i++) {
        intervals.push(taps[i] - taps[i - 1]);
      }
      const avgMs = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      const bpm = Math.round(Math.max(40, Math.min(240, 60000 / avgMs)));
      setTapBpmPreview(bpm);
      onUpdateProject({ ...project, bpm, beatGridVisible: true }, false);
    }
  };

  const handleSnapCutsToBeats = () => {
    const grid = buildBeatGridTimes(
      project.settings.durationSec,
      baseBpm,
      offsetSec,
      beatsPerBar,
      tempoMarkers,
    );
    const targetIds =
      selectedClips.length > 0
        ? new Set(selectedClips.map((c) => c.id))
        : new Set(project.clips.map((c) => c.id));

    const nextClips = project.clips.map((c) => {
      if (!targetIds.has(c.id)) return c;
      const nearest = findNearestBeatTime(c.startTime, grid);
      if (nearest === null) return c;
      return { ...c, startTime: Number(nearest.toFixed(3)) };
    });

    onUpdateProject({ ...project, clips: nextClips }, true);
    setAnalysisNote(
      `Snapped ${targetIds.size} clip${targetIds.size === 1 ? '' : 's'} to ${baseBpm} BPM beat grid.`,
    );
  };

  const handleAddTempoChange = () => {
    const marker: Marker = {
      id: generateId('tmp'),
      time: Number(currentTime.toFixed(2)),
      label: `${newTempoBpm} BPM`,
      kind: 'tempo',
      bpm: newTempoBpm,
      beatsPerBar,
    };
    onUpdateProject(
      { ...project, markers: [...project.markers, marker], beatGridVisible: true },
      true,
    );
  };

  const handleLoadLyricLines = () => {
    const lines = lyricDraft
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    setLyricQueue(lines);
    setLyricDraft('');
  };

  const handleStampNextLyric = () => {
    if (lyricQueue.length === 0) return;
    const [nextLine, ...rest] = lyricQueue;
    const nowTime = Number(currentTime.toFixed(2));

    // Close previous lyric cue endTime cleanly if overlapping
    const updatedMarkers = project.markers.map((m) => {
      if (m.kind === 'lyric' && (!m.endTime || m.endTime > nowTime) && m.time < nowTime) {
        return { ...m, endTime: nowTime };
      }
      return m;
    });

    const cue: Marker = {
      id: generateId('lyr'),
      time: nowTime,
      endTime: Number(Math.min(project.settings.durationSec, nowTime + 2.8).toFixed(2)),
      label: nextLine.slice(0, 48),
      kind: 'lyric',
      commentText: nextLine,
      karaoke: true,
    };

    onUpdateProject({ ...project, markers: [...updatedMarkers, cue] }, true);
    setLyricQueue(rest);
  };

  const handleSrtUpload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const cues = parseSubtitleFile(text);
    if (cues.length === 0) {
      setAnalysisNote('No valid SRT/VTT cues found in file.');
      return;
    }
    onUpdateProject({ ...project, markers: [...project.markers, ...cues] }, true);
    setAnalysisNote(`Imported ${cues.length} subtitle cues from ${file.name}.`);
  };

  const updateAudioSettings = (patch: Partial<ClipAudioSettings>) => {
    if (!primaryAudioClip) return;
    const prev = primaryAudioClip.audio || DEFAULT_CLIP_AUDIO;
    onUpdateProject(
      {
        ...project,
        clips: project.clips.map((c) =>
          c.id === primaryAudioClip.id ? { ...c, audio: { ...prev, ...patch } } : c,
        ),
      },
      false,
    );
  };

  const audioCfg = primaryAudioClip?.audio || DEFAULT_CLIP_AUDIO;
  const audioTrack = primaryAudioClip
    ? project.tracks.find((t) => t.id === primaryAudioClip.trackId)
    : null;

  return (
    <div className="flex flex-col h-full bg-[#13161D] border border-white/[0.08] rounded-xl overflow-hidden">
      {/* Sub-navigation tabs */}
      <div className="px-3 py-2 border-b border-white/[0.08] bg-[#10131A] flex items-center gap-1">
        {(
          [
            { id: 'beat', label: 'Beat Grid', icon: Music2 },
            { id: 'lyrics', label: 'Lyrics / SRT', icon: Captions },
            { id: 'dsp', label: 'Audio DSP', icon: AudioWaveform },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === tab.id ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3 h-3" />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {analysisNote && (
          <div className="px-3 py-2 text-[11px] text-slate-200 bg-white/[0.05] border border-white/10 rounded-lg flex items-center justify-between gap-2">
            <span>{analysisNote}</span>
            <button
              type="button"
              onClick={() => setAnalysisNote(null)}
              className="text-slate-400 hover:text-white"
            >
              ×
            </button>
          </div>
        )}

        {subTab === 'beat' && (
          <>
            {/* Auto Beat & Section Detection */}
            <div className="space-y-2.5 pb-3 border-b border-white/[0.06]">
              <div className="text-xs font-semibold text-white">Auto Beat &amp; Section Detection</div>
              <div className="flex gap-2">
                <select
                  value={selectedAudioMediaId || audioAssets[0]?.id || ''}
                  onChange={(e) => setSelectedAudioMediaId(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 text-xs bg-[#0B0D11] border border-white/10 rounded-lg text-slate-200"
                >
                  {audioAssets.length === 0 ? (
                    <option value="">No audio tracks in Media Bin</option>
                  ) : (
                    audioAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  disabled={analyzing || audioAssets.length === 0}
                  onClick={handleAnalyzeAudio}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white rounded-lg whitespace-nowrap"
                >
                  {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  Detect BPM
                </button>
              </div>
            </div>

            {/* Manual BPM, Tap Tempo, Phase, Meter */}
            <div className="space-y-3 pb-3 border-b border-white/[0.06]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Tempo &amp; Beat Grid</span>
                <button
                  type="button"
                  onClick={handleTapTempo}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-white/[0.08] hover:bg-rose-600 text-white rounded-md transition-colors"
                >
                  <Disc3 className="w-3 h-3" />
                  Tap Tempo {tapBpmPreview ? `(${tapBpmPreview})` : ''}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="block text-[10px] text-slate-400">BPM</label>
                  <input
                    type="number"
                    min={30}
                    max={300}
                    value={baseBpm}
                    onChange={(e) =>
                      onUpdateProject({ ...project, bpm: Number(e.target.value) || 128 }, false)
                    }
                    className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10px] text-slate-400">Offset (s)</label>
                  <input
                    type="number"
                    step={0.01}
                    min={0}
                    max={10}
                    value={offsetSec}
                    onChange={(e) =>
                      onUpdateProject({ ...project, beatOffsetSec: Number(e.target.value) || 0 }, false)
                    }
                    className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10px] text-slate-400">Meter</label>
                  <select
                    value={beatsPerBar}
                    onChange={(e) =>
                      onUpdateProject({ ...project, beatsPerBar: Number(e.target.value) }, false)
                    }
                    className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded text-white"
                  >
                    <option value={4}>4/4</option>
                    <option value={3}>3/4</option>
                    <option value={6}>6/8</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProject({ ...project, beatGridVisible: !project.beatGridVisible }, false)
                  }
                  className={`px-2.5 py-1 text-[11px] rounded border transition-colors ${
                    project.beatGridVisible
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                      : 'bg-[#0B0D11] border-white/10 text-slate-400'
                  }`}
                >
                  Grid {project.beatGridVisible ? 'Visible' : 'Hidden'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProject({ ...project, snapToBeats: !project.snapToBeats }, false)
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded border transition-colors ${
                    project.snapToBeats
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                      : 'bg-[#0B0D11] border-white/10 text-slate-400'
                  }`}
                >
                  <Magnet className="w-3 h-3" />
                  Beat Snap
                </button>
                <button
                  type="button"
                  onClick={handleSnapCutsToBeats}
                  className="ml-auto px-2.5 py-1 text-[11px] font-medium bg-white/[0.08] hover:bg-rose-600 text-white rounded transition-colors"
                >
                  Snap Cuts to Beats
                </button>
              </div>
            </div>

            {/* Tempo Change Mid-Song */}
            <div className="space-y-2 pb-3 border-b border-white/[0.06]">
              <div className="text-xs font-semibold text-white">Mid-Song Tempo Changes</div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={30}
                  max={300}
                  value={newTempoBpm}
                  onChange={(e) => setNewTempoBpm(Number(e.target.value) || 140)}
                  className="w-20 px-2 py-1 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded text-white"
                />
                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                  BPM @ {currentTime.toFixed(2)}s
                </span>
                <button
                  type="button"
                  onClick={handleAddTempoChange}
                  className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-white/[0.08] hover:bg-white/15 text-white rounded"
                >
                  <Plus className="w-3 h-3" />
                  Add Tempo
                </button>
              </div>
              {tempoMarkers.length > 0 && (
                <div className="space-y-1">
                  {tempoMarkers.map((tm) => (
                    <div
                      key={tm.id}
                      className="flex items-center justify-between text-[11px] px-2 py-1 bg-[#0B0D11] rounded border border-white/[0.06]"
                    >
                      <button
                        type="button"
                        onClick={() => onSeek(tm.time)}
                        className="font-mono tabular-nums text-slate-200 hover:text-rose-400"
                      >
                        {tm.time.toFixed(2)}s → {tm.bpm} BPM
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProject(
                            { ...project, markers: project.markers.filter((m) => m.id !== tm.id) },
                            true,
                          )
                        }
                        className="text-slate-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Beat-Synced FX & Transitions for Selected Clip */}
            {primaryClip && (
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-white">
                  Beat-Synced Clip Triggers · <span className="text-rose-400">{primaryClip.name}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-slate-400">Beat Transition</label>
                    <select
                      value={primaryClip.transform?.beatTransition || 'none'}
                      onChange={(e) => {
                        const prev = primaryClip.transform || DEFAULT_CLIP_TRANSFORM;
                        onUpdateProject(
                          {
                            ...project,
                            clips: project.clips.map((c) =>
                              c.id === primaryClip.id
                                ? {
                                    ...c,
                                    transform: {
                                      ...prev,
                                      beatTransition: e.target.value as typeof prev.beatTransition,
                                    },
                                  }
                                : c,
                            ),
                          },
                          true,
                        );
                      }}
                      className="w-full px-2 py-1 text-xs bg-[#0B0D11] border border-white/10 rounded text-white"
                    >
                      <option value="none">None</option>
                      <option value="flash">Flash Cut</option>
                      <option value="whip-zoom">Whip Zoom</option>
                      <option value="crossfade">Beat Crossfade</option>
                      <option value="glitch">Glitch Hit</option>
                    </select>
                  </div>
                  <div className="space-y-1 flex flex-col justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        const prev = primaryClip.transform || DEFAULT_CLIP_TRANSFORM;
                        onUpdateProject(
                          {
                            ...project,
                            clips: project.clips.map((c) =>
                              c.id === primaryClip.id
                                ? {
                                    ...c,
                                    transform: { ...prev, beatPulseEnabled: !prev.beatPulseEnabled },
                                  }
                                : c,
                            ),
                          },
                          true,
                        );
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded border transition-colors ${
                        primaryClip.transform?.beatPulseEnabled
                          ? 'bg-rose-600 border-rose-500 text-white'
                          : 'bg-[#0B0D11] border-white/10 text-slate-300'
                      }`}
                    >
                      <Zap className="w-3 h-3" />
                      Beat Pulse FX
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {subTab === 'lyrics' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">SRT / VTT Subtitles &amp; Lyrics</span>
              <button
                type="button"
                onClick={() => srtInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-[#0B0D11] hover:bg-white/5 border border-white/10 text-slate-200 rounded-md"
              >
                <Upload className="w-3 h-3 text-rose-400" />
                Import SRT/VTT
              </button>
              <input
                ref={srtInputRef}
                type="file"
                accept=".srt,.vtt"
                className="hidden"
                onChange={(e) => {
                  handleSrtUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            {/* Lyric Sync Tapper */}
            <div className="space-y-2 p-2.5 bg-[#0B0D11] border border-white/[0.08] rounded-lg">
              <label className="block text-[11px] text-slate-300 font-medium">
                Live Lyric Sync Tool
              </label>
              {lyricQueue.length === 0 ? (
                <>
                  <textarea
                    rows={3}
                    value={lyricDraft}
                    onChange={(e) => setLyricDraft(e.target.value)}
                    placeholder="Paste lyrics (one line per cue)..."
                    className="w-full px-2.5 py-1.5 text-xs bg-[#13161D] border border-white/10 rounded text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="button"
                    disabled={!lyricDraft.trim()}
                    onClick={handleLoadLyricLines}
                    className="w-full py-1.5 text-xs font-medium bg-white/[0.08] hover:bg-rose-600 disabled:opacity-40 text-white rounded transition-colors"
                  >
                    Queue Lines for Tap Sync
                  </button>
                </>
              ) : (
                <div className="space-y-2">
                  <div className="text-xs text-rose-300 font-medium truncate">
                    Next: &ldquo;{lyricQueue[0]}&rdquo;
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleStampNextLyric}
                      className="flex-1 py-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded"
                    >
                      Stamp @ {currentTime.toFixed(2)}s ({lyricQueue.length} left)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLyricQueue([])}
                      className="px-2.5 py-1.5 text-xs text-slate-400 hover:text-white border border-white/10 rounded"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Synced Cues List */}
            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-400">
                Synced Cues ({lyricMarkers.length})
              </div>
              {lyricMarkers.length === 0 ? (
                <div className="text-xs text-slate-500 py-4 text-center">
                  No lyric cues yet. Import an .srt/.vtt file or queue lyrics above.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {lyricMarkers.map((cue) => (
                    <div
                      key={cue.id}
                      className="p-2 bg-[#0B0D11] border border-white/[0.06] rounded-lg space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => onSeek(cue.time)}
                          className="font-mono tabular-nums text-rose-400 hover:underline"
                        >
                          {cue.time.toFixed(2)}s – {(cue.endTime || cue.time + 2).toFixed(2)}s
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProject(
                                {
                                  ...project,
                                  markers: project.markers.map((m) =>
                                    m.id === cue.id ? { ...m, karaoke: !m.karaoke } : m,
                                  ),
                                },
                                false,
                              )
                            }
                            className={`text-[10px] px-1.5 py-0.5 rounded ${
                              cue.karaoke ? 'bg-amber-500/20 text-amber-300' : 'text-slate-500'
                            }`}
                          >
                            Karaoke
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProject(
                                {
                                  ...project,
                                  markers: project.markers.filter((m) => m.id !== cue.id),
                                },
                                true,
                              )
                            }
                            className="text-slate-500 hover:text-red-400"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="text-xs text-slate-200">{cue.commentText || cue.label}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {subTab === 'dsp' && (
          <div className="space-y-3.5">
            {!primaryAudioClip ? (
              <div className="text-xs text-slate-400 py-6 text-center">
                Add or select an audio clip on the timeline to adjust Gain, Pan, EQ, Compression, Pitch, and Ducking.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white truncate">
                    DSP · {primaryAudioClip.name}
                  </span>
                  {audioTrack && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject(
                          {
                            ...project,
                            tracks: project.tracks.map((t) =>
                              t.id === audioTrack.id
                                ? { ...t, isDuckingSource: !t.isDuckingSource }
                                : t,
                            ),
                          },
                          true,
                        )
                      }
                      className={`text-[10px] px-2 py-0.5 rounded border ${
                        audioTrack.isDuckingSource
                          ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                          : 'bg-[#0B0D11] border-white/10 text-slate-400'
                      }`}
                    >
                      {audioTrack.isDuckingSource ? 'Dialogue Trigger' : 'Mark Dialogue'}
                    </button>
                  )}
                </div>

                {/* Gain & Pan */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">Gain</span>
                      <span className="text-white">{audioCfg.gainDb > 0 ? `+${audioCfg.gainDb}` : audioCfg.gainDb} dB</span>
                    </div>
                    <input
                      type="range"
                      min={-36}
                      max={12}
                      step={1}
                      value={audioCfg.gainDb}
                      onChange={(e) => updateAudioSettings({ gainDb: Number(e.target.value) })}
                      className="w-full accent-rose-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">Pan</span>
                      <span className="text-white">
                        {audioCfg.pan === 0
                          ? 'Center'
                          : audioCfg.pan < 0
                            ? `L ${Math.abs(Math.round(audioCfg.pan * 100))}`
                            : `R ${Math.round(audioCfg.pan * 100)}`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={audioCfg.pan}
                      onChange={(e) => updateAudioSettings({ pan: Number(e.target.value) })}
                      className="w-full accent-rose-500"
                    />
                  </div>
                </div>

                {/* Fades & Curve */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-slate-400">Fade In (s)</label>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      step={0.1}
                      value={audioCfg.fadeInSec}
                      onChange={(e) => updateAudioSettings({ fadeInSec: Number(e.target.value) || 0 })}
                      className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-slate-400">Fade Out (s)</label>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      step={0.1}
                      value={audioCfg.fadeOutSec}
                      onChange={(e) => updateAudioSettings({ fadeOutSec: Number(e.target.value) || 0 })}
                      className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#0B0D11] border border-white/10 rounded text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-slate-400">Curve</label>
                    <select
                      value={audioCfg.fadeCurve}
                      onChange={(e) =>
                        updateAudioSettings({
                          fadeCurve: e.target.value as ClipAudioSettings['fadeCurve'],
                        })
                      }
                      className="w-full px-1.5 py-1 text-xs bg-[#0B0D11] border border-white/10 rounded text-white"
                    >
                      <option value="linear">Linear</option>
                      <option value="exponential">Exp</option>
                      <option value="s-curve">S-Curve</option>
                    </select>
                  </div>
                </div>

                {/* 3-Band EQ */}
                <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                  <span className="text-[11px] font-medium text-slate-300">3-Band Parametric EQ</span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: 'eqLowDb', label: 'Low' },
                        { key: 'eqMidDb', label: 'Mid' },
                        { key: 'eqHighDb', label: 'High' },
                      ] as const
                    ).map((band) => (
                      <div key={band.key} className="space-y-1">
                        <div className="flex justify-between text-[10px] font-mono tabular-nums">
                          <span className="text-slate-400">{band.label}</span>
                          <span className="text-slate-200">{audioCfg[band.key]}dB</span>
                        </div>
                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={1}
                          value={audioCfg[band.key]}
                          onChange={(e) => updateAudioSettings({ [band.key]: Number(e.target.value) })}
                          className="w-full accent-sky-400"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Pitch Shift & Time Stretch */}
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">Pitch Shift</span>
                      <span className="text-white">{audioCfg.pitchShiftSemitones} st</span>
                    </div>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={audioCfg.pitchShiftSemitones}
                      onChange={(e) =>
                        updateAudioSettings({ pitchShiftSemitones: Number(e.target.value) })
                      }
                      className="w-full accent-rose-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">Time Stretch</span>
                      <span className="text-white">{audioCfg.timeStretchRate.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2}
                      step={0.05}
                      value={audioCfg.timeStretchRate}
                      onChange={(e) =>
                        updateAudioSettings({ timeStretchRate: Number(e.target.value) })
                      }
                      className="w-full accent-rose-500"
                    />
                  </div>
                </div>

                {/* Compressor, Noise Reduction, Ducking */}
                <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">Noise Reduction</span>
                      <span className="text-white">{audioCfg.noiseReduction}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={audioCfg.noiseReduction}
                      onChange={(e) =>
                        updateAudioSettings({ noiseReduction: Number(e.target.value) })
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateAudioSettings({ compressorEnabled: !audioCfg.compressorEnabled })
                      }
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] rounded border transition-colors ${
                        audioCfg.compressorEnabled
                          ? 'bg-sky-500/20 border-sky-500/40 text-sky-200'
                          : 'bg-[#0B0D11] border-white/10 text-slate-400'
                      }`}
                    >
                      <Activity className="w-3 h-3" />
                      Compressor
                    </button>
                    <button
                      type="button"
                      onClick={() => updateAudioSettings({ duckingEnabled: !audioCfg.duckingEnabled })}
                      className={`px-2.5 py-1.5 text-[11px] rounded border transition-colors ${
                        audioCfg.duckingEnabled
                          ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                          : 'bg-[#0B0D11] border-white/10 text-slate-400'
                      }`}
                    >
                      Auto-Duck Music
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

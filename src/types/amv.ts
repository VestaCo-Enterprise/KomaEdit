export type MediaKind = 'video' | 'audio' | 'image-sequence' | 'image';
export type ProxyStatus = 'none' | 'generating' | 'ready' | 'failed';
export type VersionTrigger = 'manual' | 'autosave' | 'rollback' | 'template';
export type EditToolMode = 'select' | 'razor' | 'ripple' | 'roll' | 'slip' | 'slide';

export type EasingMode = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'impact';
export type BlendModeType =
  | 'normal'
  | 'screen'
  | 'multiply'
  | 'overlay'
  | 'lighten'
  | 'darken'
  | 'color-dodge'
  | 'difference';

export type MaskShapeType = 'none' | 'rect' | 'ellipse' | 'letterbox' | 'diagonal' | 'wipe';

export interface KeyframePoint {
  id: string;
  time: number; // clip-local seconds
  value: number;
  easing: EasingMode;
}

export interface ClipKeyframes {
  x?: KeyframePoint[];
  y?: KeyframePoint[];
  scale?: KeyframePoint[];
  rotation?: KeyframePoint[];
  opacity?: KeyframePoint[];
  speed?: KeyframePoint[];
  maskProgress?: KeyframePoint[];
}

export interface ClipTransform {
  x: number; // percent offset -100..100
  y: number; // percent offset -100..100
  scale: number; // 0.1..4
  scaleY?: number;
  rotation: number; // degrees
  anchorX: number; // 0..100%
  anchorY: number; // 0..100%
  opacity: number; // 0..100%
  flipH: boolean;
  flipV: boolean;
  fitMode: 'contain' | 'cover' | 'fill';
  cropTop: number; // 0..45%
  cropRight: number;
  cropBottom: number;
  cropLeft: number;
  blendMode: BlendModeType;
  speed: number; // 0.1..8
  reversed: boolean;
  freezeFrame?: boolean;
  speedRampPreset?: 'constant' | 'velocity-in' | 'slow-mo-drop' | 'beat-surge';
  chromaKeyEnabled?: boolean;
  chromaKeyColor?: string;
  chromaKeyTolerance?: number; // 5..120
  lumaKeyEnabled?: boolean;
  lumaKeyThreshold?: number; // 0..255
  maskShape?: MaskShapeType;
  maskProgress?: number; // 0..100
  maskInvert?: boolean;
  stabilize?: number; // 0..100
  denoise?: number; // 0..100
  sharpen?: number; // 0..100
  frameInterpMode?: 'none' | 'blend' | 'optical-flow';
  motionTrackTarget?: { x: number; y: number } | null;
  beatPulseEnabled?: boolean;
  beatTransition?: 'none' | 'flash' | 'whip-zoom' | 'crossfade' | 'glitch';
  isAdjustmentLayer?: boolean;
}

export interface ClipAudioSettings {
  gainDb: number; // -36..+18
  pan: number; // -1..1
  fadeInSec: number;
  fadeOutSec: number;
  fadeCurve: 'linear' | 'exponential' | 's-curve';
  eqLowDb: number; // -12..+12
  eqMidDb: number;
  eqHighDb: number;
  compressorEnabled: boolean;
  noiseReduction: number; // 0..100
  pitchShiftSemitones: number; // -12..+12
  timeStretchRate: number; // 0.5..2.0
  duckingEnabled: boolean;
}

export interface ProjectSettings {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  bgColor: string;
  audioSampleRate: number;
  autosaveIntervalSec: number;
}

export interface Track {
  id: string;
  name: string;
  type: 'video' | 'audio' | 'text';
  muted: boolean;
  solo?: boolean;
  visible?: boolean;
  locked: boolean;
  heightPx?: number;
  color?: string;
  isDuckingSource?: boolean;
}

export interface Clip {
  id: string;
  trackId: string;
  mediaId: string;
  name: string;
  startTime: number;
  duration: number;
  inPoint: number;
  color: string;
  groupId?: string;
  nestedProjectId?: string;
  isNestedSequence?: boolean;
  nestedClips?: Clip[];
  volume?: number;
  transform?: ClipTransform;
  keyframes?: ClipKeyframes;
  audio?: ClipAudioSettings;
}

export interface Marker {
  id: string;
  time: number;
  endTime?: number;
  label: string;
  kind: 'beat' | 'section' | 'cut' | 'comment' | 'tempo' | 'lyric';
  commentText?: string;
  resolved?: boolean;
  bpm?: number;
  beatsPerBar?: number;
  karaoke?: boolean;
}

export interface MediaManifestItem {
  id: string;
  name: string;
  kind: MediaKind;
  format: string;
  mimeType: string;
  durationSec: number;
  width?: number;
  height?: number;
  sizeBytes: number;
  sourceType: 'file' | 'url' | 'sequence' | 'template';
  sourceUrl?: string;
  sequenceFps?: number;
  sequenceCount?: number;
  waveformPeaks?: number[];
  thumbnailDataUrl?: string;
  proxyStatus: ProxyStatus;
  proxySizeBytes?: number;
  needsRelink?: boolean;
  folder?: string;
  tags?: string[];
  favorite?: boolean;
  trashed?: boolean;
  fingerprint?: string;
  duplicateOfId?: string;
  codecInfo?: string;
  detectedBpm?: number;
}

export interface AmvProject {
  id: string;
  ownerId: string | null;
  name: string;
  templateId: string;
  settings: ProjectSettings;
  tracks: Track[];
  clips: Clip[];
  markers: Marker[];
  mediaManifest: MediaManifestItem[];
  folders?: string[];
  loopIn?: number | null;
  loopOut?: number | null;
  loopEnabled?: boolean;
  bpm?: number;
  beatOffsetSec?: number;
  beatsPerBar?: number;
  beatGridVisible?: boolean;
  snapToBeats?: boolean;
  cloudSynced: boolean;
  createdAtMs: number;
  updatedAtMs: number;
  lastSavedAtMs: number;
}

export interface ProjectSnapshotData {
  settings: ProjectSettings;
  tracks: Track[];
  clips: Clip[];
  markers: Marker[];
  mediaManifest: MediaManifestItem[];
}

export interface ProjectVersion {
  id: string;
  projectId: string;
  label: string;
  trigger: VersionTrigger;
  clipCount: number;
  mediaCount: number;
  durationSec: number;
  snapshot: ProjectSnapshotData;
  createdAtMs: number;
  syncedToCloud?: boolean;
}

export interface TemplatePreset {
  id: string;
  name: string;
  category: string;
  description: string;
  thumbnailUrl: string;
  aspectLabel: string;
  settings: ProjectSettings;
  tracks: Track[];
  markers: Marker[];
}

export interface StorageBreakdown {
  quotaBytes: number;
  usageBytes: number;
  projectsBytes: number;
  versionsBytes: number;
  originalMediaBytes: number;
  proxyMediaBytes: number;
  projectCount: number;
  versionCount: number;
  mediaCount: number;
  proxyCount: number;
}

export interface ExportedProjectFile {
  schemaVersion: 1;
  exportedAt: string;
  app: 'KomaEdit';
  project: Omit<AmvProject, 'ownerId' | 'cloudSynced'>;
  versions: Omit<ProjectVersion, 'syncedToCloud'>[];
}

export interface KeyboardShortcutMap {
  playPause: string;
  shuttleReverse: string;
  shuttlePause: string;
  shuttleForward: string;
  toolSelect: string;
  toolRazor: string;
  toolRipple: string;
  toolRoll: string;
  toolSlip: string;
  toolSlide: string;
  setLoopIn: string;
  setLoopOut: string;
  toggleLoop: string;
  addMarker: string;
  undo: string;
  redo: string;
  copyClip: string;
  pasteClip: string;
  groupClips: string;
  deleteClip: string;
}

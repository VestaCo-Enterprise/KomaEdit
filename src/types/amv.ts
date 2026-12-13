export type MediaKind = 'video' | 'audio' | 'image-sequence' | 'image';
export type ProxyStatus = 'none' | 'generating' | 'ready' | 'failed';
export type VersionTrigger = 'manual' | 'autosave' | 'rollback' | 'template';
export type EditToolMode = 'select' | 'razor' | 'ripple' | 'roll' | 'slip' | 'slide';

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
}

export interface Marker {
  id: string;
  time: number;
  label: string;
  kind: 'beat' | 'section' | 'cut' | 'comment';
  commentText?: string;
  resolved?: boolean;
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

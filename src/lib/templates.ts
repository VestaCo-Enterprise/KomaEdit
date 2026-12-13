import type { AmvProject, Marker, ProjectSettings, TemplatePreset, Track } from '../types/amv';

export const TEMPLATE_PRESETS: TemplatePreset[] = [
  {
    id: 'velocity-beat-sync',
    name: 'Velocity Beat-Sync',
    category: 'Action / Flow',
    description: 'High-frame-rate 60fps 16:9 timeline pre-marked on 140 BPM beat intervals for time-remapped cuts.',
    thumbnailUrl: '/src/assets/images/template_velocity_sync_1797143474004.jpg',
    aspectLabel: '16:9 · 1080p · 60fps',
    settings: {
      width: 1920,
      height: 1080,
      fps: 60,
      durationSec: 45,
      bgColor: '#090B10',
      audioSampleRate: 48000,
      autosaveIntervalSec: 3,
    },
    tracks: [
      { id: 'v2', name: 'V2 · Overlays / FX', type: 'video', muted: false, locked: false },
      { id: 'v1', name: 'V1 · Main Sakuga Cuts', type: 'video', muted: false, locked: false },
      { id: 'a1', name: 'A1 · Master Audio', type: 'audio', muted: false, locked: false },
    ],
    markers: [
      { id: 'm1', time: 0, label: 'Intro', kind: 'section' },
      { id: 'm2', time: 4.5, label: 'Build', kind: 'beat' },
      { id: 'm3', time: 9.0, label: 'Drop 1', kind: 'cut' },
      { id: 'm4', time: 13.5, label: 'Beat Accent', kind: 'beat' },
      { id: 'm5', time: 18.0, label: 'Bridge', kind: 'section' },
      { id: 'm6', time: 24.0, label: 'Drop 2', kind: 'cut' },
    ],
  },
  {
    id: 'sakuga-4k-cinema',
    name: 'Sakuga 4K Widescreen',
    category: 'Cinematic / Story',
    description: 'Film-cadence 24fps UHD canvas tailored for dramatic character cuts, pacing, and clean atmosphere.',
    thumbnailUrl: '/src/assets/images/template_sakuga_action_1797143474105.jpg',
    aspectLabel: '16:9 · 4K UHD · 24fps',
    settings: {
      width: 3840,
      height: 2160,
      fps: 24,
      durationSec: 60,
      bgColor: '#07080B',
      audioSampleRate: 48000,
      autosaveIntervalSec: 3,
    },
    tracks: [
      { id: 'v2', name: 'V2 · Title / Matte', type: 'video', muted: false, locked: false },
      { id: 'v1', name: 'V1 · Primary Story', type: 'video', muted: false, locked: false },
      { id: 'a1', name: 'A1 · Soundtrack', type: 'audio', muted: false, locked: false },
      { id: 'a2', name: 'A2 · SFX / Dialogue', type: 'audio', muted: false, locked: false },
    ],
    markers: [
      { id: 'm1', time: 0, label: 'Cold Open', kind: 'section' },
      { id: 'm2', time: 12.0, label: 'Act I Transition', kind: 'cut' },
      { id: 'm3', time: 28.0, label: 'Climax Rise', kind: 'section' },
    ],
  },
  {
    id: 'lofi-anime-loop',
    name: 'Lo-Fi Retro 4:3 Loop',
    category: 'Vibe / Loop',
    description: 'Classic 4:3 CRT anime frame ratio at 24fps built for atmospheric loops and chill lyric edits.',
    thumbnailUrl: '/src/assets/images/template_lofi_loop_1797143474028.jpg',
    aspectLabel: '4:3 · 1440×1080 · 24fps',
    settings: {
      width: 1440,
      height: 1080,
      fps: 24,
      durationSec: 30,
      bgColor: '#0E1015',
      audioSampleRate: 44100,
      autosaveIntervalSec: 3,
    },
    tracks: [
      { id: 'v1', name: 'V1 · Loop Canvas', type: 'video', muted: false, locked: false },
      { id: 'a1', name: 'A1 · Lo-Fi Beat', type: 'audio', muted: false, locked: false },
    ],
    markers: [
      { id: 'm1', time: 0, label: 'Loop Start', kind: 'section' },
      { id: 'm2', time: 15.0, label: 'Halfway', kind: 'beat' },
    ],
  },
  {
    id: 'mep-collab-part',
    name: 'MEP Collab Segment',
    category: 'Multi-Editor Project',
    description: 'Tight 25-second 30fps studio slot with intro/outro handoff markers ready to share via .koma.json.',
    thumbnailUrl: '/src/assets/images/template_mep_collab_1797143475595.jpg',
    aspectLabel: '16:9 · 1080p · 30fps',
    settings: {
      width: 1920,
      height: 1080,
      fps: 30,
      durationSec: 25,
      bgColor: '#0A0C10',
      audioSampleRate: 48000,
      autosaveIntervalSec: 2,
    },
    tracks: [
      { id: 'v2', name: 'V2 · Transition Handoff', type: 'video', muted: false, locked: false },
      { id: 'v1', name: 'V1 · Part Footage', type: 'video', muted: false, locked: false },
      { id: 'a1', name: 'A1 · MEP Part Audio', type: 'audio', muted: false, locked: false },
    ],
    markers: [
      { id: 'm1', time: 0, label: 'Part In', kind: 'section' },
      { id: 'm2', time: 2.0, label: 'Intro Fade End', kind: 'cut' },
      { id: 'm3', time: 23.0, label: 'Outro Handoff', kind: 'cut' },
    ],
  },
  {
    id: 'vertical-reels-amv',
    name: 'Vertical Short Edit',
    category: 'Social / 9:16',
    description: 'Portrait 1080×1920 60fps canvas optimized for rapid cuts and vertical mobile framing.',
    thumbnailUrl: '/src/assets/images/template_velocity_sync_1797143474004.jpg',
    aspectLabel: '9:16 · 1080×1920 · 60fps',
    settings: {
      width: 1080,
      height: 1920,
      fps: 60,
      durationSec: 30,
      bgColor: '#090B10',
      audioSampleRate: 48000,
      autosaveIntervalSec: 3,
    },
    tracks: [
      { id: 'v2', name: 'V2 · Top Overlay', type: 'video', muted: false, locked: false },
      { id: 'v1', name: 'V1 · Vertical Footage', type: 'video', muted: false, locked: false },
      { id: 'a1', name: 'A1 · Sound Track', type: 'audio', muted: false, locked: false },
    ],
    markers: [
      { id: 'm1', time: 0, label: 'Hook', kind: 'section' },
      { id: 'm2', time: 3.5, label: 'Beat Drop', kind: 'cut' },
    ],
  },
  {
    id: 'blank-studio',
    name: 'Blank Studio Timeline',
    category: 'Custom',
    description: 'Clean empty 1080p60 timeline with no preset markers—start completely from scratch.',
    thumbnailUrl: '/src/assets/images/template_sakuga_action_1797143474105.jpg',
    aspectLabel: '16:9 · 1080p · 60fps',
    settings: {
      width: 1920,
      height: 1080,
      fps: 60,
      durationSec: 60,
      bgColor: '#08090D',
      audioSampleRate: 48000,
      autosaveIntervalSec: 3,
    },
    tracks: [
      { id: 'v1', name: 'V1 · Video', type: 'video', muted: false, locked: false },
      { id: 'a1', name: 'A1 · Audio', type: 'audio', muted: false, locked: false },
    ],
    markers: [],
  },
];

export const RESOLUTION_PRESETS = [
  { label: '1080p Full HD (1920×1080)', width: 1920, height: 1080 },
  { label: '4K UHD (3840×2160)', width: 3840, height: 2160 },
  { label: 'Vertical Reels (1080×1920)', width: 1080, height: 1920 },
  { label: 'Retro 4:3 (1440×1080)', width: 1440, height: 1080 },
  { label: '720p HD (1280×720)', width: 1280, height: 720 },
  { label: 'Cinema 21:9 (2560×1080)', width: 2560, height: 1080 },
];

export const FPS_PRESETS = [23.976, 24, 29.97, 30, 60, 120];

export function generateId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  const timePart = Date.now().toString(36);
  return `${prefix}_${timePart}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function createProjectFromTemplate(
  template: TemplatePreset,
  options: {
    name: string;
    ownerId: string | null;
    cloudSynced: boolean;
    settingsOverride?: Partial<ProjectSettings>;
  },
): AmvProject {
  const now = Date.now();
  const settings: ProjectSettings = {
    ...template.settings,
    ...options.settingsOverride,
  };
  const tracks: Track[] = template.tracks.map((t) => ({ ...t }));
  const markers: Marker[] = template.markers.map((m) => ({
    ...m,
    id: generateId('mrk'),
  }));

  return {
    id: generateId('proj'),
    ownerId: options.ownerId,
    name: options.name.trim() || template.name,
    templateId: template.id,
    settings,
    tracks,
    clips: [],
    markers,
    mediaManifest: [],
    cloudSynced: options.cloudSynced,
    createdAtMs: now,
    updatedAtMs: now,
    lastSavedAtMs: now,
  };
}

import type { KeyboardShortcutMap } from '../types/amv';

const STORAGE_KEY = 'komaedit_shortcuts_v1';

export const DEFAULT_SHORTCUTS: KeyboardShortcutMap = {
  playPause: 'Space',
  shuttleReverse: 'j',
  shuttlePause: 'k',
  shuttleForward: 'l',
  toolSelect: 'v',
  toolRazor: 'c',
  toolRipple: 'r',
  toolRoll: 'n',
  toolSlip: 'y',
  toolSlide: 'u',
  setLoopIn: 'i',
  setLoopOut: 'o',
  toggleLoop: 'p',
  addMarker: 'm',
  undo: 'Ctrl+Z',
  redo: 'Ctrl+Shift+Z',
  copyClip: 'Ctrl+C',
  pasteClip: 'Ctrl+V',
  groupClips: 'Ctrl+G',
  deleteClip: 'Delete',
};

export const SHORTCUT_LABELS: Record<keyof KeyboardShortcutMap, string> = {
  playPause: 'Play / Pause',
  shuttleReverse: 'JKL Shuttle Reverse (J)',
  shuttlePause: 'JKL Shuttle Pause (K)',
  shuttleForward: 'JKL Shuttle Forward (L)',
  toolSelect: 'Select / Move Tool',
  toolRazor: 'Razor / Blade Tool',
  toolRipple: 'Ripple Edit Mode',
  toolRoll: 'Roll Edit Mode',
  toolSlip: 'Slip Edit Mode',
  toolSlide: 'Slide Edit Mode',
  setLoopIn: 'Set Loop In Point',
  setLoopOut: 'Set Loop Out Point',
  toggleLoop: 'Toggle Loop Region',
  addMarker: 'Add Marker at Playhead',
  undo: 'Undo Action',
  redo: 'Redo Action',
  copyClip: 'Copy Selected Clips',
  pasteClip: 'Paste Clips at Playhead',
  groupClips: 'Group / Ungroup Clips',
  deleteClip: 'Delete Selected Clips',
};

export function loadShortcuts(): KeyboardShortcutMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SHORTCUTS };
    const parsed = JSON.parse(raw) as Partial<KeyboardShortcutMap>;
    return { ...DEFAULT_SHORTCUTS, ...parsed };
  } catch {
    return { ...DEFAULT_SHORTCUTS };
  }
}

export function saveShortcuts(map: KeyboardShortcutMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

export function resetShortcuts(): KeyboardShortcutMap {
  saveShortcuts(DEFAULT_SHORTCUTS);
  return { ...DEFAULT_SHORTCUTS };
}

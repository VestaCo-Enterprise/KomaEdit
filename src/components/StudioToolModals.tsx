import { useState } from 'react';
import { Check, Keyboard, MessageSquare, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { resetShortcuts, saveShortcuts, SHORTCUT_LABELS } from '../lib/shortcuts';
import type { KeyboardShortcutMap, Marker } from '../types/amv';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  shortcuts: KeyboardShortcutMap;
  onClose: () => void;
  onChangeShortcuts: (next: KeyboardShortcutMap) => void;
}

export function KeyboardShortcutsModal({
  isOpen,
  shortcuts,
  onClose,
  onChangeShortcuts,
}: KeyboardShortcutsModalProps) {
  const [capturingKey, setCapturingKey] = useState<keyof KeyboardShortcutMap | null>(null);

  if (!isOpen) return null;

  const handleKeyCapture = (
    field: keyof KeyboardShortcutMap,
    e: React.KeyboardEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const parts: string[] = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.shiftKey) parts.push('Shift');
    if (e.altKey) parts.push('Alt');
    const key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
      parts.push(key);
      const combo = parts.join('+');
      const next = { ...shortcuts, [field]: combo };
      saveShortcuts(next);
      onChangeShortcuts(next);
      setCapturingKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 dark:bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <div className="w-full max-w-xl bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/10 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 id="shortcuts-title" className="text-base font-semibold text-zinc-950 dark:text-white">
              Keyboard Shortcut Editor
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const defaults = resetShortcuts();
                onChangeShortcuts(defaults);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white border border-zinc-200 dark:border-white/10 rounded-md transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close keyboard shortcuts"
              className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white rounded-lg hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-200 dark:divide-white/[0.06] px-5">
          {(Object.keys(SHORTCUT_LABELS) as (keyof KeyboardShortcutMap)[]).map((field) => {
            const isCapturing = capturingKey === field;
            return (
              <div key={field} className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-xs text-zinc-800 dark:text-zinc-200">{SHORTCUT_LABELS[field]}</span>
                <button
                  type="button"
                  onClick={() => setCapturingKey(isCapturing ? null : field)}
                  onKeyDown={(e) => {
                    if (isCapturing) handleKeyCapture(field, e);
                  }}
                  className={`px-3 py-1 text-xs font-mono rounded-md border transition-colors min-w-[110px] text-center ${
                    isCapturing
                      ? 'border-blue-600 bg-blue-600/15 text-blue-700 dark:text-white'
                      : 'border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0C0E] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/25'
                  }`}
                >
                  {isCapturing ? 'Press key...' : shortcuts[field]}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface TimelineCommentsDrawerProps {
  isOpen: boolean;
  markers: Marker[];
  currentTime: number;
  onClose: () => void;
  onSeek: (time: number) => void;
  onAddComment: (time: number, label: string, commentText: string) => void;
  onToggleResolved: (markerId: string) => void;
  onDeleteMarker: (markerId: string) => void;
}

export function TimelineCommentsDrawer({
  isOpen,
  markers,
  currentTime,
  onClose,
  onSeek,
  onAddComment,
  onToggleResolved,
  onDeleteMarker,
}: TimelineCommentsDrawerProps) {
  const [note, setNote] = useState('');

  if (!isOpen) return null;

  const sorted = [...markers].sort((a, b) => a.time - b.time);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    onAddComment(currentTime, `Note @ ${currentTime.toFixed(2)}s`, note.trim());
    setNote('');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 dark:bg-black/60" role="dialog" aria-modal="true">
      <div className="w-full max-w-md bg-white dark:bg-[#121317] border-l border-zinc-200 dark:border-white/10 h-full flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">Markers &amp; Timeline Comments</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close markers and comments"
            className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white rounded-lg hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#0E1014] space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>Add Edit Note at Playhead</span>
            <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">{currentTime.toFixed(2)}s</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Sync flash impact frame here..."
              className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-[#0B0C0E] border border-zinc-200 dark:border-white/10 rounded-lg text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </form>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-200 dark:divide-white/[0.06]">
          {sorted.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No markers or edit notes yet. Add beat markers or timeline comments above.
            </div>
          ) : (
            sorted.map((m) => (
              <div key={m.id} className="px-5 py-3 hover:bg-zinc-50 dark:hover:bg-white/[0.02] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSeek(m.time)}
                    className="text-xs font-medium text-zinc-950 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-2 text-left"
                  >
                    <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">{m.time.toFixed(2)}s</span>
                    <span>{m.label}</span>
                  </button>
                  <div className="flex items-center gap-1">
                    {m.kind === 'comment' && (
                      <button
                        type="button"
                        onClick={() => onToggleResolved(m.id)}
                        title={m.resolved ? 'Mark unresolved' : 'Mark resolved'}
                        className={`p-1 rounded ${
                          m.resolved ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10' : 'text-zinc-400 hover:text-zinc-900 dark:text-zinc-500 dark:hover:text-white'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteMarker(m.id)}
                      title="Delete marker"
                      className="p-1 text-zinc-400 dark:text-zinc-500 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {m.commentText && (
                  <p className={`text-xs ${m.resolved ? 'line-through text-zinc-400 dark:text-zinc-500' : 'text-zinc-700 dark:text-zinc-300'}`}>
                    {m.commentText}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <div className="w-full max-w-xl bg-[#13161D] border border-white/10 rounded-xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-rose-400" />
            <h2 id="shortcuts-title" className="text-base font-semibold text-white">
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
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-300 hover:text-white border border-white/10 rounded-md"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close keyboard shortcuts"
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06] px-5">
          {(Object.keys(SHORTCUT_LABELS) as (keyof KeyboardShortcutMap)[]).map((field) => {
            const isCapturing = capturingKey === field;
            return (
              <div key={field} className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-xs text-slate-200">{SHORTCUT_LABELS[field]}</span>
                <button
                  type="button"
                  onClick={() => setCapturingKey(isCapturing ? null : field)}
                  onKeyDown={(e) => {
                    if (isCapturing) handleKeyCapture(field, e);
                  }}
                  className={`px-3 py-1 text-xs font-mono rounded-md border transition-colors min-w-[110px] text-center ${
                    isCapturing
                      ? 'border-rose-500 bg-rose-500/20 text-white'
                      : 'border-white/10 bg-[#0B0D11] text-slate-300 hover:border-white/25'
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
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" role="dialog" aria-modal="true">
      <div className="w-full max-w-md bg-[#13161D] border-l border-white/10 h-full flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-rose-400" />
            <h2 className="text-base font-semibold text-white">Markers &amp; Timeline Comments</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close markers and comments"
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 border-b border-white/[0.08] bg-[#0E1117] space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Add Edit Note at Playhead</span>
            <span className="font-mono tabular-nums text-rose-400">{currentTime.toFixed(2)}s</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Sync flash impact frame here..."
              className="flex-1 px-3 py-1.5 text-xs bg-[#0B0D11] border border-white/10 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </form>

        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
          {sorted.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No markers or edit notes yet. Add beat markers or timeline comments above.
            </div>
          ) : (
            sorted.map((m) => (
              <div key={m.id} className="px-5 py-3 hover:bg-white/[0.02] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSeek(m.time)}
                    className="text-xs font-medium text-white hover:text-rose-400 flex items-center gap-2 text-left"
                  >
                    <span className="font-mono tabular-nums text-rose-400">{m.time.toFixed(2)}s</span>
                    <span>{m.label}</span>
                  </button>
                  <div className="flex items-center gap-1">
                    {m.kind === 'comment' && (
                      <button
                        type="button"
                        onClick={() => onToggleResolved(m.id)}
                        title={m.resolved ? 'Mark unresolved' : 'Mark resolved'}
                        className={`p-1 rounded ${
                          m.resolved ? 'text-emerald-400 bg-emerald-500/10' : 'text-slate-500 hover:text-white'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteMarker(m.id)}
                      title="Delete marker"
                      className="p-1 text-slate-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {m.commentText && (
                  <p className={`text-xs ${m.resolved ? 'line-through text-slate-500' : 'text-slate-300'}`}>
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

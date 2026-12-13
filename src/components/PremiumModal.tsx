import { Check, Lock, X } from 'lucide-react';

interface PremiumModalProps {
  isOpen: boolean;
  isPro: boolean;
  isSignedIn: boolean;
  onClose: () => void;
  onActivatePro: () => void;
  onDeactivatePro: () => void;
  onSignIn: () => Promise<void>;
}

const PRO_CAPABILITIES = [
  {
    title: 'AI Beat Cut Planner',
    description:
      'Generates time-stamped beat cut sequences, suggested camera impacts, and effect triggers synced to your song BPM and drop notes.',
  },
  {
    title: 'AI Scene Frame Analyzer',
    description:
      'Inspects your selected video frame at the playhead and recommends matching LUT presets, exposure settings, and overlay treatments.',
  },
  {
    title: 'Side-by-Side AI Edit Coach',
    description:
      'Live editing chat that inspects your timeline pacing, beat alignment, recent edit steps, and playhead frames alongside your workspace (disabled in Eco 4GB mode).',
  },
  {
    title: 'One-Click Timeline Application',
    description:
      'Push AI-generated cut markers and LUT grades directly onto your active project tracks without manual setup.',
  },
];

export function PremiumModal({
  isOpen,
  isPro,
  isSignedIn,
  onClose,
  onActivatePro,
  onDeactivatePro,
  onSignIn,
}: PremiumModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-modal-title"
    >
      <div className="w-full max-w-lg bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.1] rounded-xl overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-white/[0.08] flex items-center justify-between">
          <div>
            <h2
              id="pro-modal-title"
              className="text-base font-semibold text-zinc-950 dark:text-white"
            >
              KomaEdit Pro
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              AI Director &amp; Scene Intelligence · $12 / month
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white rounded-md hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="space-y-3">
            {PRO_CAPABILITIES.map((item) => (
              <div
                key={item.title}
                className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-white/[0.06] space-y-1"
              >
                <div className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-white">
                  {isPro ? (
                    <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  )}
                  <span>{item.title}</span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed pl-5.5">
                  {item.description}
                </p>
              </div>
            ))}
          </div>

          {!isSignedIn && !isPro && (
            <div className="p-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
              <span className="text-xs text-zinc-600 dark:text-zinc-400">
                Sign in with Google to link Pro features to your workspace.
              </span>
              <button
                type="button"
                onClick={onSignIn}
                className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-white/[0.1] text-zinc-900 dark:text-white rounded-md hover:bg-zinc-50 dark:hover:bg-zinc-700 shrink-0"
              >
                Sign In
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-zinc-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
            {isPro ? (
              <>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  KomaEdit Pro is active on this workspace.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onDeactivatePro();
                      onClose();
                    }}
                    className="px-3 py-2 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white border border-zinc-300 dark:border-white/[0.1] rounded-md"
                  >
                    Switch to Free
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 rounded-md"
                  >
                    Done
                  </button>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white border border-zinc-300 dark:border-white/[0.1] rounded-md"
                >
                  Stay on Free Plan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onActivatePro();
                    onClose();
                  }}
                  className="px-4 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-white rounded-md transition-colors"
                >
                  Upgrade to KomaEdit Pro
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

import { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowRight, Check, Lock, Pause, Play, RotateCcw } from 'lucide-react';
import { ThemeToggleButton } from '../lib/theme';
import type { SettingsSectionId } from './SettingsPage';

interface LandingPageProps {
  user: User | null;
  isPro: boolean;
  projectCount: number;
  onSignUpOrIn: () => Promise<void>;
  onEnterStudio: () => void;
  onOpenProModal: () => void;
  onOpenSettings: (section?: SettingsSectionId) => void;
}

const CAPABILITIES = [
  {
    num: '01.',
    title: 'Multi-Track NLE Timeline',
    body: 'Layer unlimited video, audio, and lyric tracks with razor splits, ripple, roll, slip, and slide trimming. Undo deep edit stacks cleanly.',
    specs: '60/120 fps · Snap to beat · Frame scrub',
  },
  {
    num: '02.',
    title: 'Beat Sync & Audio Mastering',
    body: 'Detect BPM automatically or tap tempo by hand. Align cuts on the bar grid and shape sound with 3-band EQ, compression, and ducking.',
    specs: 'Auto BPM · Karaoke SRT · Web Audio DSP',
  },
  {
    num: '03.',
    title: 'Keyframes, Keying & Color',
    body: 'Animate position, scale, rotation, and speed curves with Bezier easing. Apply chroma/luma keying, masking, LUTs, and live RGB waveform scopes.',
    specs: 'Speed ramps · Chroma key · 6 Film LUTs',
  },
  {
    num: '04.',
    title: 'Local-First & Direct Export',
    body: 'Edit privately with browser IndexedDB persistence or sync timelines to your Google account. Export WebM/MP4 video, WAV audio mixes, and PNG frames.',
    specs: 'Offline storage · .koma.json · Direct render',
  },
];

const FREE_ITEMS = [
  'Unlimited multi-track video, audio & text timeline',
  'Auto BPM beat detection, tap tempo & beat-snap grid',
  'Keyframe animation, speed ramps & easing curves',
  'Chroma key, luma key, masking & adjustment layers',
  'Color grading controls, 6 presets & live RGB scope',
  'Offline IndexedDB storage + Google Cloud Sync',
  'WebM/MP4 render, WAV mixdown & SRT subtitle export',
];

const PRO_ITEMS = [
  'Everything included in KomaEdit Free',
  'AI Beat Cut Planner mapped to song drops and chorus energy',
  'AI Scene Frame Analyzer for automatic LUT & effect matching',
  'Smart pacing & transition timing suggestions per track',
  'Early access to upcoming batch render presets',
];

export function LandingPage({
  user,
  isPro,
  projectCount,
  onSignUpOrIn,
  onEnterStudio,
  onOpenProModal,
  onOpenSettings,
}: LandingPageProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const toggleShowcasePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play();
      setIsVideoPlaying(true);
    } else {
      video.pause();
      setIsVideoPlaying(false);
    }
  };

  const restartShowcasePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    void video.play();
    setIsVideoPlaying(true);
  };

  const handleAuthAction = async () => {
    if (user) {
      onEnterStudio();
      return;
    }
    setSigningIn(true);
    try {
      await onSignUpOrIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen koma-canvas bg-zinc-50 dark:bg-[#0B0C0E] text-zinc-900 dark:text-zinc-100 flex flex-col transition-colors">
      {/* Top Bar: 3 clean zones */}
      <header className="sticky top-0 z-30 koma-header bg-zinc-50/95 dark:bg-[#0B0C0E]/95 backdrop-blur border-b border-zinc-200 dark:border-white/[0.08]">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-zinc-950 dark:text-white whitespace-nowrap shrink-0"
          >
            KomaEdit
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            <a
              href="#architecture"
              className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Editor
            </a>
            <a
              href="#capabilities"
              className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#pricing"
              className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Pricing
            </a>
            <button
              type="button"
              onClick={onEnterStudio}
              className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {projectCount > 0 ? `Projects (${projectCount})` : 'Open Studio'}
            </button>
            <button
              type="button"
              onClick={() => onOpenSettings('palette')}
              className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Settings
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggleButton />
            <button
              type="button"
              disabled={signingIn}
              onClick={handleAuthAction}
              className="koma-btn-primary px-4 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-white rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {user ? 'Go to Projects' : signingIn ? 'Connecting...' : 'Sign Up Free'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-[1200px] mx-auto px-6 pt-16 pb-14 lg:pt-24 lg:pb-20">
          <div className="max-w-3xl space-y-6">
            <p className="text-xs font-medium tracking-wide text-zinc-500 dark:text-zinc-400">
              Browser AMV Workstation · Offline &amp; Cloud Sync
            </p>
            <h1
              className="font-display font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.08]"
              style={{ fontSize: 'clamp(2.25rem, 4.4vw, 3.75rem)', textWrap: 'balance' }}
            >
              Frame-accurate AMV editing, stripped of clutter.
            </h1>
            <p className="text-base sm:text-lg text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
              Cut anime footage to the beat directly in your browser. Layer tracks, sculpt speed ramps, keyframe transforms, grade with film LUTs, and export clean video without heavy desktop installs.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              <button
                type="button"
                disabled={signingIn}
                onClick={handleAuthAction}
                className="koma-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-white rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {user ? 'Open Your Workspace' : signingIn ? 'Opening Google Sign-Up...' : 'Sign Up with Google'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onEnterStudio}
                className="px-4 py-2.5 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white border border-zinc-300 dark:border-white/[0.12] bg-white dark:bg-zinc-900/60 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {user ? 'Project Hub' : 'Launch Offline Studio'}
              </button>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-500">
              <span>No desktop install</span>
              <span aria-hidden="true">·</span>
              <span>Zero watermarks</span>
              <span aria-hidden="true">·</span>
              <span>All core editing tools free</span>
            </div>
          </div>
        </section>

        {/* Workstation Screen-Capture Showpiece Video */}
        <section id="architecture" className="max-w-[1200px] mx-auto px-6 pb-20 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
                See the workstation in motion
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Live screen capture showing beat-locked razor splits, LUT grading, kinetic FX sliders, and side-by-side AI Edit Coach feedback inside the browser.
              </p>
            </div>
            <button
              type="button"
              onClick={onEnterStudio}
              className="koma-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-white rounded-md transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Try in Studio
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
            {/* Showcase Window Header */}
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-medium text-zinc-900 dark:text-zinc-200 truncate">
                  Sequence 01 · Sakuga Beat-Sync Showcase
                </span>
                <span className="hidden md:inline font-mono tabular-nums text-zinc-400 dark:text-zinc-500 whitespace-nowrap">
                  1280×720 · 24 fps · 140 BPM
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={toggleShowcasePlayback}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white border border-zinc-200 dark:border-white/[0.1] rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  {isVideoPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      Play
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={restartShowcasePlayback}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white border border-zinc-200 dark:border-white/[0.1] rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Replay
                </button>
              </div>
            </div>

            {/* 16:9 Screen Recording Player */}
            <div className="aspect-video w-full bg-[#0B0C0E]">
              <video
                ref={videoRef}
                src="/assets/komaedit-showcase.mp4"
                poster="/assets/komaedit-showcase-poster.jpg"
                autoPlay
                loop
                muted
                playsInline
                controls
                preload="metadata"
                onPlay={() => setIsVideoPlaying(true)}
                onPause={() => setIsVideoPlaying(false)}
                className="w-full h-full object-cover block"
              >
                Your browser does not support embedded MP4 showcase playback.
              </video>
            </div>

            {/* Quiet Technical Caption Bar */}
            <div className="px-4 py-2.5 border-t border-zinc-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>Beat 16 razor split</span>
                <span aria-hidden="true">·</span>
                <span>Cyberpunk Neon LUT &amp; RGB scope</span>
                <span aria-hidden="true">·</span>
                <span>Side-by-side AI Edit Coach</span>
              </div>
              <span className="font-mono tabular-nums text-[11px] text-zinc-400 dark:text-zinc-500 whitespace-nowrap">
                komaedit.app/studio/sakuga-beat-sync
              </span>
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section
          id="capabilities"
          className="border-t border-zinc-200 dark:border-white/[0.08] py-20"
        >
          <div className="max-w-[1200px] mx-auto px-6 space-y-10">
            <div className="max-w-xl space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
                Built around rhythm and precision
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Every core editing tool runs locally at full speed—from multi-track trimming to Web Audio mastering and client-side rendering.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-8">
              {CAPABILITIES.map((cap) => (
                <div
                  key={cap.num}
                  className="pt-5 border-t border-zinc-200 dark:border-white/[0.08] space-y-2"
                >
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                      <span className="font-mono text-xs text-zinc-400 dark:text-zinc-500 mr-2">
                        {cap.num}
                      </span>
                      {cap.title}
                    </h3>
                  </div>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {cap.body}
                  </p>
                  <p className="text-xs font-mono text-zinc-500 dark:text-zinc-500 pt-1">
                    {cap.specs}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing: Free vs. Pro (AI Features Gated) */}
        <section
          id="pricing"
          className="border-t border-zinc-200 dark:border-white/[0.08] py-20"
        >
          <div className="max-w-[1200px] mx-auto px-6 space-y-10">
            <div className="max-w-xl space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
                Simple plans for solo editors and AI-assisted cuts
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Edit, grade, and export for free. Upgrade to KomaEdit Pro when you want automated AI cut planning and scene frame color matching.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
              {/* Free Plan */}
              <div className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-xl p-7 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex items-baseline justify-between">
                    <div>
                      <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                        KomaEdit Studio
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        For independent AMV editors
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-2xl font-bold font-mono tabular-nums text-zinc-950 dark:text-white">
                        $0
                      </span>
                      <span className="text-xs text-zinc-500"> / forever</span>
                    </div>
                  </div>

                  <ul className="space-y-2.5 pt-2 border-t border-zinc-100 dark:border-white/[0.06]">
                    {FREE_ITEMS.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-zinc-300"
                      >
                        <Check className="w-4 h-4 text-zinc-900 dark:text-zinc-200 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={handleAuthAction}
                  className="w-full py-2.5 px-4 text-xs font-medium border border-zinc-300 dark:border-white/[0.15] text-zinc-900 dark:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-md transition-colors"
                >
                  {user ? 'Open Free Studio' : 'Start Free with Google'}
                </button>
              </div>

              {/* Pro Plan */}
              <div className="koma-surface bg-white dark:bg-[#121317] border border-zinc-900 dark:border-white/30 rounded-xl p-7 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex items-baseline justify-between">
                    <div>
                      <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                        KomaEdit Pro
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Includes AI Director &amp; Frame Analysis
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-2xl font-bold font-mono tabular-nums text-zinc-950 dark:text-white">
                        $12
                      </span>
                      <span className="text-xs text-zinc-500"> / month</span>
                    </div>
                  </div>

                  <ul className="space-y-2.5 pt-2 border-t border-zinc-100 dark:border-white/[0.06]">
                    {PRO_ITEMS.map((item, idx) => (
                      <li
                        key={item}
                        className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-zinc-300"
                      >
                        {idx === 0 ? (
                          <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                        ) : (
                          <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                        )}
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onOpenProModal}
                  className="koma-btn-primary w-full py-2.5 px-4 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-white rounded-md transition-colors"
                >
                  {isPro ? 'KomaEdit Pro Active' : 'Unlock KomaEdit Pro'}
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-zinc-200 dark:border-white/[0.08] py-8">
        <div className="max-w-[1200px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-3">
            <span className="font-display font-semibold text-zinc-900 dark:text-zinc-200">
              KomaEdit
            </span>
            <span aria-hidden="true">·</span>
            <span>Browser AMV Workstation</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={onEnterStudio}
              className="hover:text-zinc-900 dark:hover:text-white transition-colors"
            >
              Project Hub
            </button>
            <button
              type="button"
              onClick={() => onOpenSettings('plan')}
              className="hover:text-zinc-900 dark:hover:text-white transition-colors"
            >
              Settings &amp; Plan
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

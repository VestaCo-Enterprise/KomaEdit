import { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Cloud,
  Copy,
  Download,
  FolderOpen,
  HardDrive,
  Lock,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatBytes } from '../lib/storage';
import { TEMPLATE_PRESETS } from '../lib/templates';
import { ThemeToggleButton } from '../lib/theme';
import type { AmvProject, StorageBreakdown, TemplatePreset } from '../types/amv';
import type { SettingsSectionId } from './SettingsPage';
import { TemplateWireframe } from './TemplateWireframe';

interface ProjectHubProps {
  projects: AmvProject[];
  loading: boolean;
  user: User | null;
  isPro: boolean;
  syncingCloud: boolean;
  storageStats: StorageBreakdown | null;
  onOpenProject: (project: AmvProject) => void;
  onOpenWizard: (templateId?: string) => void;
  onDuplicateProject: (project: AmvProject) => void;
  onDeleteProject: (project: AmvProject) => void;
  onExportProject: (project: AmvProject) => void;
  onImportProjectFile: (file: File) => void;
  onSyncProjectToCloud: (project: AmvProject) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncAllFromCloud: () => void;
  onOpenStorageMonitor: () => void;
  onOpenProModal: () => void;
  onOpenSettings: (section?: SettingsSectionId) => void;
  onGoHome: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatRelativeDate(ms: number): string {
  const diff = Date.now() - ms;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function ProjectHub({
  projects,
  loading,
  user,
  isPro,
  syncingCloud,
  storageStats,
  onOpenProject,
  onOpenWizard,
  onDuplicateProject,
  onDeleteProject,
  onExportProject,
  onImportProjectFile,
  onSyncProjectToCloud,
  onSignIn,
  onSignOut,
  onSyncAllFromCloud,
  onOpenStorageMonitor,
  onOpenProModal,
  onOpenSettings,
  onGoHome,
}: ProjectHubProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'cloud' | 'local'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredProjects = projects.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;
    if (filter === 'cloud') return p.cloudSynced;
    if (filter === 'local') return !p.cloudSynced;
    return true;
  });

  const getTemplateById = (templateId: string): TemplatePreset => {
    return TEMPLATE_PRESETS.find((t) => t.id === templateId) || TEMPLATE_PRESETS[0];
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.name.endsWith('.json')) {
      onImportProjectFile(file);
    }
  };

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div
      className="min-h-screen koma-canvas bg-zinc-50 dark:bg-[#0B0C0E] text-zinc-900 dark:text-zinc-100 flex flex-col transition-colors"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={handleDrop}
    >
      {/* Minimalist Top Bar */}
      <header className="sticky top-0 z-30 koma-header bg-zinc-50/95 dark:bg-[#0B0C0E]/95 backdrop-blur border-b border-zinc-200 dark:border-white/[0.08]">
        <div className="max-w-[1320px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={onGoHome}
            className="font-display text-lg font-bold tracking-tight text-zinc-950 dark:text-white whitespace-nowrap shrink-0"
          >
            KomaEdit
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            <button
              type="button"
              onClick={onGoHome}
              className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('recent-projects')}
              className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Projects
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('templates-library')}
              className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Templates
            </button>
            <button
              type="button"
              onClick={onOpenStorageMonitor}
              className="hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Storage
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
              onClick={() => onOpenWizard()}
              className="koma-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Project
            </button>
          </div>
        </div>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.koma.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportProjectFile(f);
          e.target.value = '';
        }}
      />

      {isDraggingFile && (
        <div className="fixed inset-0 z-40 bg-zinc-900/50 dark:bg-black/75 border-2 border-dashed border-blue-600 flex items-center justify-center pointer-events-none">
          <div className="bg-white dark:bg-[#121317] px-6 py-4 rounded-lg border border-zinc-200 dark:border-white/10 text-center space-y-1">
            <Upload className="w-6 h-6 text-blue-600 dark:text-blue-400 mx-auto" />
            <div className="text-sm font-medium text-zinc-900 dark:text-white">
              Drop .koma.json project file to import
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-6 py-8 space-y-12">
        {/* Studio Toolbar */}
        <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold text-zinc-950 dark:text-white tracking-tight">
              Project Workspace
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Open recent timelines, sync edits with Google, or start from a sequence template.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenSettings('plan')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isPro
                  ? 'bg-blue-600/10 border-blue-600/30 text-blue-700 dark:text-blue-300'
                  : 'koma-surface bg-white dark:bg-zinc-900 border-zinc-200 dark:border-white/[0.1] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              {isPro ? 'KomaEdit Pro' : 'Plan & Pro'}
            </button>

            {storageStats && (
              <button
                type="button"
                onClick={onOpenStorageMonitor}
                className="inline-flex items-center gap-2 px-3 py-2 text-xs bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-white/[0.1] rounded-md text-zinc-700 dark:text-zinc-300 transition-colors whitespace-nowrap shrink-0"
              >
                <HardDrive className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                <span className="font-mono tabular-nums">
                  {formatBytes(storageStats.usageBytes)} used
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-white/[0.1] rounded-md text-zinc-800 dark:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
              Import .koma.json
            </button>

            {user ? (
              <div className="flex items-center gap-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.1] rounded-md px-3 py-1.5">
                <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="text-xs text-zinc-800 dark:text-zinc-200 max-w-[160px] truncate">
                  {user.email || user.displayName}
                </span>
                <button
                  type="button"
                  onClick={onSyncAllFromCloud}
                  disabled={syncingCloud}
                  title="Sync projects with cloud"
                  className="p-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  title="Sign out"
                  className="p-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-white/[0.1] rounded-md text-zinc-800 dark:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Sign in for Cloud Sync
              </button>
            )}
          </div>
        </section>

        {/* Recent Projects List */}
        <section id="recent-projects" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <h2 className="text-lg font-semibold text-zinc-950 dark:text-white">
                Recent Projects
              </h2>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {filteredProjects.length} {filteredProjects.length === 1 ? 'project' : 'projects'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter projects..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.1] rounded-md text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-600 w-52"
                />
              </div>

              <div className="flex items-center p-0.5 bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.08] rounded-md">
                {(['all', 'cloud', 'local'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      filter === tab
                        ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {tab === 'all' ? 'All' : tab === 'cloud' ? 'Cloud Synced' : 'Local Only'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-44 bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.06] rounded-lg animate-pulse"
                />
              ))}
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg p-10 text-center space-y-3">
              <FolderOpen className="w-7 h-7 text-zinc-400 dark:text-zinc-500 mx-auto" />
              <div className="text-base font-medium text-zinc-900 dark:text-white">
                {projects.length === 0 ? 'No AMV projects yet' : 'No projects match your filter'}
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
                Start from a sequence template below or import an existing `.koma.json` archive.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onOpenWizard()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded-md transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Project Wizard
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProjects.map((project) => {
                const offlineMediaCount = project.mediaManifest.filter((m) => m.needsRelink).length;
                const tpl = getTemplateById(project.templateId);
                return (
                  <div
                    key={project.id}
                    className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 rounded-lg overflow-hidden flex flex-col transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProject(project)}
                      className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <TemplateWireframe
                        width={project.settings.width}
                        height={project.settings.height}
                        tracks={project.tracks.length > 0 ? project.tracks : tpl.tracks}
                        markers={project.markers}
                        durationSec={project.settings.durationSec}
                        compact
                      />
                    </button>

                    <div className="px-4 py-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenProject(project)}
                            className="text-sm font-semibold text-zinc-950 dark:text-white hover:underline truncate text-left"
                          >
                            {project.name}
                          </button>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                            {formatRelativeDate(project.updatedAtMs)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                          <span>
                            {project.settings.width}×{project.settings.height}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{project.settings.fps} fps</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDuration(project.settings.durationSec)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{project.clips.length} clips</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                          {project.cloudSynced ? (
                            <span className="inline-flex items-center gap-1 text-zinc-700 dark:text-zinc-300">
                              <Cloud className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                              Cloud Synced
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <HardDrive className="w-3 h-3 text-zinc-400 dark:text-zinc-500" />
                              Local Browser Storage
                            </span>
                          )}
                          {offlineMediaCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                                <AlertCircle className="w-3 h-3" />
                                {offlineMediaCount} needs relink
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-zinc-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenProject(project)}
                          className="koma-btn-primary px-3 py-1.5 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-950 rounded transition-colors whitespace-nowrap"
                        >
                          Open Editor
                        </button>

                        <div className="flex items-center gap-1">
                          {user && !project.cloudSynced && (
                            <button
                              type="button"
                              onClick={() => onSyncProjectToCloud(project)}
                              title="Enable Cloud Sync"
                              className="p-1.5 text-zinc-500 hover:text-blue-600 dark:text-zinc-400 dark:hover:text-blue-400 rounded hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                            >
                              <Cloud className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDuplicateProject(project)}
                            title="Duplicate Project"
                            className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white rounded hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onExportProject(project)}
                            title="Export .koma.json"
                            className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white rounded hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>

                          {confirmDeleteId === project.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteProject(project);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-[11px] font-medium bg-red-600 hover:bg-red-500 text-white rounded transition-colors"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(project.id)}
                              title="Delete Project"
                              className="p-1.5 text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400 rounded hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Project Templates Library */}
        <section id="templates-library" className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-950 dark:text-white">
              Sequence Templates
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Prebuilt multi-track timelines with aspect ratios, frame rates, and cue markers configured.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {TEMPLATE_PRESETS.map((tpl: TemplatePreset) => (
              <div
                key={tpl.id}
                className="koma-surface bg-white dark:bg-[#121317] border border-zinc-200 dark:border-white/[0.08] rounded-lg overflow-hidden flex flex-col"
              >
                <TemplateWireframe
                  width={tpl.settings.width}
                  height={tpl.settings.height}
                  tracks={tpl.tracks}
                  markers={tpl.markers}
                  durationSec={tpl.settings.durationSec}
                />
                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>{tpl.category}</span>
                      <span className="font-mono tabular-nums">{tpl.aspectLabel}</span>
                    </div>
                    <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                      {tpl.name}
                    </h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2.5 border-t border-zinc-100 dark:border-white/[0.06]">
                    <span className="text-xs text-zinc-500 tabular-nums">
                      {tpl.tracks.length} tracks · {tpl.markers.length} markers
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenWizard(tpl.id)}
                      className="px-3 py-1.5 text-xs font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-900 dark:hover:bg-zinc-100 text-zinc-900 dark:text-white hover:text-white dark:hover:text-zinc-950 rounded transition-colors whitespace-nowrap"
                    >
                      Use Template
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

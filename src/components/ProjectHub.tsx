import { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Cloud,
  Copy,
  Download,
  FolderOpen,
  HardDrive,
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
import type { AmvProject, StorageBreakdown, TemplatePreset } from '../types/amv';

interface ProjectHubProps {
  projects: AmvProject[];
  loading: boolean;
  user: User | null;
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

  const getTemplateThumb = (templateId: string): string => {
    return (
      TEMPLATE_PRESETS.find((t) => t.id === templateId)?.thumbnailUrl ||
      TEMPLATE_PRESETS[0].thumbnailUrl
    );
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
      className="min-h-screen bg-[#0B0D11] text-slate-100 flex flex-col"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={handleDrop}
    >
      {/* Top Bar Contract: Zone 1 (Wordmark) — Zone 2 (4 Nav Links) — Zone 3 (1 Primary CTA) */}
      <header className="sticky top-0 z-30 bg-[#0B0D11]/95 backdrop-blur border-b border-white/[0.08]">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#recent-projects"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            KomaEdit
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <button
              type="button"
              onClick={() => scrollToSection('recent-projects')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Recent Projects
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('templates-library')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Templates
            </button>
            <button
              type="button"
              onClick={onOpenStorageMonitor}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Storage
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Import File
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onOpenWizard()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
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

      {/* Drag-drop overlay for .koma.json project files */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-40 bg-black/75 border-2 border-dashed border-rose-500 flex items-center justify-center pointer-events-none">
          <div className="bg-[#13161D] px-6 py-4 rounded-xl border border-white/10 text-center space-y-1">
            <Upload className="w-6 h-6 text-rose-400 mx-auto" />
            <div className="text-sm font-medium text-white">Drop .koma.json project file to import</div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-6 py-8 space-y-12">
        {/* Studio Toolbar: Cloud Account, Search, Filter & Storage */}
        <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold text-white tracking-tight">
              AMV Studio Workspace
            </h1>
            <p className="text-sm text-slate-400">
              Manage offline browser projects, sync timelines to the cloud, and launch from starter templates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {storageStats && (
              <button
                type="button"
                onClick={onOpenStorageMonitor}
                className="inline-flex items-center gap-2 px-3 py-2 text-xs bg-[#13161D] hover:bg-[#1A1E28] border border-white/[0.08] rounded-lg text-slate-300 transition-colors whitespace-nowrap shrink-0"
              >
                <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-mono tabular-nums">
                  {formatBytes(storageStats.usageBytes)} used
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium bg-[#13161D] hover:bg-[#1A1E28] border border-white/[0.08] rounded-lg text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-slate-400" />
              Import .koma.json
            </button>

            {user ? (
              <div className="flex items-center gap-2 bg-[#13161D] border border-white/[0.08] rounded-lg px-3 py-1.5">
                <Cloud className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="text-xs text-slate-200 max-w-[160px] truncate">
                  {user.email || user.displayName}
                </span>
                <button
                  type="button"
                  onClick={onSyncAllFromCloud}
                  disabled={syncingCloud}
                  title="Sync projects with cloud"
                  className="p-1 text-slate-400 hover:text-white transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  title="Sign out"
                  className="p-1 text-slate-400 hover:text-white transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#13161D] hover:bg-[#1A1E28] border border-white/[0.08] rounded-lg text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 text-rose-400" />
                Sign in for Cloud Sync
              </button>
            )}
          </div>
        </section>

        {/* Recent Projects List */}
        <section id="recent-projects" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <h2 className="text-lg font-semibold text-white">Recent Projects</h2>
              <span className="text-xs text-slate-400 tabular-nums">
                {filteredProjects.length} {filteredProjects.length === 1 ? 'project' : 'projects'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter projects..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-[#13161D] border border-white/[0.08] rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500 w-52"
                />
              </div>

              <div className="flex items-center p-1 bg-[#13161D] border border-white/[0.08] rounded-lg">
                {(['all', 'cloud', 'local'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      filter === tab
                        ? 'bg-[#222736] text-white'
                        : 'text-slate-400 hover:text-slate-200'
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
                  className="h-44 bg-[#13161D] border border-white/[0.06] rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="bg-[#13161D] border border-white/[0.08] rounded-xl p-10 text-center space-y-3">
              <FolderOpen className="w-8 h-8 text-slate-500 mx-auto" />
              <div className="text-base font-medium text-white">
                {projects.length === 0 ? 'No AMV projects yet' : 'No projects match your filter'}
              </div>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                Start from a prebuilt AMV beat-sync or sakuga template below, or import an existing `.koma.json` project file.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onOpenWizard()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Launch New Project Wizard
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProjects.map((project) => {
                const offlineMediaCount = project.mediaManifest.filter((m) => m.needsRelink).length;
                return (
                  <div
                    key={project.id}
                    className="bg-[#13161D] border border-white/[0.08] hover:border-white/20 rounded-xl overflow-hidden flex flex-col transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProject(project)}
                      className="text-left group relative aspect-[16/7] bg-[#090B10] overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    >
                      <img
                        src={getTemplateThumb(project.templateId)}
                        alt={project.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-70 group-hover:opacity-90 transition-opacity"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#13161D] via-black/40 to-transparent" />
                      <div className="absolute bottom-2.5 left-4 right-4 flex items-end justify-between gap-2">
                        <h3 className="text-base font-semibold text-white truncate">
                          {project.name}
                        </h3>
                        <span className="text-[11px] font-mono tabular-nums text-slate-300 shrink-0">
                          {formatRelativeDate(project.updatedAtMs)}
                        </span>
                      </div>
                    </button>

                    <div className="px-4 py-3 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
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
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                          {project.cloudSynced ? (
                            <span className="inline-flex items-center gap-1 text-slate-300">
                              <Cloud className="w-3 h-3 text-rose-400" />
                              Cloud Synced
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-400">
                              <HardDrive className="w-3 h-3 text-slate-500" />
                              Local Browser Storage
                            </span>
                          )}
                          {offlineMediaCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-amber-400">
                                <AlertCircle className="w-3 h-3" />
                                {offlineMediaCount} needs relink
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenProject(project)}
                          className="px-3 py-1.5 text-xs font-medium bg-white/[0.07] hover:bg-white/[0.12] text-white rounded-md transition-colors whitespace-nowrap"
                        >
                          Open Editor
                        </button>

                        <div className="flex items-center gap-1">
                          {user && !project.cloudSynced && (
                            <button
                              type="button"
                              onClick={() => onSyncProjectToCloud(project)}
                              title="Enable Cloud Sync"
                              className="p-1.5 text-slate-400 hover:text-rose-400 rounded-md hover:bg-white/5 transition-colors"
                            >
                              <Cloud className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDuplicateProject(project)}
                            title="Duplicate Project"
                            className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-white/5 transition-colors"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onExportProject(project)}
                            title="Export .koma.json"
                            className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-white/5 transition-colors"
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
                              className="p-1.5 text-slate-400 hover:text-red-400 rounded-md hover:bg-white/5 transition-colors"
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
          <div className="flex items-baseline justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white">Project Templates Library</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Prebuilt multi-track AMV layouts with frame rates, aspect ratios, and cue markers configured.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {TEMPLATE_PRESETS.map((tpl: TemplatePreset) => (
              <div
                key={tpl.id}
                className="bg-[#13161D] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col"
              >
                <div className="relative aspect-video bg-[#090B10] overflow-hidden">
                  <img
                    src={tpl.thumbnailUrl}
                    alt={tpl.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-85"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                  <div className="absolute bottom-2.5 left-3.5 right-3.5 flex items-center justify-between text-xs text-slate-200">
                    <span className="font-medium">{tpl.category}</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-300">
                      {tpl.aspectLabel}
                    </span>
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <h3 className="text-base font-semibold text-white">{tpl.name}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{tpl.description}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                    <span className="text-xs text-slate-500 tabular-nums">
                      {tpl.tracks.length} tracks · {tpl.markers.length} cue markers
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenWizard(tpl.id)}
                      className="px-3 py-1.5 text-xs font-medium bg-white/[0.07] hover:bg-rose-600 text-white rounded-md transition-colors whitespace-nowrap"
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

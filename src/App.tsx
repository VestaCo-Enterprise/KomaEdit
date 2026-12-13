import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { NewProjectWizardModal } from './components/NewProjectWizardModal';
import { PremiumModal } from './components/PremiumModal';
import { ProjectHub } from './components/ProjectHub';
import { SettingsPage, type SettingsSectionId } from './components/SettingsPage';
import { StorageMonitorModal } from './components/StorageMonitorModal';
import { StudioWorkspace } from './components/StudioWorkspace';
import { useLowRamMode } from './lib/performance';
import {
  deleteCloudProject,
  pullCloudProjects,
  pullCloudVersions,
  pushProjectToCloud,
  pushVersionToCloud,
  syncUserProfile,
} from './lib/cloudSync';
import { auth, signInWithGoogle, signOutUser, testConnection } from './lib/firebase';
import {
  computeStorageBreakdown,
  deleteLocalProject,
  exportProjectFile,
  listLocalProjects,
  listLocalVersions,
  parseImportedProjectFile,
  saveLocalProject,
  saveLocalVersion,
} from './lib/storage';
import { generateId } from './lib/templates';
import { ThemeProvider, useProPlan } from './lib/theme';
import type { AmvProject, ProjectVersion, StorageBreakdown } from './types/amv';

function StudioApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [screen, setScreen] = useState<'landing' | 'hub'>('landing');
  const [projects, setProjects] = useState<AmvProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [storageStats, setStorageStats] = useState<StorageBreakdown | null>(null);

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeVersions, setActiveVersions] = useState<ProjectVersion[]>([]);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'dirty'>('saved');

  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardTemplateId, setWizardTemplateId] = useState<string | undefined>(undefined);
  const [storageModalOpen, setStorageModalOpen] = useState(false);
  const [proModalOpen, setProModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>('palette');
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const { isPro, activatePro, deactivatePro } = useProPlan(user?.uid || null);
  const { lowRam, toggleLowRam } = useLowRamMode();

  const autosaveTimerRef = useRef<number | null>(null);
  const editCounterRef = useRef<number>(0);

  const refreshStorageStats = useCallback(async () => {
    const stats = await computeStorageBreakdown();
    setStorageStats(stats);
  }, []);

  const loadLocalAndMergeCloud = useCallback(
    async (currentUser: User | null) => {
      setLoadingProjects(true);
      try {
        const local = await listLocalProjects();
        let merged = [...local];

        if (currentUser) {
          setSyncingCloud(true);
          try {
            const cloud = await pullCloudProjects(currentUser.uid);
            const map = new Map<string, AmvProject>();
            for (const p of local) {
              map.set(p.id, p);
            }
            for (const cp of cloud) {
              const existing = map.get(cp.id);
              if (!existing || cp.updatedAtMs > existing.updatedAtMs) {
                const combined: AmvProject = existing
                  ? {
                      ...cp,
                      mediaManifest: cp.mediaManifest.map((cm) => {
                        const prev = existing.mediaManifest.find((em) => em.id === cm.id);
                        return prev?.thumbnailDataUrl
                          ? { ...cm, thumbnailDataUrl: prev.thumbnailDataUrl }
                          : cm;
                      }),
                    }
                  : cp;
                map.set(cp.id, combined);
                await saveLocalProject(combined);
              }
            }
            merged = Array.from(map.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
          } finally {
            setSyncingCloud(false);
          }
        }

        setProjects(merged);
        await refreshStorageStats();
      } finally {
        setLoadingProjects(false);
      }
    },
    [refreshStorageStats],
  );

  // Startup connection test & Auth listener
  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        await syncUserProfile(nextUser);
      }
      await loadLocalAndMergeCloud(nextUser);
    });
    return unsubscribe;
  }, [loadLocalAndMergeCloud]);

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;

  const createCheckpoint = useCallback(
    async (
      label: string,
      trigger: ProjectVersion['trigger'],
      targetProject?: AmvProject,
    ) => {
      const proj = targetProject || activeProject;
      if (!proj) return;

      const version: ProjectVersion = {
        id: generateId('ver'),
        projectId: proj.id,
        label,
        trigger,
        clipCount: proj.clips.length,
        mediaCount: proj.mediaManifest.length,
        durationSec: proj.settings.durationSec,
        snapshot: {
          settings: { ...proj.settings },
          tracks: proj.tracks.map((t) => ({ ...t })),
          clips: proj.clips.map((c) => ({ ...c })),
          markers: proj.markers.map((m) => ({ ...m })),
          mediaManifest: proj.mediaManifest.map((m) => ({ ...m })),
        },
        createdAtMs: Date.now(),
        syncedToCloud: false,
      };

      await saveLocalVersion(version);
      if (proj.cloudSynced && user) {
        await pushProjectToCloud(proj, user.uid);
        await pushVersionToCloud(version, proj.id, user.uid);
        version.syncedToCloud = true;
        await saveLocalVersion(version);
      }

      if (proj.id === activeProjectId) {
        setActiveVersions((prev) => [version, ...prev]);
      }
    },
    [activeProject, activeProjectId, user],
  );

  const handleOpenProject = async (project: AmvProject) => {
    setActiveProjectId(project.id);
    setSaveStatus('saved');
    editCounterRef.current = 0;

    const localVers = await listLocalVersions(project.id);
    let combined = localVers;

    if (project.cloudSynced && user) {
      try {
        const cloudVers = await pullCloudVersions(project.id);
        const map = new Map<string, ProjectVersion>();
        for (const v of localVers) map.set(v.id, v);
        for (const cv of cloudVers) {
          if (!map.has(cv.id)) {
            map.set(cv.id, cv);
            await saveLocalVersion(cv);
          }
        }
        combined = Array.from(map.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
      } catch {
        // Keep local versions if offline
      }
    }
    setActiveVersions(combined);
  };

  const handleCreateProject = async (project: AmvProject) => {
    await saveLocalProject(project);
    if (project.cloudSynced && user) {
      await pushProjectToCloud(project, user.uid);
    }
    setProjects((prev) => [project, ...prev]);
    setWizardOpen(false);
    setScreen('hub');
    await handleOpenProject(project);
    await createCheckpoint('Initial Template Setup', 'template', project);
  };

  const handleUpdateProject = useCallback(
    (updated: AmvProject) => {
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setSaveStatus('dirty');
      editCounterRef.current += 1;

      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }

      const delayMs = Math.max(1000, (updated.settings.autosaveIntervalSec || 3) * 1000);
      autosaveTimerRef.current = window.setTimeout(async () => {
        setSaveStatus('saving');
        const savedProj: AmvProject = {
          ...updated,
          lastSavedAtMs: Date.now(),
        };
        await saveLocalProject(savedProj);
        if (savedProj.cloudSynced && user) {
          await pushProjectToCloud(savedProj, user.uid);
        }

        if (editCounterRef.current >= 5) {
          editCounterRef.current = 0;
          await createCheckpoint('Autosave Milestone', 'autosave', savedProj);
        }

        setProjects((prev) => prev.map((p) => (p.id === savedProj.id ? savedProj : p)));
        setSaveStatus('saved');
      }, delayMs);
    },
    [createCheckpoint, user],
  );

  const handleRestoreVersion = async (version: ProjectVersion) => {
    if (!activeProject) return;
    await createCheckpoint(`Pre-Rollback Safety Snapshot`, 'rollback', activeProject);

    const restored: AmvProject = {
      ...activeProject,
      settings: { ...version.snapshot.settings },
      tracks: version.snapshot.tracks.map((t) => ({ ...t })),
      clips: version.snapshot.clips.map((c) => ({ ...c })),
      markers: version.snapshot.markers.map((m) => ({ ...m })),
      mediaManifest: version.snapshot.mediaManifest.map((m) => ({ ...m })),
      updatedAtMs: Date.now(),
      lastSavedAtMs: Date.now(),
    };

    await saveLocalProject(restored);
    if (restored.cloudSynced && user) {
      await pushProjectToCloud(restored, user.uid);
    }
    setProjects((prev) => prev.map((p) => (p.id === restored.id ? restored : p)));
    setSaveStatus('saved');
    setBannerMessage(`Rolled back to "${version.label}".`);
  };

  const handleDuplicateProject = async (project: AmvProject) => {
    const now = Date.now();
    const cloned: AmvProject = {
      ...project,
      id: generateId('proj'),
      name: `${project.name} (Copy)`,
      ownerId: user && project.cloudSynced ? user.uid : null,
      createdAtMs: now,
      updatedAtMs: now,
      lastSavedAtMs: now,
    };
    await saveLocalProject(cloned);
    if (cloned.cloudSynced && user) {
      await pushProjectToCloud(cloned, user.uid);
    }
    setProjects((prev) => [cloned, ...prev]);
    await createCheckpoint('Duplicated Project', 'manual', cloned);
    await refreshStorageStats();
    setBannerMessage(`Duplicated "${project.name}".`);
  };

  const handleDeleteProject = async (project: AmvProject) => {
    await deleteLocalProject(project.id);
    if (project.cloudSynced && user) {
      await deleteCloudProject(project.id);
    }
    setProjects((prev) => prev.filter((p) => p.id !== project.id));
    if (activeProjectId === project.id) {
      setActiveProjectId(null);
    }
    await refreshStorageStats();
  };

  const handleExportProject = async (project: AmvProject) => {
    await exportProjectFile(project);
    setBannerMessage(`Exported "${project.name}" as editable .koma.json file.`);
  };

  const handleImportProjectFile = async (file: File) => {
    try {
      const { project, versions } = await parseImportedProjectFile(file, user?.uid || null);
      await saveLocalProject(project);
      for (const v of versions) {
        await saveLocalVersion(v);
      }
      setProjects((prev) => [project, ...prev]);
      await refreshStorageStats();
      setScreen('hub');
      await handleOpenProject(project);
      setBannerMessage(`Imported "${project.name}".`);
    } catch (err) {
      setBannerMessage(err instanceof Error ? err.message : 'Failed to import project file.');
    }
  };

  const handleSyncProjectToCloud = async (project: AmvProject) => {
    if (!user) return;
    const updated: AmvProject = {
      ...project,
      ownerId: user.uid,
      cloudSynced: true,
      updatedAtMs: Date.now(),
    };
    await saveLocalProject(updated);
    await pushProjectToCloud(updated, user.uid);
    const localVers = await listLocalVersions(updated.id);
    for (const v of localVers.slice(0, 10)) {
      if (!v.syncedToCloud) {
        await pushVersionToCloud(v, updated.id, user.uid);
        await saveLocalVersion({ ...v, syncedToCloud: true });
      }
    }
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setBannerMessage(`Synced "${updated.name}" to your cloud account.`);
  };

  const handleSignIn = async (enterHubOnSuccess = false) => {
    try {
      const signedUser = await signInWithGoogle();
      if (signedUser && enterHubOnSuccess) {
        setScreen('hub');
      }
    } catch (err) {
      setBannerMessage(err instanceof Error ? err.message : 'Google sign-in cancelled.');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setBannerMessage('Signed out. Projects remain available in local offline storage.');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-[#0B0C0E] flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
        Initializing Studio Workspace...
      </div>
    );
  }

  return (
    <>
      {bannerMessage && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm bg-white dark:bg-[#16171C] border border-zinc-200 dark:border-white/[0.12] text-xs text-zinc-900 dark:text-zinc-100 px-4 py-3 rounded-lg shadow-lg flex items-center justify-between gap-4">
          <span>{bannerMessage}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {settingsOpen ? (
        <SettingsPage
          key={settingsSection}
          user={user}
          isPro={isPro}
          lowRam={lowRam}
          storageStats={storageStats}
          backLabel={
            activeProject
              ? `Back to ${activeProject.name}`
              : screen === 'hub'
                ? 'Back to Hub'
                : 'Back to Home'
          }
          initialSection={settingsSection}
          onToggleLowRam={toggleLowRam}
          onActivatePro={activatePro}
          onDeactivatePro={deactivatePro}
          onOpenProModal={() => setProModalOpen(true)}
          onOpenStorageMonitor={() => setStorageModalOpen(true)}
          onSignIn={() => handleSignIn(false)}
          onSignOut={handleSignOut}
          onBack={() => setSettingsOpen(false)}
          onNotify={setBannerMessage}
        />
      ) : activeProject ? (
        <StudioWorkspace
          project={activeProject}
          versions={activeVersions}
          user={user}
          isPro={isPro}
          lowRam={lowRam}
          onToggleLowRam={toggleLowRam}
          saveStatus={saveStatus}
          onUpdateProject={handleUpdateProject}
          onCreateCheckpoint={createCheckpoint}
          onRestoreVersion={handleRestoreVersion}
          onExportProject={handleExportProject}
          onOpenStorageMonitor={() => setStorageModalOpen(true)}
          onOpenProModal={() => setProModalOpen(true)}
          onOpenSettings={(sec = 'palette') => {
            setSettingsSection(sec);
            setSettingsOpen(true);
          }}
          onBackToHub={() => {
            setActiveProjectId(null);
            setScreen('hub');
            loadLocalAndMergeCloud(user);
          }}
        />
      ) : screen === 'landing' ? (
        <LandingPage
          user={user}
          isPro={isPro}
          projectCount={projects.length}
          onSignUpOrIn={() => handleSignIn(true)}
          onEnterStudio={() => setScreen('hub')}
          onOpenProModal={() => setProModalOpen(true)}
          onOpenSettings={(sec = 'palette') => {
            setSettingsSection(sec);
            setSettingsOpen(true);
          }}
        />
      ) : (
        <ProjectHub
          projects={projects}
          loading={loadingProjects}
          user={user}
          isPro={isPro}
          syncingCloud={syncingCloud}
          storageStats={storageStats}
          onOpenProject={handleOpenProject}
          onOpenWizard={(templateId) => {
            setWizardTemplateId(templateId);
            setWizardOpen(true);
          }}
          onDuplicateProject={handleDuplicateProject}
          onDeleteProject={handleDeleteProject}
          onExportProject={handleExportProject}
          onImportProjectFile={handleImportProjectFile}
          onSyncProjectToCloud={handleSyncProjectToCloud}
          onSignIn={() => handleSignIn(false)}
          onSignOut={handleSignOut}
          onSyncAllFromCloud={() => loadLocalAndMergeCloud(user)}
          onOpenStorageMonitor={() => setStorageModalOpen(true)}
          onOpenProModal={() => setProModalOpen(true)}
          onOpenSettings={(sec = 'palette') => {
            setSettingsSection(sec);
            setSettingsOpen(true);
          }}
          onGoHome={() => setScreen('landing')}
        />
      )}

      <NewProjectWizardModal
        key={wizardTemplateId || 'default'}
        isOpen={wizardOpen}
        initialTemplateId={wizardTemplateId}
        isSignedIn={Boolean(user)}
        userId={user?.uid || null}
        onClose={() => setWizardOpen(false)}
        onCreate={handleCreateProject}
      />

      <StorageMonitorModal
        isOpen={storageModalOpen}
        onClose={() => setStorageModalOpen(false)}
        onStorageChanged={async () => {
          await refreshStorageStats();
          const refreshed = await listLocalProjects();
          setProjects(refreshed);
        }}
      />

      <PremiumModal
        isOpen={proModalOpen}
        isPro={isPro}
        isSignedIn={Boolean(user)}
        onClose={() => setProModalOpen(false)}
        onActivatePro={() => {
          activatePro();
          setBannerMessage('KomaEdit Pro activated. AI Director features are now unlocked.');
        }}
        onDeactivatePro={() => {
          deactivatePro();
          setBannerMessage('Switched back to KomaEdit Free.');
        }}
        onSignIn={() => handleSignIn(false)}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <StudioApp />
      </ThemeProvider>
    </ErrorBoundary>
  );
}

import type {
  AmvProject,
  ExportedProjectFile,
  ProjectVersion,
  StorageBreakdown,
} from '../types/amv';
import { generateId } from './templates';

const DB_NAME = 'KomaEditDB';
const DB_VERSION = 1;

const STORE_PROJECTS = 'projects';
const STORE_VERSIONS = 'versions';
const STORE_BLOBS = 'mediaBlobs';

interface StoredBlobRecord {
  key: string;
  mediaId: string;
  role: 'orig' | 'proxy' | 'seq';
  index?: number;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  updatedAtMs: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_VERSIONS)) {
        const versionStore = db.createObjectStore(STORE_VERSIONS, { keyPath: 'id' });
        versionStore.createIndex('projectId', 'projectId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        const blobStore = db.createObjectStore(STORE_BLOBS, { keyPath: 'key' });
        blobStore.createIndex('mediaId', 'mediaId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = executor(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
        tx.oncomplete = () => db.close();
      }),
  );
}

export async function listLocalProjects(): Promise<AmvProject[]> {
  const items = await runTx<AmvProject[]>(STORE_PROJECTS, 'readonly', (s) => s.getAll());
  return items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function getLocalProject(id: string): Promise<AmvProject | undefined> {
  return runTx<AmvProject | undefined>(STORE_PROJECTS, 'readonly', (s) => s.get(id));
}

export async function saveLocalProject(project: AmvProject): Promise<void> {
  await runTx(STORE_PROJECTS, 'readwrite', (s) => s.put(project));
}

export async function deleteLocalProject(id: string): Promise<void> {
  await runTx(STORE_PROJECTS, 'readwrite', (s) => s.delete(id));
  const versions = await listLocalVersions(id);
  for (const v of versions) {
    await deleteLocalVersion(v.id);
  }
}

export async function listLocalVersions(projectId: string): Promise<ProjectVersion[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VERSIONS, 'readonly');
    const index = tx.objectStore(STORE_VERSIONS).index('projectId');
    const req = index.getAll(IDBKeyRange.only(projectId));
    req.onsuccess = () => {
      const results = (req.result as ProjectVersion[]).sort(
        (a, b) => b.createdAtMs - a.createdAtMs,
      );
      resolve(results);
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function saveLocalVersion(version: ProjectVersion): Promise<void> {
  await runTx(STORE_VERSIONS, 'readwrite', (s) => s.put(version));
}

export async function deleteLocalVersion(versionId: string): Promise<void> {
  await runTx(STORE_VERSIONS, 'readwrite', (s) => s.delete(versionId));
}

export async function saveMediaBlob(
  mediaId: string,
  role: 'orig' | 'proxy',
  blob: Blob,
  mimeType: string,
): Promise<void> {
  const record: StoredBlobRecord = {
    key: `${role}:${mediaId}`,
    mediaId,
    role,
    mimeType,
    sizeBytes: blob.size,
    blob,
    updatedAtMs: Date.now(),
  };
  await runTx(STORE_BLOBS, 'readwrite', (s) => s.put(record));
}

export async function saveFilmstripData(mediaId: string, frames: string[]): Promise<void> {
  const blob = new Blob([JSON.stringify(frames)], { type: 'application/json' });
  const record: StoredBlobRecord = {
    key: `strip:${mediaId}`,
    mediaId,
    role: 'proxy',
    mimeType: 'application/json',
    sizeBytes: blob.size,
    blob,
    updatedAtMs: Date.now(),
  };
  await runTx(STORE_BLOBS, 'readwrite', (s) => s.put(record));
}

export async function getFilmstripData(mediaId: string): Promise<string[] | null> {
  const rec = await runTx<StoredBlobRecord | undefined>(STORE_BLOBS, 'readonly', (s) =>
    s.get(`strip:${mediaId}`),
  );
  if (!rec) return null;
  try {
    const text = await rec.blob.text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as string[]) : null;
  } catch {
    return null;
  }
}

export async function saveSequenceBlobs(mediaId: string, files: File[]): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    const store = tx.objectStore(STORE_BLOBS);
    files.forEach((file, index) => {
      const record: StoredBlobRecord = {
        key: `seq:${mediaId}:${index}`,
        mediaId,
        role: 'seq',
        index,
        mimeType: file.type || 'image/png',
        sizeBytes: file.size,
        blob: file,
        updatedAtMs: Date.now(),
      };
      store.put(record);
    });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to store sequence blobs'));
    };
  });
}

export async function getMediaBlob(
  mediaId: string,
  role: 'orig' | 'proxy',
): Promise<Blob | null> {
  const rec = await runTx<StoredBlobRecord | undefined>(STORE_BLOBS, 'readonly', (s) =>
    s.get(`${role}:${mediaId}`),
  );
  return rec ? rec.blob : null;
}

export async function getSequenceBlobs(mediaId: string): Promise<Blob[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const index = tx.objectStore(STORE_BLOBS).index('mediaId');
    const req = index.getAll(IDBKeyRange.only(mediaId));
    req.onsuccess = () => {
      const recs = (req.result as StoredBlobRecord[])
        .filter((r) => r.role === 'seq')
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      resolve(recs.map((r) => r.blob));
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function getSequenceFrameBlob(mediaId: string, index: number): Promise<Blob | null> {
  const rec = await runTx<StoredBlobRecord | undefined>(STORE_BLOBS, 'readonly', (s) =>
    s.get(`seq:${mediaId}:${index}`),
  );
  return rec ? rec.blob : null;
}

export async function hasLocalMediaData(mediaId: string): Promise<boolean> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const index = tx.objectStore(STORE_BLOBS).index('mediaId');
    const req = index.getAllKeys(IDBKeyRange.only(mediaId));
    req.onsuccess = () => resolve((req.result || []).length > 0);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function deleteMediaBlobs(mediaId: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    const store = tx.objectStore(STORE_BLOBS);
    const index = store.index('mediaId');
    const req = index.getAllKeys(IDBKeyRange.only(mediaId));
    req.onsuccess = () => {
      for (const key of req.result) {
        store.delete(key);
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function computeStorageBreakdown(): Promise<StorageBreakdown> {
  const db = await openDatabase();

  const stats = await new Promise<{
    projectsBytes: number;
    versionsBytes: number;
    originalMediaBytes: number;
    proxyMediaBytes: number;
    projectCount: number;
    versionCount: number;
    mediaCount: number;
    proxyCount: number;
  }>((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_VERSIONS, STORE_BLOBS], 'readonly');

    let projectsBytes = 0;
    let projectCount = 0;
    let versionsBytes = 0;
    let versionCount = 0;
    let originalMediaBytes = 0;
    let proxyMediaBytes = 0;
    let proxyCount = 0;
    const mediaIds = new Set<string>();

    const projCursorReq = tx.objectStore(STORE_PROJECTS).openCursor();
    projCursorReq.onsuccess = () => {
      const cursor = projCursorReq.result;
      if (cursor) {
        projectCount += 1;
        projectsBytes += JSON.stringify(cursor.value).length;
        cursor.continue();
      }
    };

    const verCursorReq = tx.objectStore(STORE_VERSIONS).openCursor();
    verCursorReq.onsuccess = () => {
      const cursor = verCursorReq.result;
      if (cursor) {
        versionCount += 1;
        versionsBytes += JSON.stringify(cursor.value).length;
        cursor.continue();
      }
    };

    const blobCursorReq = tx.objectStore(STORE_BLOBS).openCursor();
    blobCursorReq.onsuccess = () => {
      const cursor = blobCursorReq.result;
      if (cursor) {
        const rec = cursor.value as StoredBlobRecord;
        if (rec.role === 'proxy') {
          proxyMediaBytes += rec.sizeBytes || 0;
          proxyCount += 1;
        } else {
          originalMediaBytes += rec.sizeBytes || 0;
          mediaIds.add(rec.mediaId);
        }
        cursor.continue();
      }
    };

    tx.oncomplete = () => {
      db.close();
      resolve({
        projectsBytes,
        versionsBytes,
        originalMediaBytes,
        proxyMediaBytes,
        projectCount,
        versionCount,
        mediaCount: mediaIds.size,
        proxyCount,
      });
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to compute storage breakdown'));
    };
  });

  let quotaBytes = 1024 * 1024 * 1024; // 1 GB fallback estimate
  let usageBytes =
    stats.projectsBytes + stats.versionsBytes + stats.originalMediaBytes + stats.proxyMediaBytes;

  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (est.quota && est.quota > 0) quotaBytes = est.quota;
      if (est.usage && est.usage > 0) usageBytes = Math.max(usageBytes, est.usage);
    } catch {
      // Fallback to computed byte sum
    }
  }

  return {
    quotaBytes,
    usageBytes,
    ...stats,
  };
}

export async function purgeAllProxyBlobs(): Promise<number> {
  const db = await openDatabase();
  const clearedMediaIds: string[] = [];

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    const store = tx.objectStore(STORE_BLOBS);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        const rec = cursor.value as StoredBlobRecord;
        if (rec.role === 'proxy') {
          clearedMediaIds.push(rec.mediaId);
          cursor.delete();
        }
        cursor.continue();
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });

  if (clearedMediaIds.length > 0) {
    const idSet = new Set(clearedMediaIds);
    const projects = await listLocalProjects();
    for (const p of projects) {
      let changed = false;
      const updatedManifest = p.mediaManifest.map((m) => {
        if (idSet.has(m.id)) {
          changed = true;
          return { ...m, proxyStatus: 'none' as const, proxySizeBytes: undefined };
        }
        return m;
      });
      if (changed) {
        await saveLocalProject({ ...p, mediaManifest: updatedManifest });
      }
    }
  }

  return clearedMediaIds.length;
}

export async function pruneOldVersions(keepPerProject = 8): Promise<number> {
  const projects = await listLocalProjects();
  let deletedCount = 0;
  for (const p of projects) {
    const versions = await listLocalVersions(p.id);
    if (versions.length > keepPerProject) {
      const toDelete = versions.slice(keepPerProject);
      for (const v of toDelete) {
        await deleteLocalVersion(v.id);
        deletedCount += 1;
      }
    }
  }
  return deletedCount;
}

export async function purgeOrphanMediaBlobs(): Promise<number> {
  const projects = await listLocalProjects();
  const activeMediaIds = new Set<string>();
  for (const p of projects) {
    for (const m of p.mediaManifest) {
      activeMediaIds.add(m.id);
    }
  }

  const db = await openDatabase();
  let deleted = 0;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    const store = tx.objectStore(STORE_BLOBS);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        const rec = cursor.value as StoredBlobRecord;
        if (!activeMediaIds.has(rec.mediaId)) {
          cursor.delete();
          deleted += 1;
        }
        cursor.continue();
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });

  return deleted;
}

export async function exportProjectFile(project: AmvProject): Promise<void> {
  const versions = await listLocalVersions(project.id);
  const payload: ExportedProjectFile = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    app: 'KomaEdit',
    project: {
      id: project.id,
      name: project.name,
      templateId: project.templateId,
      settings: project.settings,
      tracks: project.tracks,
      clips: project.clips,
      markers: project.markers,
      mediaManifest: project.mediaManifest,
      createdAtMs: project.createdAtMs,
      updatedAtMs: project.updatedAtMs,
      lastSavedAtMs: project.lastSavedAtMs,
    },
    versions: versions.slice(0, 20).map(({ syncedToCloud: _s, ...rest }) => rest),
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const slug = project.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'project';
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${slug}.koma.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export async function parseImportedProjectFile(
  file: File,
  ownerId: string | null,
): Promise<{ project: AmvProject; versions: ProjectVersion[] }> {
  const raw = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Invalid project file: could not parse JSON.');
  }

  const candidate = parsed as Partial<ExportedProjectFile>;
  if (!candidate || candidate.app !== 'KomaEdit' || !candidate.project) {
    throw new Error('Unrecognized file format. Expected a .koma.json project export.');
  }

  const now = Date.now();
  const newProjectId = generateId('proj');
  const mediaManifest = await Promise.all(
    (candidate.project.mediaManifest || []).map(async (item) => {
      const localExists = await hasLocalMediaData(item.id);
      return {
        ...item,
        proxyStatus: localExists ? item.proxyStatus : ('none' as const),
        needsRelink: !localExists && item.sourceType !== 'template',
      };
    }),
  );

  const project: AmvProject = {
    id: newProjectId,
    ownerId,
    name: `${candidate.project.name || 'Imported Project'}`,
    templateId: candidate.project.templateId || 'blank-studio',
    settings: candidate.project.settings,
    tracks: candidate.project.tracks || [],
    clips: candidate.project.clips || [],
    markers: candidate.project.markers || [],
    mediaManifest,
    cloudSynced: false,
    createdAtMs: now,
    updatedAtMs: now,
    lastSavedAtMs: now,
  };

  const versions: ProjectVersion[] = (candidate.versions || []).map((v) => ({
    ...v,
    id: generateId('ver'),
    projectId: newProjectId,
    syncedToCloud: false,
  }));

  return { project, versions };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

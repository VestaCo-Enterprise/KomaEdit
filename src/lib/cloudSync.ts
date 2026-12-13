import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { AmvProject, MediaManifestItem, ProjectVersion } from '../types/amv';
import { db, handleFirestoreError, OperationType } from './firebase';
import { hasLocalMediaData } from './storage';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || 'id_default';
}

function sanitizeManifestForCloud(items: MediaManifestItem[]): Record<string, unknown>[] {
  return items.slice(0, 150).map((m) => ({
    id: sanitizeId(m.id),
    name: String(m.name || 'media').slice(0, 140),
    kind: m.kind,
    format: String(m.format || 'unknown').slice(0, 24),
    mimeType: String(m.mimeType || 'application/octet-stream').slice(0, 80),
    durationSec: Number(m.durationSec) || 0,
    width: m.width ? Number(m.width) : 0,
    height: m.height ? Number(m.height) : 0,
    sizeBytes: Number(m.sizeBytes) || 0,
    sourceType: m.sourceType,
    sourceUrl: m.sourceUrl ? String(m.sourceUrl).slice(0, 500) : '',
    sequenceFps: m.sequenceFps ? Number(m.sequenceFps) : 0,
    sequenceCount: m.sequenceCount ? Number(m.sequenceCount) : 0,
    waveformPeaks: Array.isArray(m.waveformPeaks)
      ? m.waveformPeaks.slice(0, 100).map((n) => Math.round(n * 1000) / 1000)
      : [],
    proxyStatus: m.proxyStatus || 'none',
    folder: m.folder ? String(m.folder).slice(0, 60) : '',
    tags: Array.isArray(m.tags) ? m.tags.slice(0, 12).map((t) => String(t).slice(0, 32)) : [],
    favorite: Boolean(m.favorite),
    trashed: Boolean(m.trashed),
    fingerprint: m.fingerprint ? String(m.fingerprint).slice(0, 80) : '',
    codecInfo: m.codecInfo ? String(m.codecInfo).slice(0, 60) : '',
    detectedBpm: m.detectedBpm ? Number(m.detectedBpm) : 0,
  }));
}

function buildCloudProjectPayload(project: AmvProject, uid: string) {
  const safeId = sanitizeId(project.id);
  const safeOwnerId = sanitizeId(uid);
  const tracks = project.tracks.slice(0, 24).map((t) => ({
    id: sanitizeId(t.id),
    name: String(t.name).slice(0, 80),
    type: t.type,
    muted: Boolean(t.muted),
    solo: Boolean(t.solo),
    visible: t.visible !== false,
    locked: Boolean(t.locked),
    heightPx: Number(t.heightPx) || 50,
    color: String(t.color || '#E11D48').slice(0, 24),
    isDuckingSource: Boolean(t.isDuckingSource),
  }));
  const clips = project.clips.slice(0, 300).map((c) => {
    const cleanClip: Record<string, unknown> = {
      id: sanitizeId(c.id),
      trackId: sanitizeId(c.trackId),
      mediaId: sanitizeId(c.mediaId),
      name: String(c.name).slice(0, 120),
      startTime: Number(c.startTime) || 0,
      duration: Number(c.duration) || 0,
      inPoint: Number(c.inPoint) || 0,
      color: String(c.color || '#E11D48').slice(0, 24),
      groupId: c.groupId ? sanitizeId(c.groupId) : '',
      isNestedSequence: Boolean(c.isNestedSequence),
    };
    if (c.transform) cleanClip.transform = c.transform;
    if (c.keyframes) cleanClip.keyframes = c.keyframes;
    if (c.audio) cleanClip.audio = c.audio;
    if (c.effects) cleanClip.effects = c.effects;
    if (c.colorGrade) cleanClip.colorGrade = c.colorGrade;
    if (c.textOverlay) cleanClip.textOverlay = c.textOverlay;
    return cleanClip;
  });
  const markers = project.markers.slice(0, 300).map((m) => ({
    id: sanitizeId(m.id),
    time: Number(m.time) || 0,
    endTime: m.endTime !== undefined ? Number(m.endTime) : 0,
    label: String(m.label || 'Marker').slice(0, 80),
    kind: m.kind || 'beat',
    commentText: m.commentText ? String(m.commentText).slice(0, 280) : '',
    resolved: Boolean(m.resolved),
    bpm: m.bpm ? Number(m.bpm) : 0,
    beatsPerBar: m.beatsPerBar ? Number(m.beatsPerBar) : 4,
    karaoke: Boolean(m.karaoke),
  }));
  const mediaManifest = sanitizeManifestForCloud(project.mediaManifest);

  return {
    id: safeId,
    ownerId: safeOwnerId,
    name: String(project.name || 'Untitled AMV').slice(0, 140),
    templateId: String(project.templateId || 'blank-studio').slice(0, 64),
    settings: {
      width: Math.min(7680, Math.max(128, Math.round(project.settings.width || 1920))),
      height: Math.min(4320, Math.max(128, Math.round(project.settings.height || 1080))),
      fps: Math.min(240, Math.max(1, Number(project.settings.fps) || 60)),
      durationSec: Math.min(7200, Math.max(1, Number(project.settings.durationSec) || 60)),
      bgColor: String(project.settings.bgColor || '#090B10').slice(0, 32),
      audioSampleRate: Math.min(
        192000,
        Math.max(8000, Math.round(project.settings.audioSampleRate || 48000)),
      ),
      autosaveIntervalSec: Math.min(
        300,
        Math.max(1, Math.round(project.settings.autosaveIntervalSec || 3)),
      ),
    },
    tracks,
    clips,
    markers,
    mediaManifest,
    clipCount: clips.length,
    mediaCount: mediaManifest.length,
  };
}

export async function syncUserProfile(user: User): Promise<void> {
  const uid = sanitizeId(user.uid);
  const ref = doc(db, 'users', uid);
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(ref);
    const displayName = (user.displayName || user.email || 'Editor').slice(0, 120);
    const email = (user.email || 'editor@komaedit.app').slice(0, 200);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushProjectToCloud(project: AmvProject, uid: string): Promise<void> {
  const safeId = sanitizeId(project.id);
  const path = `projects/${safeId}`;
  const ref = doc(db, 'projects', safeId);
  const payload = buildCloudProjectPayload(project, uid);

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: payload.name,
        settings: payload.settings,
        tracks: payload.tracks,
        clips: payload.clips,
        markers: payload.markers,
        mediaManifest: payload.mediaManifest,
        clipCount: payload.clipCount,
        mediaCount: payload.mediaCount,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export async function pullCloudProjects(uid: string): Promise<AmvProject[]> {
  const path = 'projects';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', sanitizeId(uid)),
      limit(50),
    );
    const snapshot = await getDocs(q);
    const results: AmvProject[] = [];

    for (const docSnap of snapshot.docs) {
      const data = docSnap.data();
      const rawManifest = Array.isArray(data.mediaManifest) ? data.mediaManifest : [];
      const mediaManifest: MediaManifestItem[] = await Promise.all(
        rawManifest.map(async (item: Record<string, unknown>) => {
          const mediaId = String(item.id || '');
          const localExists = await hasLocalMediaData(mediaId);
          return {
            id: mediaId,
            name: String(item.name || 'Clip'),
            kind: (item.kind as MediaManifestItem['kind']) || 'video',
            format: String(item.format || 'MP4'),
            mimeType: String(item.mimeType || 'video/mp4'),
            durationSec: Number(item.durationSec) || 5,
            width: Number(item.width) || undefined,
            height: Number(item.height) || undefined,
            sizeBytes: Number(item.sizeBytes) || 0,
            sourceType: (item.sourceType as MediaManifestItem['sourceType']) || 'file',
            sourceUrl: item.sourceUrl ? String(item.sourceUrl) : undefined,
            sequenceFps: Number(item.sequenceFps) || undefined,
            sequenceCount: Number(item.sequenceCount) || undefined,
            waveformPeaks: Array.isArray(item.waveformPeaks)
              ? (item.waveformPeaks as number[])
              : undefined,
            proxyStatus: localExists
              ? ((item.proxyStatus as MediaManifestItem['proxyStatus']) || 'none')
              : 'none',
            needsRelink: !localExists && item.sourceType !== 'template',
            folder: item.folder ? String(item.folder) : undefined,
            tags: Array.isArray(item.tags) ? (item.tags as string[]) : undefined,
            favorite: Boolean(item.favorite),
            trashed: Boolean(item.trashed),
            fingerprint: item.fingerprint ? String(item.fingerprint) : undefined,
            codecInfo: item.codecInfo ? String(item.codecInfo) : undefined,
            detectedBpm: Number(item.detectedBpm) || undefined,
          };
        }),
      );

      results.push({
        id: String(data.id || docSnap.id),
        ownerId: String(data.ownerId || uid),
        name: String(data.name || 'Untitled Project'),
        templateId: String(data.templateId || 'blank-studio'),
        settings: data.settings,
        tracks: Array.isArray(data.tracks) ? data.tracks : [],
        clips: Array.isArray(data.clips) ? data.clips : [],
        markers: Array.isArray(data.markers) ? data.markers : [],
        mediaManifest,
        cloudSynced: true,
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
        lastSavedAtMs: timestampToMs(data.updatedAt),
      });
    }

    return results.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudProject(projectId: string): Promise<void> {
  const safeId = sanitizeId(projectId);
  const versionsPath = `projects/${safeId}/versions`;
  try {
    const vSnap = await getDocs(query(collection(db, versionsPath), limit(50)));
    for (const d of vSnap.docs) {
      await deleteDoc(d.ref);
    }
    await deleteDoc(doc(db, 'projects', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${safeId}`);
  }
}

export async function pushVersionToCloud(
  version: ProjectVersion,
  projectId: string,
  uid: string,
): Promise<void> {
  const safeProjectId = sanitizeId(projectId);
  const safeVersionId = sanitizeId(version.id);
  const path = `projects/${safeProjectId}/versions/${safeVersionId}`;

  try {
    const ref = doc(db, 'projects', safeProjectId, 'versions', safeVersionId);
    await setDoc(ref, {
      id: safeVersionId,
      projectId: safeProjectId,
      ownerId: sanitizeId(uid),
      label: String(version.label || 'Snapshot').slice(0, 140),
      trigger: version.trigger,
      clipCount: version.snapshot.clips.length,
      mediaCount: version.snapshot.mediaManifest.length,
      durationSec: Math.min(7200, Math.max(1, Number(version.durationSec) || 60)),
      snapshot: {
        settings: version.snapshot.settings,
        tracks: version.snapshot.tracks.slice(0, 24),
        clips: version.snapshot.clips.slice(0, 300),
        markers: version.snapshot.markers.slice(0, 300),
        mediaManifest: sanitizeManifestForCloud(version.snapshot.mediaManifest),
      },
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function pullCloudVersions(projectId: string): Promise<ProjectVersion[]> {
  const safeProjectId = sanitizeId(projectId);
  const path = `projects/${safeProjectId}/versions`;
  try {
    const q = query(collection(db, path), limit(30));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          projectId: safeProjectId,
          label: String(data.label || 'Snapshot'),
          trigger: data.trigger || 'manual',
          clipCount: Number(data.clipCount) || 0,
          mediaCount: Number(data.mediaCount) || 0,
          durationSec: Number(data.durationSec) || 60,
          snapshot: data.snapshot,
          createdAtMs: timestampToMs(data.createdAt),
          syncedToCloud: true,
        } as ProjectVersion;
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

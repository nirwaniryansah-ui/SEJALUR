import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_AGENTS,
  type ProjectScene,
  type PublishSchedule,
  type ReviewLog,
  type SocialPlatform,
  type StudioSettings,
  type TeamAgentConfig,
  type VideoProject,
} from '../types/studio';

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}

function clampString(val: string | undefined | null, max: number): string {
  return (val || '').trim().slice(0, max);
}

function sanitizePlatforms(platforms: SocialPlatform[]): SocialPlatform[] {
  const allowed: SocialPlatform[] = ['instagram', 'facebook', 'tiktok'];
  const unique = Array.from(new Set(platforms.filter((p) => allowed.includes(p))));
  return unique.slice(0, 3);
}

export async function loadStudioSettings(ownerId: string): Promise<StudioSettings> {
  const refPath = `studios/${ownerId}/settings/main`;
  try {
    const snap = await getDoc(doc(db, 'studios', ownerId, 'settings', 'main'));
    if (snap.exists()) {
      return snap.data() as StudioSettings;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, refPath);
  }
  return {
    ownerId,
    dailyPostTime: '09:00',
    timezone: 'Asia/Jakarta',
    defaultDurationSec: 75,
    enabledPlatforms: ['instagram', 'facebook', 'tiktok'],
    instagramHandle: '',
    facebookPageName: '',
    tiktokHandle: '',
    webhookUrl: '',
    autoQueueAfterApprove: true,
    brandVoice: 'Hangat, edukatif, dekat dengan keseharian audiens Indonesia.',
  };
}

export async function saveStudioSettings(
  ownerId: string,
  settings: Omit<StudioSettings, 'ownerId' | 'updatedAt'>
): Promise<void> {
  const ref = doc(db, 'studios', ownerId, 'settings', 'main');
  const refPath = `studios/${ownerId}/settings/main`;
  const payload = {
    ownerId,
    dailyPostTime: /^\d{2}:\d{2}$/.test(settings.dailyPostTime)
      ? settings.dailyPostTime
      : '09:00',
    timezone: clampString(settings.timezone || 'Asia/Jakarta', 64),
    defaultDurationSec: Math.max(60, Math.min(90, Math.round(settings.defaultDurationSec || 75))),
    enabledPlatforms: sanitizePlatforms(settings.enabledPlatforms),
    instagramHandle: clampString(settings.instagramHandle, 100),
    facebookPageName: clampString(settings.facebookPageName, 120),
    tiktokHandle: clampString(settings.tiktokHandle, 100),
    webhookUrl: clampString(settings.webhookUrl, 500),
    autoQueueAfterApprove: Boolean(settings.autoQueueAfterApprove),
    brandVoice: clampString(settings.brandVoice, 400),
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const { ownerId: _o, ...updatePayload } = payload;
      await updateDoc(ref, updatePayload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, refPath);
  }
}

export async function listProjects(ownerId: string): Promise<VideoProject[]> {
  try {
    const q = query(
      collection(db, 'projects'),
      where('ownerId', '==', ownerId),
      limit(50)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VideoProject, 'id'>) }));
    return rows.sort((a, b) => {
      const ta = (a.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      const tb = (b.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      return tb - ta;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'projects');
  }
}

export async function createProjectWithScenes(
  ownerId: string,
  projectData: {
    title: string;
    topic: string;
    targetDurationSec: number;
    aspectRatio: '9:16' | '4:5' | '16:9';
    platforms: SocialPlatform[];
    styleNote?: string;
    referenceImageUrl?: string;
    audioUrl?: string;
    caption?: string;
    hashtags?: string;
    hook?: string;
    cta?: string;
    visualDirection?: string;
    voiceProfile?: string;
    musicMood?: string;
    status?: VideoProject['status'];
  },
  scenesInput: Array<{
    order: number;
    title?: string;
    durationSec: number;
    narration: string;
    subtitle: string;
    visualPrompt?: string;
    cameraMotion: ProjectScene['cameraMotion'];
    transition: ProjectScene['transition'];
    imageUrl?: string;
    tone?: string;
  }>
): Promise<{ project: VideoProject; scenes: ProjectScene[] }> {
  const projectId = makeSafeId('proj');
  const clampedScenes = scenesInput.slice(0, 20);
  const projectPayload = {
    ownerId,
    title: clampString(projectData.title || 'Proyek Animasi Baru', 140),
    topic: clampString(projectData.topic || 'Cerita animasi singkat', 500),
    targetDurationSec: Math.max(60, Math.min(90, Math.round(projectData.targetDurationSec))),
    aspectRatio: projectData.aspectRatio,
    status: projectData.status || 'in_review',
    platforms: sanitizePlatforms(projectData.platforms),
    styleNote: clampString(projectData.styleNote, 400),
    referenceImageUrl: clampString(projectData.referenceImageUrl, 500),
    audioUrl: clampString(projectData.audioUrl, 500),
    caption: clampString(projectData.caption, 2200),
    hashtags: clampString(projectData.hashtags, 600),
    hook: clampString(projectData.hook, 300),
    cta: clampString(projectData.cta, 250),
    visualDirection: clampString(projectData.visualDirection, 1200),
    voiceProfile: clampString(projectData.voiceProfile, 100),
    musicMood: clampString(projectData.musicMood, 100),
    evaluationNote: '',
    scenesCount: clampedScenes.length,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId), projectPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}`);
  }

  const savedScenes: ProjectScene[] = [];
  for (let i = 0; i < clampedScenes.length; i++) {
    const s = clampedScenes[i];
    const sceneId = makeSafeId(`sc${i + 1}`);
    const scenePayload = {
      projectId,
      ownerId,
      order: Math.max(1, Math.min(20, i + 1)),
      durationSec: Math.max(2, Math.min(30, Number(s.durationSec) || 8)),
      title: clampString(s.title || `Adegan ${i + 1}`, 120),
      narration: clampString(s.narration, 1000),
      subtitle: clampString(s.subtitle, 300),
      visualPrompt: clampString(s.visualPrompt, 1200),
      cameraMotion: s.cameraMotion,
      transition: s.transition,
      imageUrl: clampString(s.imageUrl, 500),
      tone: clampString(s.tone, 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'projects', projectId, 'scenes', sceneId), scenePayload);
      savedScenes.push({ id: sceneId, ...scenePayload });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}/scenes/${sceneId}`);
    }
  }

  return {
    project: { id: projectId, ...projectPayload },
    scenes: savedScenes,
  };
}

export async function updateProjectFields(
  projectId: string,
  fields: Partial<
    Pick<
      VideoProject,
      | 'title'
      | 'topic'
      | 'targetDurationSec'
      | 'aspectRatio'
      | 'status'
      | 'scheduledAt'
      | 'platforms'
      | 'styleNote'
      | 'referenceImageUrl'
      | 'audioUrl'
      | 'caption'
      | 'hashtags'
      | 'hook'
      | 'cta'
      | 'visualDirection'
      | 'voiceProfile'
      | 'musicMood'
      | 'evaluationNote'
      | 'scenesCount'
    >
  >
): Promise<void> {
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (fields.title !== undefined) sanitized.title = clampString(fields.title, 140) || 'Tanpa Judul';
  if (fields.topic !== undefined) sanitized.topic = clampString(fields.topic, 500) || '-';
  if (fields.targetDurationSec !== undefined)
    sanitized.targetDurationSec = Math.max(60, Math.min(90, Math.round(fields.targetDurationSec)));
  if (fields.aspectRatio !== undefined) sanitized.aspectRatio = fields.aspectRatio;
  if (fields.status !== undefined) sanitized.status = fields.status;
  if (fields.scheduledAt !== undefined) sanitized.scheduledAt = clampString(fields.scheduledAt, 40);
  if (fields.platforms !== undefined) sanitized.platforms = sanitizePlatforms(fields.platforms);
  if (fields.styleNote !== undefined) sanitized.styleNote = clampString(fields.styleNote, 400);
  if (fields.referenceImageUrl !== undefined)
    sanitized.referenceImageUrl = clampString(fields.referenceImageUrl, 500);
  if (fields.audioUrl !== undefined) sanitized.audioUrl = clampString(fields.audioUrl, 500);
  if (fields.caption !== undefined) sanitized.caption = clampString(fields.caption, 2200);
  if (fields.hashtags !== undefined) sanitized.hashtags = clampString(fields.hashtags, 600);
  if (fields.hook !== undefined) sanitized.hook = clampString(fields.hook, 300);
  if (fields.cta !== undefined) sanitized.cta = clampString(fields.cta, 250);
  if (fields.visualDirection !== undefined)
    sanitized.visualDirection = clampString(fields.visualDirection, 1200);
  if (fields.voiceProfile !== undefined)
    sanitized.voiceProfile = clampString(fields.voiceProfile, 100);
  if (fields.musicMood !== undefined) sanitized.musicMood = clampString(fields.musicMood, 100);
  if (fields.evaluationNote !== undefined)
    sanitized.evaluationNote = clampString(fields.evaluationNote, 1000);
  if (fields.scenesCount !== undefined)
    sanitized.scenesCount = Math.max(0, Math.min(20, Math.round(fields.scenesCount)));

  try {
    await updateDoc(doc(db, 'projects', projectId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
  }
}

export async function deleteProject(projectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}`);
  }
}

export async function listProjectScenes(ownerId: string, projectId: string): Promise<ProjectScene[]> {
  try {
    const q = query(
      collection(db, 'projects', projectId, 'scenes'),
      where('ownerId', '==', ownerId),
      orderBy('order', 'asc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectScene, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `projects/${projectId}/scenes`);
  }
}

export async function replaceProjectScenes(
  ownerId: string,
  projectId: string,
  oldScenes: ProjectScene[],
  newScenes: Array<Omit<ProjectScene, 'id' | 'projectId' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<ProjectScene[]> {
  for (const old of oldScenes) {
    try {
      await deleteDoc(doc(db, 'projects', projectId, 'scenes', old.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}/scenes/${old.id}`);
    }
  }
  const saved: ProjectScene[] = [];
  const clamped = newScenes.slice(0, 20);
  for (let i = 0; i < clamped.length; i++) {
    const s = clamped[i];
    const sceneId = makeSafeId(`sc${i + 1}`);
    const payload = {
      projectId,
      ownerId,
      order: i + 1,
      durationSec: Math.max(2, Math.min(30, Number(s.durationSec) || 8)),
      title: clampString(s.title || `Adegan ${i + 1}`, 120),
      narration: clampString(s.narration, 1000),
      subtitle: clampString(s.subtitle, 300),
      visualPrompt: clampString(s.visualPrompt, 1200),
      cameraMotion: s.cameraMotion,
      transition: s.transition,
      imageUrl: clampString(s.imageUrl, 500),
      tone: clampString(s.tone, 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'projects', projectId, 'scenes', sceneId), payload);
      saved.push({ id: sceneId, ...payload });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}/scenes/${sceneId}`);
    }
  }
  await updateProjectFields(projectId, { scenesCount: saved.length });
  return saved;
}

export async function updateSingleScene(
  projectId: string,
  sceneId: string,
  fields: Partial<
    Pick<
      ProjectScene,
      'durationSec' | 'narration' | 'subtitle' | 'cameraMotion' | 'transition' | 'imageUrl' | 'title' | 'tone'
    >
  >
): Promise<void> {
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (fields.durationSec !== undefined)
    sanitized.durationSec = Math.max(2, Math.min(30, Number(fields.durationSec) || 8));
  if (fields.title !== undefined) sanitized.title = clampString(fields.title, 120);
  if (fields.narration !== undefined) sanitized.narration = clampString(fields.narration, 1000);
  if (fields.subtitle !== undefined) sanitized.subtitle = clampString(fields.subtitle, 300);
  if (fields.cameraMotion !== undefined) sanitized.cameraMotion = fields.cameraMotion;
  if (fields.transition !== undefined) sanitized.transition = fields.transition;
  if (fields.imageUrl !== undefined) sanitized.imageUrl = clampString(fields.imageUrl, 500);
  if (fields.tone !== undefined) sanitized.tone = clampString(fields.tone, 100);

  try {
    await updateDoc(doc(db, 'projects', projectId, 'scenes', sceneId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}/scenes/${sceneId}`);
  }
}

export async function addReviewLog(
  ownerId: string,
  projectId: string,
  decision: ReviewLog['decision'],
  note: string
): Promise<ReviewLog> {
  const reviewId = makeSafeId('rev');
  const payload = {
    projectId,
    ownerId,
    decision,
    note: clampString(note, 1000),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'projects', projectId, 'reviews', reviewId), payload);
    return { id: reviewId, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}/reviews/${reviewId}`);
  }
}

export async function listSchedules(ownerId: string): Promise<PublishSchedule[]> {
  try {
    const q = query(
      collection(db, 'schedules'),
      where('ownerId', '==', ownerId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PublishSchedule, 'id'>) }))
      .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'schedules');
  }
}

export async function createSchedulesForProject(
  ownerId: string,
  project: VideoProject,
  scheduledForIso: string,
  hasConnectionForPlatform: (p: SocialPlatform) => boolean
): Promise<PublishSchedule[]> {
  const created: PublishSchedule[] = [];
  for (const platform of project.platforms) {
    const scheduleId = makeSafeId('sch');
    const status: PublishSchedule['status'] = hasConnectionForPlatform(platform)
      ? 'scheduled'
      : 'needs_connection';
    const payload = {
      ownerId,
      projectId: project.id,
      projectTitle: clampString(project.title, 140),
      platform,
      scheduledFor: clampString(scheduledForIso, 40),
      status,
      caption: clampString(`${project.caption || ''}\n\n${project.hashtags || ''}`.trim(), 2200),
      lastError: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'schedules', scheduleId), payload);
      created.push({ id: scheduleId, ...payload });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `schedules/${scheduleId}`);
    }
  }
  return created;
}

export async function updateScheduleItem(
  scheduleId: string,
  fields: Partial<Pick<PublishSchedule, 'scheduledFor' | 'status' | 'caption' | 'lastError'>>
): Promise<void> {
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (fields.scheduledFor !== undefined)
    sanitized.scheduledFor = clampString(fields.scheduledFor, 40);
  if (fields.status !== undefined) sanitized.status = fields.status;
  if (fields.caption !== undefined) sanitized.caption = clampString(fields.caption, 2200);
  if (fields.lastError !== undefined) sanitized.lastError = clampString(fields.lastError, 500);
  try {
    await updateDoc(doc(db, 'schedules', scheduleId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `schedules/${scheduleId}`);
  }
}

export async function deleteScheduleItem(scheduleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'schedules', scheduleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `schedules/${scheduleId}`);
  }
}

export async function listTeamAgents(ownerId: string): Promise<TeamAgentConfig[]> {
  try {
    const q = query(
      collection(db, 'agents'),
      where('ownerId', '==', ownerId),
      limit(20)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      return DEFAULT_AGENTS.map((a) => ({
        ...a,
        id: `agent_${ownerId.slice(0, 8)}_${a.roleKey}`,
        ownerId,
      }));
    }
    const orderMap: Record<string, number> = {
      scriptwriter: 0,
      art_director: 1,
      storyboard_artist: 2,
      voice_director: 3,
      video_editor: 4,
      social_publisher: 5,
    };
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<TeamAgentConfig, 'id'>) }))
      .sort((a, b) => (orderMap[a.roleKey] ?? 99) - (orderMap[b.roleKey] ?? 99));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'agents');
  }
}

export async function saveTeamAgent(
  ownerId: string,
  agent: Omit<TeamAgentConfig, 'updatedAt'>
): Promise<void> {
  const safeId = agent.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  const ref = doc(db, 'agents', safeId);
  const payload = {
    ownerId,
    roleKey: agent.roleKey,
    displayName: clampString(agent.displayName, 80) || agent.roleTitle,
    roleTitle: clampString(agent.roleTitle, 80),
    systemPrompt: clampString(agent.systemPrompt, 2000) || 'Bantu produksi video animasi.',
    modelLabel: clampString(agent.modelLabel, 60) || 'Gemini Helium',
    enabled: Boolean(agent.enabled),
    updatedAt: serverTimestamp(),
  };
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const { ownerId: _o, roleKey: _r, ...updates } = payload;
      await updateDoc(ref, updates);
    } else {
      await setDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `agents/${safeId}`);
  }
}

export function getNextDailyScheduleIso(dailyPostTime: string, existingDates: string[]): string {
  const [hh, mm] = (dailyPostTime || '09:00').split(':').map((n) => parseInt(n, 10) || 0);
  const candidate = new Date();
  candidate.setHours(hh, mm, 0, 0);
  if (candidate.getTime() <= Date.now() + 15 * 60 * 1000) {
    candidate.setDate(candidate.getDate() + 1);
  }
  const takenSet = new Set(existingDates.map((d) => d.slice(0, 10)));
  for (let i = 0; i < 60; i++) {
    const dateKey = `${candidate.getFullYear()}-${String(candidate.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(candidate.getDate()).padStart(2, '0')}`;
    if (!takenSet.has(dateKey)) {
      return `${dateKey}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
    candidate.setDate(candidate.getDate() + 1);
  }
  return `${candidate.getFullYear()}-${String(candidate.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(candidate.getDate()).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${String(
    mm
  ).padStart(2, '0')}`;
}

export function isSignedInVerified(): boolean {
  return Boolean(auth.currentUser?.uid && auth.currentUser?.emailVerified);
}

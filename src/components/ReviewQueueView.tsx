import { useEffect, useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Save,
  Volume2,
} from 'lucide-react';
import {
  BUILTIN_REFERENCES,
  formatDuration,
  PLATFORM_LABEL,
  PROJECT_STATUS_LABEL,
  type CameraMotion,
  type ProjectScene,
  type SceneTransition,
  type StudioSettings,
  type TeamAgentConfig,
  type VideoProject,
} from '../types/studio';
import {
  addReviewLog,
  createSchedulesForProject,
  getNextDailyScheduleIso,
  replaceProjectScenes,
  updateProjectFields,
  updateSingleScene,
} from '../lib/studioStore';
import { AnimationPlayer } from './AnimationPlayer';

interface ReviewQueueViewProps {
  ownerId: string | null;
  onRequireSignIn: () => void;
  projects: VideoProject[];
  selectedProject: VideoProject | null;
  scenes: ProjectScene[];
  existingScheduleDates: string[];
  settings: StudioSettings;
  agents: TeamAgentConfig[];
  isPlatformConnected: (platform: 'instagram' | 'facebook' | 'tiktok') => boolean;
  onSelectProject: (project: VideoProject) => void;
  onScenesChange: (scenes: ProjectScene[]) => void;
  onRefreshAll: () => Promise<void>;
  onApprovedToSchedule: () => void;
}

const MOTION_OPTIONS: Array<{ value: CameraMotion; label: string }> = [
  { value: 'zoom_in', label: 'Zoom Masuk' },
  { value: 'zoom_out', label: 'Zoom Keluar' },
  { value: 'pan_left', label: 'Geser Kiri' },
  { value: 'pan_right', label: 'Geser Kanan' },
  { value: 'tilt_up', label: 'Miring Atas' },
  { value: 'static_focus', label: 'Fokus Halus' },
];

const TRANSITION_OPTIONS: Array<{ value: SceneTransition; label: string }> = [
  { value: 'crossfade', label: 'Crossfade' },
  { value: 'cut', label: 'Potong Cepat' },
  { value: 'slide_up', label: 'Geser Naik' },
  { value: 'dip_black', label: 'Redup Hitam' },
];

export function ReviewQueueView({
  ownerId,
  onRequireSignIn,
  projects,
  selectedProject,
  scenes,
  existingScheduleDates,
  settings,
  agents,
  isPlatformConnected,
  onSelectProject,
  onScenesChange,
  onRefreshAll,
  onApprovedToSchedule,
}: ReviewQueueViewProps) {
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [evaluationNote, setEvaluationNote] = useState('');
  const [scheduledSlot, setScheduledSlot] = useState('');
  const [saving, setSaving] = useState(false);
  const [revising, setRevising] = useState(false);
  const [regenVoice, setRegenVoice] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'scenes' | 'caption'>('scenes');

  useEffect(() => {
    if (selectedProject) {
      setCaption(selectedProject.caption || '');
      setHashtags(selectedProject.hashtags || '');
      setEvaluationNote(selectedProject.evaluationNote || '');
      setScheduledSlot(
        selectedProject.scheduledAt ||
          getNextDailyScheduleIso(settings.dailyPostTime, existingScheduleDates)
      );
      setFeedback(null);
    }
  }, [selectedProject?.id, settings.dailyPostTime]);

  if (!selectedProject) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-base font-semibold text-slate-900">
          {projects.length === 0
            ? 'Belum ada video untuk dievaluasi'
            : 'Pilih proyek video dari daftar'}
        </h2>
        <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
          Setelah tim AI selesai memproduksi video berdurasi 1–1,5 menit, hasilnya akan muncul di
          sini untuk Anda tinjau, revisi, atau setujui ke jadwal harian.
        </p>
        {projects.length > 0 ? (
          <div className="mt-6 max-w-lg mx-auto divide-y divide-slate-100 border border-slate-200 rounded-lg text-left">
            {projects.slice(0, 6).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProject(p)}
                className="w-full px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{p.title}</p>
                  <p className="text-xs text-slate-500">
                    {PROJECT_STATUS_LABEL[p.status]} · {p.scenesCount} adegan
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs text-slate-600 shrink-0">
                  {formatDuration(p.targetDurationSec)}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  const totalSec = scenes.reduce((sum, s) => sum + (Number(s.durationSec) || 0), 0);

  const handleSaveCaptionAndNote = async () => {
    if (!ownerId) return onRequireSignIn();
    setSaving(true);
    setFeedback(null);
    try {
      await updateProjectFields(selectedProject.id, {
        caption,
        hashtags,
        evaluationNote,
        scheduledAt: scheduledSlot,
      });
      await onRefreshAll();
      setFeedback({ type: 'ok', text: 'Perubahan caption & catatan berhasil disimpan.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan perubahan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSceneLocalChange = (
    sceneId: string,
    patch: Partial<Pick<ProjectScene, 'durationSec' | 'narration' | 'subtitle' | 'cameraMotion' | 'transition' | 'imageUrl'>>
  ) => {
    onScenesChange(scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)));
  };

  const handleSaveScene = async (scene: ProjectScene) => {
    if (!ownerId) return onRequireSignIn();
    setSaving(true);
    setFeedback(null);
    try {
      await updateSingleScene(selectedProject.id, scene.id, {
        durationSec: scene.durationSec,
        narration: scene.narration,
        subtitle: scene.subtitle,
        cameraMotion: scene.cameraMotion,
        transition: scene.transition,
        imageUrl: scene.imageUrl,
      });
      setFeedback({ type: 'ok', text: `Adegan ${scene.order} diperbarui.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan adegan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateVoice = async () => {
    if (!ownerId) return onRequireSignIn();
    const fullNarration = scenes.map((s) => s.narration).join(' ').trim();
    if (!fullNarration) return;
    setRegenVoice(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/studio/regenerate-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          narration: fullNarration,
          voiceName: selectedProject.voiceProfile || 'Kore',
          styleNote: 'Narator Bahasa Indonesia yang hangat, natural, jelas.',
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.audioUrl) {
        throw new Error(data.error || 'Gagal merekam ulang suara AI.');
      }
      await updateProjectFields(selectedProject.id, { audioUrl: data.audioUrl });
      await onRefreshAll();
      setFeedback({ type: 'ok', text: 'Sulih suara Bahasa Indonesia berhasil diperbarui.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal merekam ulang suara.',
      });
    } finally {
      setRegenVoice(false);
    }
  };

  const handleRequestAiRevision = async () => {
    if (!ownerId) return onRequireSignIn();
    if (evaluationNote.trim().length < 5) {
      setFeedback({
        type: 'err',
        text: 'Tuliskan catatan evaluasi revisi minimal 5 karakter terlebih dahulu.',
      });
      return;
    }

    setRevising(true);
    setFeedback(null);
    const agentPrompts: Record<string, string> = {};
    agents.forEach((a) => {
      if (a.enabled) agentPrompts[a.roleKey] = a.systemPrompt;
    });

    const uniqueRefs = Array.from(
      new Set(
        scenes
          .map((s) => s.imageUrl || '')
          .filter(Boolean)
          .concat(selectedProject.referenceImageUrl ? [selectedProject.referenceImageUrl] : [])
      )
    )
      .slice(0, 6)
      .map((url, idx) => ({ url, label: `Referensi ${idx + 1}` }));

    try {
      const resp = await fetch('/api/studio/pipeline-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: selectedProject.topic,
          targetDurationSec: selectedProject.targetDurationSec,
          aspectRatio: selectedProject.aspectRatio,
          styleNote: selectedProject.styleNote || '',
          brandVoice: settings.brandVoice || '',
          voiceName: selectedProject.voiceProfile || 'Kore',
          platforms: selectedProject.platforms,
          referenceImages:
            uniqueRefs.length > 0
              ? uniqueRefs
              : [{ url: BUILTIN_REFERENCES[0].url, label: 'Referensi Utama' }],
          agentPrompts,
          revisionNote: evaluationNote.trim(),
          previousScriptSummary: scenes
            .map((s) => `Adegan ${s.order}: ${s.narration}`)
            .join('\n')
            .slice(0, 2800),
        }),
      });

      if (!resp.ok || !resp.body) throw new Error('Gagal terhubung ke tim AI untuk revisi.');

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let revised: {
        title: string;
        hook: string;
        cta: string;
        visualDirection: string;
        musicMood: string;
        audioUrl: string;
        caption: string;
        hashtags: string;
        scenes: Array<Omit<ProjectScene, 'id' | 'projectId' | 'ownerId' | 'createdAt' | 'updatedAt'>>;
        totalDurationSec: number;
      } | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';
        for (const chunk of chunks) {
          const eventMatch = /^event:\s*(.+)$/m.exec(chunk);
          const dataMatch = /^data:\s*(.+)$/m.exec(chunk);
          if (!eventMatch || !dataMatch) continue;
          const ev = eventMatch[1].trim();
          const data = JSON.parse(dataMatch[1]);
          if (ev === 'pipeline_error') throw new Error(data.error);
          if (ev === 'pipeline_complete') revised = data.result;
        }
      }

      if (!revised) throw new Error('Revisi tidak mengembalikan hasil baru.');

      const nextScenes = await replaceProjectScenes(
        ownerId,
        selectedProject.id,
        scenes,
        revised.scenes
      );
      onScenesChange(nextScenes);
      await updateProjectFields(selectedProject.id, {
        title: revised.title,
        hook: revised.hook,
        cta: revised.cta,
        visualDirection: revised.visualDirection,
        musicMood: revised.musicMood,
        audioUrl: revised.audioUrl || selectedProject.audioUrl || '',
        caption: revised.caption,
        hashtags: revised.hashtags,
        evaluationNote: evaluationNote.trim(),
        status: 'in_review',
      });
      await addReviewLog(ownerId, selectedProject.id, 'revision_requested', evaluationNote.trim());
      setCaption(revised.caption);
      setHashtags(revised.hashtags);
      await onRefreshAll();
      setFeedback({
        type: 'ok',
        text: 'Tim AI selesai merevisi skrip, adegan, dan sulih suara berdasarkan catatan Anda.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menjalankan revisi AI.',
      });
    } finally {
      setRevising(false);
    }
  };

  const handleApproveAndSchedule = async () => {
    if (!ownerId) return onRequireSignIn();
    setSaving(true);
    setFeedback(null);
    try {
      const targetSlot =
        scheduledSlot || getNextDailyScheduleIso(settings.dailyPostTime, existingScheduleDates);
      await updateProjectFields(selectedProject.id, {
        caption,
        hashtags,
        evaluationNote,
        scheduledAt: targetSlot,
        status: 'scheduled',
      });
      await addReviewLog(
        ownerId,
        selectedProject.id,
        'approved',
        evaluationNote.trim() || `Disetujui & dijadwalkan untuk ${targetSlot}`
      );
      await createSchedulesForProject(
        ownerId,
        { ...selectedProject, caption, hashtags },
        targetSlot,
        isPlatformConnected
      );
      await onRefreshAll();
      setFeedback({
        type: 'ok',
        text: 'Video disetujui dan masuk ke antrean jadwal harian.',
      });
      onApprovedToSchedule();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menjadwalkan video.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Compact Project Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <select
            value={selectedProject.id}
            onChange={(e) => {
              const found = projects.find((p) => p.id === e.target.value);
              if (found) onSelectProject(found);
            }}
            aria-label="Pilih proyek video"
            className="text-sm font-semibold text-slate-900 bg-transparent focus:outline-none cursor-pointer truncate max-w-[320px]"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500 hidden sm:inline whitespace-nowrap">
            {PROJECT_STATUS_LABEL[selectedProject.status]} ·{' '}
            <span className="font-mono tabular-nums">{formatDuration(totalSec)}</span> ·{' '}
            {selectedProject.aspectRatio}
          </span>
        </div>
        <span className="text-xs text-slate-500 whitespace-nowrap">
          {selectedProject.platforms.map((p) => PLATFORM_LABEL[p].replace(' Reels', '')).join(' · ')}
        </span>
      </div>

      {feedback ? (
        <div
          className={`flex items-center gap-2 text-xs px-4 py-2.5 rounded-lg border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : null}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {/* Main Split: Player on Left, Evaluation & Editor on Right */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-5">
          <AnimationPlayer
            title={selectedProject.title}
            scenes={scenes}
            audioUrl={selectedProject.audioUrl}
            aspectRatio={selectedProject.aspectRatio}
            onExportComplete={async () => {
              if (ownerId) {
                await addReviewLog(ownerId, selectedProject.id, 'exported', 'Video diekspor (.webm)');
              }
            }}
          />

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-800">Sulih Suara AI</p>
              <p className="text-[11px] text-slate-500">
                {selectedProject.audioUrl
                  ? `Aktif (${selectedProject.voiceProfile || 'Kore'})`
                  : 'Belum ada file audio WAV'}
              </p>
            </div>
            <button
              type="button"
              disabled={regenVoice}
              onClick={handleRegenerateVoice}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {regenVoice ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              Rekam Ulang Suara
            </button>
          </div>

          {selectedProject.visualDirection ? (
            <div className="pt-4 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-700">Arahan Sutradara Visual</p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                {selectedProject.visualDirection}
              </p>
              {selectedProject.musicMood ? (
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Mood musik: {selectedProject.musicMood}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Right: Evaluation Panel & Scene Editor */}
        <div className="xl:col-span-7 flex flex-col gap-6">
          {/* Evaluation decision card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Evaluasi & Persetujuan</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tulis catatan jika ada bagian yang ingin direvisi tim AI, atau setujui agar masuk
                ke jadwal publikasi otomatis harian.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="eval-schedule" className="text-xs font-medium text-slate-700">
                  Slot Jadwal Tayang
                </label>
                <input
                  id="eval-schedule"
                  type="datetime-local"
                  value={scheduledSlot}
                  onChange={(e) => setScheduledSlot(e.target.value)}
                  className="px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-medium text-slate-700">Ringkasan Durasi</p>
                <div className="px-3 py-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums">
                  {formatDuration(totalSec)} · {scenes.length} adegan (Target 60–90 detik)
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="eval-note" className="text-xs font-medium text-slate-700">
                Catatan Evaluasi / Arahan Revisi
              </label>
              <textarea
                id="eval-note"
                rows={2}
                maxLength={1000}
                value={evaluationNote}
                onChange={(e) => setEvaluationNote(e.target.value)}
                placeholder="Contoh: Pertajam kalimat hook di adegan 1 agar lebih menyentuh, atau persingkat kalimat penutup."
                className="px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={saving || revising || selectedProject.status === 'published'}
                onClick={handleApproveAndSchedule}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CalendarCheck2 className="w-4 h-4" />
                )}
                Setujui & Jadwalkan
              </button>
              <button
                type="button"
                disabled={revising || saving || selectedProject.status === 'published'}
                onClick={handleRequestAiRevision}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {revising ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                Minta Revisi Tim AI
              </button>
            </div>
          </div>

          {/* Segmented tabs: Scenes / Caption */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setActiveTab('scenes')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'scenes'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Naskah & Adegan ({scenes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('caption')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'caption'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Caption & Hashtag
                </button>
              </div>
              {activeTab === 'caption' ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveCaptionAndNote}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  Simpan
                </button>
              ) : null}
            </div>

            {activeTab === 'caption' ? (
              <div className="p-5 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rev-caption" className="text-xs font-medium text-slate-700">
                    Caption Publikasi (Instagram, Facebook, TikTok)
                  </label>
                  <textarea
                    id="rev-caption"
                    rows={6}
                    maxLength={2200}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    className="px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rev-hashtags" className="text-xs font-medium text-slate-700">
                    Hashtag
                  </label>
                  <input
                    id="rev-hashtags"
                    type="text"
                    maxLength={600}
                    value={hashtags}
                    onChange={(e) => setHashtags(e.target.value)}
                    className="px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto studio-scroll">
                {scenes.map((scene) => (
                  <div key={scene.id} className="p-5 flex gap-4 items-start">
                    <img
                      src={scene.imageUrl || BUILTIN_REFERENCES[0].url}
                      alt={`Adegan ${scene.order}`}
                      referrerPolicy="no-referrer"
                      className="w-16 h-24 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                    />
                    <div className="flex-1 min-w-0 flex flex-col gap-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900">
                          <span className="font-mono tabular-nums text-slate-400 mr-1.5">
                            0{scene.order}
                          </span>
                          {scene.title || `Adegan ${scene.order}`}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleSaveScene(scene)}
                          className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Simpan Adegan
                        </button>
                      </div>

                      <textarea
                        rows={2}
                        value={scene.narration}
                        onChange={(e) =>
                          handleSceneLocalChange(scene.id, { narration: e.target.value })
                        }
                        aria-label={`Narasi adegan ${scene.order}`}
                        className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">
                            Durasi (detik)
                          </label>
                          <input
                            type="number"
                            min={2}
                            max={30}
                            value={scene.durationSec}
                            onChange={(e) =>
                              handleSceneLocalChange(scene.id, {
                                durationSec: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">
                            Gerak Kamera
                          </label>
                          <select
                            value={scene.cameraMotion}
                            onChange={(e) =>
                              handleSceneLocalChange(scene.id, {
                                cameraMotion: e.target.value as CameraMotion,
                              })
                            }
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded-md"
                          >
                            {MOTION_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">
                            Transisi
                          </label>
                          <select
                            value={scene.transition}
                            onChange={(e) =>
                              handleSceneLocalChange(scene.id, {
                                transition: e.target.value as SceneTransition,
                              })
                            }
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded-md"
                          >
                            {TRANSITION_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

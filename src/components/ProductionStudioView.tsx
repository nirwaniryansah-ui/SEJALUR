import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Play,
  Upload,
  X,
} from 'lucide-react';
import {
  BUILTIN_REFERENCES,
  PLATFORM_LABEL,
  type AgentRoleKey,
  type PipelineProgressEvent,
  type ProjectScene,
  type ReferenceAsset,
  type SocialPlatform,
  type StudioSettings,
  type TeamAgentConfig,
  type VideoProject,
} from '../types/studio';
import { createProjectWithScenes } from '../lib/studioStore';

interface ProductionStudioViewProps {
  ownerId: string | null;
  onRequireSignIn: () => void;
  agents: TeamAgentConfig[];
  settings: StudioSettings;
  onProjectCreated: (project: VideoProject, scenes: ProjectScene[]) => void;
}

const VOICE_OPTIONS = [
  { id: 'Kore', label: 'Kore (Hangat & Jernih)' },
  { id: 'Puck', label: 'Puck (Energik & Ramah)' },
  { id: 'Charon', label: 'Charon (Tenang & Naratif)' },
  { id: 'Fenrir', label: 'Fenrir (Tegas & Meyakinkan)' },
  { id: 'Zephyr', label: 'Zephyr (Ringan & Santai)' },
];

export function ProductionStudioView({
  ownerId,
  onRequireSignIn,
  agents,
  settings,
  onProjectCreated,
}: ProductionStudioViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [topic, setTopic] = useState('');
  const [targetDurationSec, setTargetDurationSec] = useState<number>(
    settings.defaultDurationSec || 75
  );
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '4:5' | '16:9'>('9:16');
  const [styleNote, setStyleNote] = useState('');
  const [voiceName, setVoiceName] = useState('Kore');
  const [platforms, setPlatforms] = useState<SocialPlatform[]>(
    settings.enabledPlatforms.length > 0
      ? settings.enabledPlatforms
      : ['instagram', 'facebook', 'tiktok']
  );

  const [references, setReferences] = useState<ReferenceAsset[]>([
    BUILTIN_REFERENCES[0],
    BUILTIN_REFERENCES[1],
  ]);
  const [uploadingRef, setUploadingRef] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const [isRunning, setIsRunning] = useState(false);
  const [pipelineError, setPipelineError] = useState('');
  const [stepStates, setStepStates] = useState<Record<AgentRoleKey, PipelineProgressEvent>>({
    scriptwriter: { roleKey: 'scriptwriter', roleTitle: 'Penulis Skrip', status: 'working', message: 'Menunggu perintah produksi' },
    art_director: { roleKey: 'art_director', roleTitle: 'Sutradara Visual', status: 'working', message: 'Menunggu naskah' },
    storyboard_artist: { roleKey: 'storyboard_artist', roleTitle: 'Seniman Storyboard', status: 'working', message: 'Menunggu arahan visual' },
    voice_director: { roleKey: 'voice_director', roleTitle: 'Penata Suara & Dubbing', status: 'working', message: 'Menunggu timeline' },
    video_editor: { roleKey: 'video_editor', roleTitle: 'Editor Video & Subtitle', status: 'working', message: 'Menunggu storyboard' },
    social_publisher: { roleKey: 'social_publisher', roleTitle: 'Spesialis Publikasi', status: 'working', message: 'Menunggu hasil akhir' },
  });
  const [hasStartedRun, setHasStartedRun] = useState(false);

  const togglePlatform = (p: SocialPlatform) => {
    setPlatforms((prev) => {
      if (prev.includes(p)) {
        return prev.length === 1 ? prev : prev.filter((item) => item !== p);
      }
      return [...prev, p];
    });
  };

  const toggleBuiltinRef = (asset: ReferenceAsset) => {
    setReferences((prev) => {
      if (prev.some((r) => r.id === asset.id)) {
        return prev.filter((r) => r.id !== asset.id);
      }
      if (prev.length >= 6) return prev;
      return [...prev, asset];
    });
  };

  const handleFileChange = async (ev: ChangeEvent<HTMLInputElement>) => {
    const files = ev.target.files;
    if (!files || files.length === 0) return;
    setUploadError('');
    setUploadingRef(true);

    try {
      const remaining = Math.max(0, 6 - references.length);
      const list = Array.from(files).slice(0, remaining);
      for (const file of list) {
        if (!file.type.startsWith('image/')) {
          setUploadError('Hanya menerima file gambar JPG, PNG, atau WebP.');
          continue;
        }
        if (file.size > 8 * 1024 * 1024) {
          setUploadError('Ukuran gambar maksimal 8 MB per file.');
          continue;
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
          reader.readAsDataURL(file);
        });

        const resp = await fetch('/api/media/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl, filename: file.name }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setUploadError(data.error || 'Gagal mengunggah gambar referensi.');
          continue;
        }
        setReferences((prev) => [
          ...prev.slice(0, 5),
          {
            id: data.id,
            label: file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Referensi Saya',
            url: data.url,
            mimeType: data.mimeType,
          },
        ]);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal mengunggah referensi.');
    } finally {
      setUploadingRef(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeReference = (id: string) => {
    setReferences((prev) => prev.filter((r) => r.id !== id));
  };

  const handleRunTeam = async () => {
    if (!ownerId) {
      onRequireSignIn();
      return;
    }
    if (topic.trim().length < 5) {
      setPipelineError('Tuliskan topik atau ide cerita minimal 5 karakter.');
      return;
    }
    if (references.length === 0) {
      setPipelineError('Pilih atau unggah minimal 1 gambar referensi untuk tim AI.');
      return;
    }

    setPipelineError('');
    setIsRunning(true);
    setHasStartedRun(true);

    const agentPrompts: Record<string, string> = {};
    agents.forEach((a) => {
      if (a.enabled) agentPrompts[a.roleKey] = a.systemPrompt;
    });

    try {
      const resp = await fetch('/api/studio/pipeline-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          targetDurationSec,
          aspectRatio,
          styleNote: styleNote.trim(),
          brandVoice: settings.brandVoice || '',
          voiceName,
          platforms,
          referenceImages: references.map((r) => ({ url: r.url, label: r.label })),
          agentPrompts,
        }),
      });

      if (!resp.ok || !resp.body) {
        throw new Error(`Server mengembalikan status ${resp.status}.`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalPayload: {
        title: string;
        hook: string;
        cta: string;
        visualDirection: string;
        musicMood: string;
        voiceProfile: string;
        audioUrl: string;
        caption: string;
        hashtags: string;
        scenes: Array<{
          order: number;
          title: string;
          durationSec: number;
          narration: string;
          subtitle: string;
          tone: string;
          visualPrompt: string;
          cameraMotion: ProjectScene['cameraMotion'];
          transition: ProjectScene['transition'];
          imageUrl: string;
        }>;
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
          const eventName = eventMatch[1].trim();
          const data = JSON.parse(dataMatch[1]);

          if (eventName === 'progress') {
            const ev = data as PipelineProgressEvent;
            setStepStates((prev) => ({ ...prev, [ev.roleKey]: ev }));
          } else if (eventName === 'pipeline_error') {
            throw new Error(data.error || 'Tim AI mengalami kendala.');
          } else if (eventName === 'pipeline_complete') {
            finalPayload = data.result;
          }
        }
      }

      if (!finalPayload) {
        throw new Error('Produksi selesai tanpa hasil paket video.');
      }

      const { project, scenes } = await createProjectWithScenes(
        ownerId,
        {
          title: finalPayload.title,
          topic: topic.trim(),
          targetDurationSec: Math.max(60, Math.min(90, Math.round(finalPayload.totalDurationSec))),
          aspectRatio,
          platforms,
          styleNote: styleNote.trim(),
          referenceImageUrl: references[0]?.url || '',
          audioUrl: finalPayload.audioUrl,
          caption: finalPayload.caption,
          hashtags: finalPayload.hashtags,
          hook: finalPayload.hook,
          cta: finalPayload.cta,
          visualDirection: finalPayload.visualDirection,
          voiceProfile: finalPayload.voiceProfile,
          musicMood: finalPayload.musicMood,
          status: 'in_review',
        },
        finalPayload.scenes
      );

      onProjectCreated(project, scenes);
    } catch (err) {
      setPipelineError(
        err instanceof Error ? err.message : 'Gagal menjalankan tim kerja AI.'
      );
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left: Minimal user brief + reference image upload */}
      <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-6">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Brief & Referensi Gambar</h2>
          <p className="mt-1 text-sm text-slate-600">
            Cukup isi topik cerita dan berikan referensi visual. Tim AI akan menulis skrip,
            menentukan kamera & transisi, merekam sulih suara Bahasa Indonesia, dan menyiapkan
            caption untuk evaluasi Anda.
          </p>
        </div>

        {/* Topic */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="studio-topic" className="text-xs font-medium text-slate-700">
            Topik atau Ide Cerita Video
          </label>
          <textarea
            id="studio-topic"
            rows={3}
            maxLength={500}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Contoh: Kebiasaan pagi sederhana selama 15 menit yang membuat hari terasa lebih tenang dan fokus bagi pekerja kreatif."
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
          />
          <p className="text-[11px] text-slate-500 text-right font-mono tabular-nums">
            {topic.length}/500
          </p>
        </div>

        {/* Reference images uploader */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-700">
                Referensi Gambar ({references.length}/6)
              </p>
              <p className="text-[11px] text-slate-500">
                Digunakan tim Sutradara Visual & Storyboard untuk konsistensi adegan.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingRef || references.length >= 6}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {uploadingRef ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              Unggah Gambar
            </button>
          </div>

          {uploadError ? (
            <p className="text-xs text-red-600">{uploadError}</p>
          ) : null}

          {references.length > 0 ? (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {references.map((ref) => (
                <div
                  key={ref.id}
                  className="relative group aspect-[9/14] rounded-lg overflow-hidden border border-slate-200 bg-slate-100"
                >
                  <img
                    src={ref.url}
                    alt={ref.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removeReference(ref.id)}
                    aria-label={`Hapus referensi ${ref.label}`}
                    className="absolute top-1 right-1 p-1 rounded-md bg-slate-900/75 text-white opacity-90 hover:bg-red-600 transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {/* Quick built-in reference presets */}
          <div className="pt-2 border-t border-slate-100">
            <p className="text-[11px] text-slate-500 mb-2">
              Atau pilih cepat dari pustaka referensi studio:
            </p>
            <div className="flex flex-wrap gap-2">
              {BUILTIN_REFERENCES.map((asset) => {
                const active = references.some((r) => r.id === asset.id);
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => toggleBuiltinRef(asset)}
                    className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-blue-50 text-blue-700 border-blue-200 font-medium'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <img
                      src={asset.url}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-4 h-6 rounded-sm object-cover"
                    />
                    {asset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Duration, ratio, voice */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="studio-duration" className="text-xs font-medium text-slate-700">
              Target Durasi · <span className="font-mono tabular-nums">{targetDurationSec}s</span>
            </label>
            <input
              id="studio-duration"
              type="range"
              min={60}
              max={90}
              step={5}
              value={targetDurationSec}
              onChange={(e) => setTargetDurationSec(Number(e.target.value))}
              className="w-full accent-blue-600 mt-2 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-slate-400 font-mono tabular-nums">
              <span>60s (1m)</span>
              <span>90s (1.5m)</span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="studio-ratio" className="text-xs font-medium text-slate-700">
              Rasio Layar
            </label>
            <select
              id="studio-ratio"
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as '9:16' | '4:5' | '16:9')}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              <option value="9:16">9:16 (Reels & TikTok)</option>
              <option value="4:5">4:5 (Feed Vertikal)</option>
              <option value="16:9">16:9 (Lanskap)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="studio-voice" className="text-xs font-medium text-slate-700">
              Karakter Suara AI
            </label>
            <select
              id="studio-voice"
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Target Platforms & Style Note */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-medium text-slate-700">Target Publikasi Harian</p>
            <div className="flex flex-wrap gap-2">
              {(['instagram', 'facebook', 'tiktok'] as const).map((p) => {
                const active = platforms.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => togglePlatform(p)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {PLATFORM_LABEL[p]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="studio-style" className="text-xs font-medium text-slate-700">
              Catatan Gaya Visual & Nuansa (Opsional)
            </label>
            <input
              id="studio-style"
              type="text"
              maxLength={400}
              value={styleNote}
              onChange={(e) => setStyleNote(e.target.value)}
              placeholder="Contoh: Pencahayaan pagi hangat, transisi lembut, nada bercerita santai."
              className="px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        </div>

        {pipelineError ? (
          <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{pipelineError}</span>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-100">
          <p className="text-xs text-slate-500">
            Hasil akan langsung masuk ke Antrean Evaluasi sebelum dijadwalkan.
          </p>
          <button
            type="button"
            disabled={isRunning}
            onClick={handleRunTeam}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Tim AI Sedang Bekerja...
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                Jalankan Tim AI
              </>
            )}
          </button>
        </div>
      </div>

      {/* Right: Live AI Team Execution Tracker */}
      <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-base font-semibold text-slate-900">Progres Tim Kerja AI</h3>
        <p className="mt-1 text-xs text-slate-500">
          Setiap peran menjalankan tugas otomatis secara berurutan mulai dari skrip hingga paket
          publikasi.
        </p>

        <div className="mt-5 divide-y divide-slate-100 border-t border-slate-200">
          {agents.map((agent, idx) => {
            const st = stepStates[agent.roleKey];
            const isWorking = hasStartedRun && st?.status === 'working' && isRunning;
            const isDone = hasStartedRun && st?.status === 'done';
            const isWarn = hasStartedRun && st?.status === 'warning';
            return (
              <div key={agent.id} className="py-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="mt-0.5 font-mono tabular-nums text-xs text-slate-400 w-5 shrink-0">
                    0{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">
                      {agent.roleTitle}{' '}
                      <span className="font-normal text-slate-500">· {agent.displayName}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                      {hasStartedRun ? st?.message : agent.modelLabel}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 mt-0.5">
                  {isWorking ? (
                    <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
                  ) : isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : isWarn ? (
                    <AlertCircle className="w-4 h-4 text-amber-600" />
                  ) : (
                    <span className="text-[11px] text-slate-400">Siap</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

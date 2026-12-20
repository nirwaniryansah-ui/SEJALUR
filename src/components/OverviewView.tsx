import { useMemo, useState } from 'react';
import { ArrowRight, PlayCircle, Plus, Search, Trash2 } from 'lucide-react';
import {
  BUILTIN_REFERENCES,
  formatDuration,
  PLATFORM_LABEL,
  PROJECT_STATUS_LABEL,
  type ProjectScene,
  type ProjectStatus,
  type PublishSchedule,
  type StudioSettings,
  type TeamAgentConfig,
  type VideoProject,
} from '../types/studio';
import { AnimationPlayer } from './AnimationPlayer';

interface OverviewViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  projects: VideoProject[];
  schedules: PublishSchedule[];
  agents: TeamAgentConfig[];
  settings: StudioSettings;
  sampleScenes: ProjectScene[];
  onOpenNewProduction: () => void;
  onSelectProject: (project: VideoProject) => void;
  onDeleteProject: (project: VideoProject) => void;
  onNavigate: (tab: 'overview' | 'production' | 'review' | 'schedule' | 'team') => void;
}

const STATUS_TEXT_COLOR: Record<ProjectStatus, string> = {
  draft: 'text-slate-500',
  generating: 'text-blue-700',
  in_review: 'text-amber-700',
  revision_requested: 'text-orange-700',
  approved: 'text-emerald-700',
  scheduled: 'text-blue-700',
  published: 'text-emerald-700',
  failed: 'text-red-700',
};

export function OverviewView({
  isAuthenticated,
  onSignIn,
  projects,
  schedules,
  agents,
  settings,
  sampleScenes,
  onOpenNewProduction,
  onSelectProject,
  onDeleteProject,
  onNavigate,
}: OverviewViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_review' | 'scheduled' | 'revision_requested'>('all');

  const counts = useMemo(() => {
    const inReview = projects.filter((p) => p.status === 'in_review').length;
    const scheduled = schedules.filter(
      (s) => s.status === 'scheduled' || s.status === 'needs_connection'
    ).length;
    const approvedOrPub = projects.filter(
      (p) => p.status === 'approved' || p.status === 'scheduled' || p.status === 'published'
    ).length;
    return { inReview, scheduled, approvedOrPub };
  }, [projects, schedules]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q || p.title.toLowerCase().includes(q) || p.topic.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [projects, searchQuery, statusFilter]);

  return (
    <div className="flex flex-col gap-8">
      {/* Compact studio summary strip (clean unboxed metrics with hairline dividers) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500">Total Proyek</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {projects.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Durasi target {settings.defaultDurationSec} detik</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Menunggu Evaluasi</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-amber-700">
            {counts.inReview}
          </p>
          <p className="mt-1 text-xs text-slate-500">Siap ditinjau sebelum terbit</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Antrean Jadwal Harian</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-blue-700">
            {counts.scheduled}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Jam rutin <span className="font-mono tabular-nums">{settings.dailyPostTime}</span> WIB
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Disetujui & Terjadwal</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-emerald-700">
            {counts.approvedOrPub}
          </p>
          <p className="mt-1 text-xs text-slate-500">IG Reels · FB Reels · TikTok</p>
        </div>
      </div>

      {/* Main 2-column hero studio split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Alur Produksi Otomatis</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
              Cukup unggah referensi gambar, tim AI menyelesaikan sisanya
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
              Enam peran khusus bekerja berurutan menghasilkan video animasi vertikal 1 hingga 1,5
              menit lengkap dengan sulih suara Bahasa Indonesia, subtitle, dan caption lintas kanal.
              Anda hanya perlu meninjau hasil akhir sebelum masuk ke jadwal tayang harian.
            </p>

            {/* Clean horizontal-divided role pipeline */}
            <div className="mt-6 border-t border-slate-200 divide-y divide-slate-100">
              {agents.map((agent, idx) => (
                <div
                  key={agent.id}
                  className="py-3 flex items-center justify-between gap-4 text-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono tabular-nums text-xs text-slate-400 w-6 shrink-0">
                      0{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {agent.roleTitle} · <span className="font-normal text-slate-500">{agent.displayName}</span>
                      </p>
                    </div>
                  </div>
                  <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                    {agent.enabled ? agent.modelLabel : 'Nonaktif'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={onOpenNewProduction}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Mulai Produksi Baru
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Masuk dengan Google
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Atur Peran Tim & Kanal
            </button>
          </div>
        </div>

        {/* Interactive 9:16 Sample Preview Player */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-xs text-slate-500">Pratinjau Format Vertikal</p>
              <h3 className="text-base font-semibold text-slate-900">
                Pagi di Sudut Kota (Contoh 9:16)
              </h3>
            </div>
            <span className="font-mono tabular-nums text-xs text-slate-500">01:12</span>
          </div>

          <AnimationPlayer
            title="Contoh Video Animasi"
            scenes={sampleScenes}
            aspectRatio="9:16"
            compact
          />
        </div>
      </div>

      {/* Reference Style Library Strip */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">
            Referensi Visual Studio
          </h3>
          <button
            type="button"
            onClick={onOpenNewProduction}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Gunakan di Produksi Baru
          </button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {BUILTIN_REFERENCES.map((ref) => (
            <button
              key={ref.id}
              type="button"
              onClick={onOpenNewProduction}
              className="group text-left bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-slate-300 transition-colors cursor-pointer"
            >
              <div className="aspect-[9/12] bg-slate-100 overflow-hidden">
                <img
                  src={ref.url}
                  alt={ref.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              </div>
              <div className="p-3">
                <p className="text-xs font-medium text-slate-900 truncate">{ref.label}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">9:16 · Gaya Editorial</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Compact Projects Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Daftar Proyek Video</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik proyek untuk membuka ruang evaluasi, mengedit naskah, atau mengekspor video.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul atau topik..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 w-52"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'in_review', label: 'Evaluasi' },
                  { id: 'scheduled', label: 'Terjadwal' },
                  { id: 'revision_requested', label: 'Revisi' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    statusFilter === item.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900">
              {projects.length === 0 ? 'Belum ada proyek video' : 'Tidak ada proyek yang cocok'}
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
              {isAuthenticated
                ? 'Unggah referensi gambar pertama Anda dan biarkan tim AI menyusun video animasi berdurasi 1–1,5 menit.'
                : 'Masuk dengan akun Google untuk mulai membuat proyek dan menyimpan jadwal harian Anda.'}
            </p>
            <button
              type="button"
              onClick={isAuthenticated ? onOpenNewProduction : onSignIn}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer"
            >
              {isAuthenticated ? (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  Buat Video Pertama
                </>
              ) : (
                'Masuk dengan Google'
              )}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-2.5 px-5">Judul Video</th>
                  <th className="py-2.5 px-4">Kanal</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Durasi</th>
                  <th className="py-2.5 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredProjects.map((project) => (
                  <tr
                    key={project.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-5">
                      <button
                        type="button"
                        onClick={() => onSelectProject(project)}
                        className="text-left group cursor-pointer"
                      >
                        <p className="font-medium text-slate-900 group-hover:text-blue-600 transition-colors">
                          {project.title}
                        </p>
                        <p className="text-xs text-slate-500 truncate max-w-md">
                          {project.scenesCount} adegan · {project.aspectRatio} · {project.topic}
                        </p>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {project.platforms.map((p) => PLATFORM_LABEL[p].replace(' Reels', '')).join(' · ')}
                    </td>
                    <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${STATUS_TEXT_COLOR[project.status]}`}>
                      {PROJECT_STATUS_LABEL[project.status]}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      {formatDuration(project.targetDurationSec)}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectProject(project)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          Tinjau
                        </button>
                        {project.status !== 'published' ? (
                          <button
                            type="button"
                            onClick={() => onDeleteProject(project)}
                            aria-label={`Hapus ${project.title}`}
                            className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

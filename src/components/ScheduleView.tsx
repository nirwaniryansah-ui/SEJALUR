import { useMemo, useState } from 'react';
import { Check, Copy, Send, Trash2 } from 'lucide-react';
import {
  PLATFORM_LABEL,
  SCHEDULE_STATUS_LABEL,
  type PublishSchedule,
  type SocialChannelStatus,
  type SocialPlatform,
  type StudioSettings,
  type VideoProject,
} from '../types/studio';
import { deleteScheduleItem, updateScheduleItem } from '../lib/studioStore';

interface ScheduleViewProps {
  ownerId: string | null;
  onRequireSignIn: () => void;
  schedules: PublishSchedule[];
  projects: VideoProject[];
  channels: SocialChannelStatus[];
  settings: StudioSettings;
  onRefreshAll: () => Promise<void>;
  onNavigateToSettings: () => void;
}

const STATUS_COLOR: Record<PublishSchedule['status'], string> = {
  pending_review: 'text-amber-700',
  scheduled: 'text-blue-700',
  needs_connection: 'text-amber-700',
  dispatched: 'text-emerald-700',
  failed: 'text-red-700',
  cancelled: 'text-slate-400',
};

export function ScheduleView({
  ownerId,
  onRequireSignIn,
  schedules,
  projects,
  channels,
  settings,
  onRefreshAll,
  onNavigateToSettings,
}: ScheduleViewProps) {
  const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatform>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const filtered = useMemo(() => {
    return schedules.filter((s) => platformFilter === 'all' || s.platform === platformFilter);
  }, [schedules, platformFilter]);

  const anyConnected =
    Boolean(settings.webhookUrl?.trim()) || channels.some((c) => c.connected);

  const handleCopyCaption = async (item: PublishSchedule) => {
    try {
      await navigator.clipboard.writeText(item.caption);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setBanner({ type: 'err', text: 'Gagal menyalin caption ke clipboard.' });
    }
  };

  const handleUpdateTime = async (item: PublishSchedule, newIso: string) => {
    if (!ownerId) return onRequireSignIn();
    try {
      await updateScheduleItem(item.id, { scheduledFor: newIso });
      await onRefreshAll();
      setBanner({ type: 'ok', text: `Jadwal ${item.projectTitle} diperbarui.` });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui jadwal.',
      });
    }
  };

  const handleDispatch = async (item: PublishSchedule) => {
    if (!ownerId) return onRequireSignIn();
    setDispatchingId(item.id);
    setBanner(null);
    const project = projects.find((p) => p.id === item.projectId);

    try {
      const resp = await fetch('/api/social/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: settings.webhookUrl || '',
          projectId: item.projectId,
          projectTitle: item.projectTitle,
          platform: item.platform,
          scheduledFor: item.scheduledFor,
          caption: item.caption,
          hashtags: project?.hashtags || '',
          audioUrl: project?.audioUrl || '',
          referenceImageUrl: project?.referenceImageUrl || '',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        const nextStatus =
          data.status === 'needs_connection' ? 'needs_connection' : 'failed';
        await updateScheduleItem(item.id, {
          status: nextStatus,
          lastError: data.error || 'Gagal mengirim jadwal.',
        });
        await onRefreshAll();
        setBanner({ type: 'err', text: data.error || 'Gagal mengirim ke webhook otomatisasi.' });
        return;
      }
      await updateScheduleItem(item.id, {
        status: 'dispatched',
        lastError: '',
      });
      await onRefreshAll();
      setBanner({
        type: 'ok',
        text: `Paket jadwal untuk ${PLATFORM_LABEL[item.platform]} berhasil dikirim ke webhook.`,
      });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengirim jadwal.',
      });
    } finally {
      setDispatchingId(null);
    }
  };

  const handleDelete = async (item: PublishSchedule) => {
    if (!ownerId) return onRequireSignIn();
    try {
      await deleteScheduleItem(item.id);
      await onRefreshAll();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus jadwal.',
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Channel readiness summary row */}
      <div className="grid grid-cols-1 md:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200">
        {channels.map((ch) => (
          <div key={ch.platform} className="p-5 flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {PLATFORM_LABEL[ch.platform]}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {ch.connected
                  ? 'API token terhubung'
                  : settings.webhookUrl
                    ? 'Siap lewat Webhook HTTPS'
                    : 'Belum terhubung ke API / Webhook'}
              </p>
            </div>
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                ch.connected || settings.webhookUrl ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {ch.connected || settings.webhookUrl ? 'Siap' : 'Perlu Atur'}
            </span>
          </div>
        ))}
      </div>

      {!anyConnected ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900">
              Hubungkan Otomatisasi Publikasi Harian
            </p>
            <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
              Untuk upload otomatis ke Instagram Reels, Facebook Reels, dan TikTok tanpa hambatan
              tinjauan aplikasi, masukkan URL Webhook HTTPS (Make.com, Zapier, atau n8n) atau atur
              token API di menu Tim AI & Kanal.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateToSettings}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Atur Koneksi Kanal
          </button>
        </div>
      ) : null}

      {banner ? (
        <div
          className={`text-xs px-4 py-2.5 rounded-lg border ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {banner.text}
        </div>
      ) : null}

      {/* Schedule Queue Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Antrean Jadwal Harian</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Slot rutin default pukul{' '}
              <span className="font-mono tabular-nums">{settings.dailyPostTime}</span> (
              {settings.timezone}).
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'instagram', label: 'Instagram' },
                { id: 'facebook', label: 'Facebook' },
                { id: 'tiktok', label: 'TikTok' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPlatformFilter(f.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  platformFilter === f.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900">Antrean jadwal masih kosong</p>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
              Setujui video dari menu Antrean Evaluasi agar otomatis masuk ke kalender posting
              harian Instagram, Facebook, dan TikTok.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-2.5 px-5">Video</th>
                  <th className="py-2.5 px-4">Platform</th>
                  <th className="py-2.5 px-4">Waktu Tayang</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-5">
                      <p className="font-medium text-slate-900">{item.projectTitle}</p>
                      <p className="text-xs text-slate-500 truncate max-w-xs">{item.caption}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {PLATFORM_LABEL[item.platform]}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <input
                        type="datetime-local"
                        disabled={item.status === 'dispatched'}
                        value={item.scheduledFor}
                        onChange={(e) => handleUpdateTime(item, e.target.value)}
                        aria-label={`Ubah jadwal ${item.projectTitle}`}
                        className="px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md disabled:bg-slate-50"
                      />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`text-xs font-medium ${STATUS_COLOR[item.status]}`}>
                        {SCHEDULE_STATUS_LABEL[item.status]}
                      </span>
                      {item.lastError ? (
                        <p className="text-[11px] text-red-600 max-w-[180px] truncate mt-0.5">
                          {item.lastError}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyCaption(item)}
                          className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          Salin
                        </button>
                        {item.status !== 'dispatched' ? (
                          <>
                            <button
                              type="button"
                              disabled={dispatchingId === item.id}
                              onClick={() => handleDispatch(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                            >
                              <Send className="w-3 h-3" />
                              Kirim
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              aria-label="Hapus jadwal"
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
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

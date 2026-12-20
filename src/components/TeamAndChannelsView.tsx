import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Save } from 'lucide-react';
import {
  PLATFORM_LABEL,
  type SocialChannelStatus,
  type SocialPlatform,
  type StudioSettings,
  type TeamAgentConfig,
} from '../types/studio';
import { saveStudioSettings, saveTeamAgent } from '../lib/studioStore';

interface TeamAndChannelsViewProps {
  ownerId: string | null;
  onRequireSignIn: () => void;
  agents: TeamAgentConfig[];
  settings: StudioSettings;
  channels: SocialChannelStatus[];
  onRefreshAll: () => Promise<void>;
}

export function TeamAndChannelsView({
  ownerId,
  onRequireSignIn,
  agents,
  settings,
  channels,
  onRefreshAll,
}: TeamAndChannelsViewProps) {
  const [draftAgents, setDraftAgents] = useState<TeamAgentConfig[]>(agents);
  const [draftSettings, setDraftSettings] = useState<StudioSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingAgentId, setSavingAgentId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setDraftAgents(agents);
  }, [agents]);

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  const toggleDefaultPlatform = (p: SocialPlatform) => {
    setDraftSettings((prev) => {
      const exists = prev.enabledPlatforms.includes(p);
      if (exists) {
        return prev.enabledPlatforms.length === 1
          ? prev
          : { ...prev, enabledPlatforms: prev.enabledPlatforms.filter((x) => x !== p) };
      }
      return { ...prev, enabledPlatforms: [...prev.enabledPlatforms, p] };
    });
  };

  const handleSaveSettings = async () => {
    if (!ownerId) return onRequireSignIn();
    setSavingSettings(true);
    setFeedback(null);
    try {
      await saveStudioSettings(ownerId, {
        dailyPostTime: draftSettings.dailyPostTime,
        timezone: draftSettings.timezone,
        defaultDurationSec: draftSettings.defaultDurationSec,
        enabledPlatforms: draftSettings.enabledPlatforms,
        instagramHandle: draftSettings.instagramHandle,
        facebookPageName: draftSettings.facebookPageName,
        tiktokHandle: draftSettings.tiktokHandle,
        webhookUrl: draftSettings.webhookUrl,
        autoQueueAfterApprove: draftSettings.autoQueueAfterApprove,
        brandVoice: draftSettings.brandVoice,
      });
      await onRefreshAll();
      setFeedback({ type: 'ok', text: 'Pengaturan jadwal harian & kanal sosial tersimpan.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveAgent = async (agent: TeamAgentConfig) => {
    if (!ownerId) return onRequireSignIn();
    setSavingAgentId(agent.id);
    setFeedback(null);
    try {
      await saveTeamAgent(ownerId, agent);
      await onRefreshAll();
      setFeedback({ type: 'ok', text: `Instruksi peran ${agent.roleTitle} berhasil diperbarui.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi peran.',
      });
    } finally {
      setSavingAgentId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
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

      {/* Social Channels & Daily Automation Settings */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Jadwal Harian & Koneksi Kanal Sosial
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur jam tayang rutin untuk Instagram Reels, Facebook Reels, dan TikTok serta
              integrasi Webhook otomatisasi.
            </p>
          </div>
          <button
            type="button"
            disabled={savingSettings}
            onClick={handleSaveSettings}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {savingSettings ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Simpan Pengaturan
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="set-time" className="text-xs font-medium text-slate-700">
              Jam Posting Rutin Harian
            </label>
            <input
              id="set-time"
              type="time"
              value={draftSettings.dailyPostTime}
              onChange={(e) =>
                setDraftSettings((prev) => ({ ...prev, dailyPostTime: e.target.value }))
              }
              className="px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="set-dur" className="text-xs font-medium text-slate-700">
              Durasi Default Video ·{' '}
              <span className="font-mono tabular-nums">{draftSettings.defaultDurationSec}s</span>
            </label>
            <input
              id="set-dur"
              type="range"
              min={60}
              max={90}
              step={5}
              value={draftSettings.defaultDurationSec}
              onChange={(e) =>
                setDraftSettings((prev) => ({
                  ...prev,
                  defaultDurationSec: Number(e.target.value),
                }))
              }
              className="w-full accent-blue-600 mt-2.5 cursor-pointer"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-medium text-slate-700">Platform Default</p>
            <div className="flex flex-wrap gap-1.5">
              {(['instagram', 'facebook', 'tiktok'] as const).map((p) => {
                const active = draftSettings.enabledPlatforms.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => toggleDefaultPlatform(p)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {PLATFORM_LABEL[p].replace(' Reels', '')}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="set-ig" className="text-xs font-medium text-slate-700">
              Akun Instagram
            </label>
            <input
              id="set-ig"
              type="text"
              maxLength={100}
              placeholder="@namastudio"
              value={draftSettings.instagramHandle || ''}
              onChange={(e) =>
                setDraftSettings((prev) => ({ ...prev, instagramHandle: e.target.value }))
              }
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="set-fb" className="text-xs font-medium text-slate-700">
              Halaman Facebook
            </label>
            <input
              id="set-fb"
              type="text"
              maxLength={120}
              placeholder="Nama Halaman Facebook"
              value={draftSettings.facebookPageName || ''}
              onChange={(e) =>
                setDraftSettings((prev) => ({ ...prev, facebookPageName: e.target.value }))
              }
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="set-tt" className="text-xs font-medium text-slate-700">
              Akun TikTok
            </label>
            <input
              id="set-tt"
              type="text"
              maxLength={100}
              placeholder="@namastudio"
              value={draftSettings.tiktokHandle || ''}
              onChange={(e) =>
                setDraftSettings((prev) => ({ ...prev, tiktokHandle: e.target.value }))
              }
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="set-webhook" className="text-xs font-medium text-slate-700">
              URL Webhook Otomatisasi HTTPS (Make.com / Zapier / n8n)
            </label>
            <input
              id="set-webhook"
              type="url"
              maxLength={500}
              placeholder="https://hook.make.com/..."
              value={draftSettings.webhookUrl || ''}
              onChange={(e) =>
                setDraftSettings((prev) => ({ ...prev, webhookUrl: e.target.value }))
              }
              className="px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="set-voice" className="text-xs font-medium text-slate-700">
              Karakter Suara & Gaya Brand
            </label>
            <input
              id="set-voice"
              type="text"
              maxLength={400}
              placeholder="Hangat, inspiratif, dekat dengan keseharian audiens Indonesia."
              value={draftSettings.brandVoice || ''}
              onChange={(e) =>
                setDraftSettings((prev) => ({ ...prev, brandVoice: e.target.value }))
              }
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        {/* Direct Server API Status Table */}
        <div className="pt-4 border-t border-slate-100 divide-y divide-slate-100">
          {channels.map((ch) => (
            <div key={ch.platform} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-800">{PLATFORM_LABEL[ch.platform]}</span>
              <span className="text-slate-500">{ch.hint}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Editable AI Team Members */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-6 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Konfigurasi 6 Peran Tim Kerja AI
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Sesuaikan instruksi kerja masing-masing peran agar gaya cerita, visual, dan sulih suara
            selalu konsisten dengan identitas brand Anda.
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {draftAgents.map((agent, idx) => (
            <div key={agent.id} className="p-6 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono tabular-nums text-xs text-slate-400">
                    0{idx + 1}
                  </span>
                  <input
                    type="text"
                    maxLength={80}
                    value={agent.displayName}
                    onChange={(e) =>
                      setDraftAgents((prev) =>
                        prev.map((a) =>
                          a.id === agent.id ? { ...a, displayName: e.target.value } : a
                        )
                      )
                    }
                    aria-label={`Nama ${agent.roleTitle}`}
                    className="px-2.5 py-1 text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-md w-36 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <span className="text-xs text-slate-500">
                    {agent.roleTitle} · {agent.modelLabel}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agent.enabled}
                      onChange={(e) =>
                        setDraftAgents((prev) =>
                          prev.map((a) =>
                            a.id === agent.id ? { ...a, enabled: e.target.checked } : a
                          )
                        )
                      }
                      className="rounded accent-blue-600"
                    />
                    Aktif
                  </label>
                  <button
                    type="button"
                    disabled={savingAgentId === agent.id}
                    onClick={() => handleSaveAgent(agent)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {savingAgentId === agent.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Save className="w-3 h-3" />
                    )}
                    Simpan
                  </button>
                </div>
              </div>

              <textarea
                rows={2}
                maxLength={2000}
                value={agent.systemPrompt}
                onChange={(e) =>
                  setDraftAgents((prev) =>
                    prev.map((a) =>
                      a.id === agent.id ? { ...a, systemPrompt: e.target.value } : a
                    )
                  )
                }
                aria-label={`Instruksi kerja ${agent.roleTitle}`}
                className="w-full px-3.5 py-2 text-xs leading-relaxed text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

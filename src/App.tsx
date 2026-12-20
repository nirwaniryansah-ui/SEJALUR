import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  CalendarClock,
  CheckSquare,
  Clapperboard,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { auth, signInWithGoogle, signOutStudio, testConnection } from './lib/firebase';
import {
  deleteProject,
  listProjects,
  listProjectScenes,
  listSchedules,
  listTeamAgents,
  loadStudioSettings,
} from './lib/studioStore';
import {
  BUILTIN_REFERENCES,
  DEFAULT_AGENTS,
  type ProjectScene,
  type PublishSchedule,
  type SocialChannelStatus,
  type StudioSettings,
  type TeamAgentConfig,
  type VideoProject,
} from './types/studio';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewView } from './components/OverviewView';
import { ProductionStudioView } from './components/ProductionStudioView';
import { ReviewQueueView } from './components/ReviewQueueView';
import { ScheduleView } from './components/ScheduleView';
import { TeamAndChannelsView } from './components/TeamAndChannelsView';

type StudioTab = 'overview' | 'production' | 'review' | 'schedule' | 'team';

const NAV_ITEMS: Array<{ id: StudioTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'production', label: 'Studio Produksi', icon: Clapperboard },
  { id: 'review', label: 'Antrean Evaluasi', icon: CheckSquare },
  { id: 'schedule', label: 'Jadwal Harian', icon: CalendarClock },
  { id: 'team', label: 'Tim AI & Kanal', icon: Users },
];

const TAB_TITLES: Record<StudioTab, string> = {
  overview: 'Ringkasan Studio',
  production: 'Studio Produksi',
  review: 'Antrean Evaluasi',
  schedule: 'Jadwal Harian',
  team: 'Tim AI & Kanal',
};

const DEFAULT_SETTINGS: StudioSettings = {
  ownerId: 'guest',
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

const SAMPLE_SCENES: ProjectScene[] = [
  {
    id: 'sample_1',
    projectId: 'sample',
    ownerId: 'guest',
    order: 1,
    title: 'Hook Pagi Hari',
    durationSec: 18,
    narration: 'Pernah merasa pagi berlalu begitu cepat sebelum pekerjaan utama bahkan dimulai?',
    subtitle: 'Pernah merasa pagi habis sebelum kerja utama dimulai?',
    cameraMotion: 'zoom_in',
    transition: 'crossfade',
    imageUrl: BUILTIN_REFERENCES[0].url,
  },
  {
    id: 'sample_2',
    projectId: 'sample',
    ownerId: 'guest',
    order: 2,
    title: 'Suasana Kota Pagi',
    durationSec: 18,
    narration: 'Sebelum layar ponsel menyala, kota selalu punya jeda tenang selama lima belas menit.',
    subtitle: 'Sebelum layar menyala, kota punya 15 menit yang tenang.',
    cameraMotion: 'pan_left',
    transition: 'crossfade',
    imageUrl: BUILTIN_REFERENCES[1].url,
  },
  {
    id: 'sample_3',
    projectId: 'sample',
    ownerId: 'guest',
    order: 3,
    title: 'Catatan Fokus Pertama',
    durationSec: 18,
    narration: 'Seduh kopi, buka buku catatan, dan tulis satu prioritas terpenting hari ini.',
    subtitle: 'Tulis satu prioritas terpenting hari ini.',
    cameraMotion: 'zoom_out',
    transition: 'crossfade',
    imageUrl: BUILTIN_REFERENCES[2].url,
  },
  {
    id: 'sample_4',
    projectId: 'sample',
    ownerId: 'guest',
    order: 4,
    title: 'Penutup Inspiratif',
    durationSec: 18,
    narration: 'Mulai langkah kecil esok pagi, dan bagikan kebiasaan terbaikmu di kolom komentar.',
    subtitle: 'Bagikan kebiasaan pagi terbaikmu di komentar.',
    cameraMotion: 'tilt_up',
    transition: 'crossfade',
    imageUrl: BUILTIN_REFERENCES[3].url,
  },
];

function StudioApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [selectedProject, setSelectedProject] = useState<VideoProject | null>(null);
  const [selectedScenes, setSelectedScenes] = useState<ProjectScene[]>([]);
  const [schedules, setSchedules] = useState<PublishSchedule[]>([]);
  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);
  const [agents, setAgents] = useState<TeamAgentConfig[]>(() =>
    DEFAULT_AGENTS.map((a) => ({ ...a, id: `default_${a.roleKey}`, ownerId: 'guest' }))
  );
  const [channels, setChannels] = useState<SocialChannelStatus[]>([
    {
      platform: 'instagram',
      connected: false,
      mode: 'not_connected',
      hint: 'Tambahkan token Meta Graph API atau Webhook HTTPS.',
    },
    {
      platform: 'facebook',
      connected: false,
      mode: 'not_connected',
      hint: 'Tambahkan token Facebook Page atau Webhook HTTPS.',
    },
    {
      platform: 'tiktok',
      connected: false,
      mode: 'not_connected',
      hint: 'Tambahkan token TikTok Content Posting API atau Webhook HTTPS.',
    },
  ]);
  const [loadingData, setLoadingData] = useState(false);
  const [authError, setAuthError] = useState('');

  // Startup Firestore connection check & auth listener
  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load real server social status
  useEffect(() => {
    fetch('/api/social/status')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.channels)) {
          setChannels(d.channels);
        }
      })
      .catch(() => {
        // Keep safe initial defaults if server unreachable
      });
  }, []);

  const refreshAll = useCallback(async () => {
    if (!user?.uid) return;
    setLoadingData(true);
    try {
      const [projList, schList, st, agList] = await Promise.all([
        listProjects(user.uid),
        listSchedules(user.uid),
        loadStudioSettings(user.uid),
        listTeamAgents(user.uid),
      ]);
      setProjects(projList);
      setSchedules(schList);
      setSettings(st);
      setAgents(agList);

      if (selectedProject) {
        const refreshed = projList.find((p) => p.id === selectedProject.id) || null;
        setSelectedProject(refreshed);
        if (refreshed) {
          const sc = await listProjectScenes(user.uid, refreshed.id);
          setSelectedScenes(sc);
        } else {
          setSelectedScenes([]);
        }
      } else if (projList.length > 0 && activeTab === 'review') {
        setSelectedProject(projList[0]);
        const sc = await listProjectScenes(user.uid, projList[0].id);
        setSelectedScenes(sc);
      }
    } catch (err) {
      console.error('Failed loading studio data:', err);
    } finally {
      setLoadingData(false);
    }
  }, [user?.uid, selectedProject?.id, activeTab]);

  useEffect(() => {
    if (authReady && user?.uid) {
      void refreshAll();
    } else if (authReady && !user) {
      setProjects([]);
      setSelectedProject(null);
      setSelectedScenes([]);
      setSchedules([]);
      setSettings(DEFAULT_SETTINGS);
      setAgents(DEFAULT_AGENTS.map((a) => ({ ...a, id: `default_${a.roleKey}`, ownerId: 'guest' })));
    }
  }, [authReady, user?.uid]);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? 'Gagal masuk dengan Google. Coba lagi.' : 'Login dibatalkan.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOutStudio();
    setActiveTab('overview');
  };

  const handleSelectProject = async (project: VideoProject) => {
    setSelectedProject(project);
    setActiveTab('review');
    if (user?.uid) {
      const sc = await listProjectScenes(user.uid, project.id);
      setSelectedScenes(sc);
    }
  };

  const handleDeleteProject = async (project: VideoProject) => {
    if (!user?.uid) return;
    await deleteProject(project.id);
    if (selectedProject?.id === project.id) {
      setSelectedProject(null);
      setSelectedScenes([]);
    }
    await refreshAll();
  };

  const handleProjectCreated = (project: VideoProject, scenes: ProjectScene[]) => {
    setProjects((prev) => [project, ...prev]);
    setSelectedProject(project);
    setSelectedScenes(scenes);
    setActiveTab('review');
  };

  const isPlatformConnected = useCallback(
    (platform: 'instagram' | 'facebook' | 'tiktok') => {
      if (settings.webhookUrl?.trim().startsWith('https://')) return true;
      return Boolean(channels.find((c) => c.platform === platform)?.connected);
    },
    [channels, settings.webhookUrl]
  );

  const existingScheduleDates = useMemo(
    () => schedules.map((s) => s.scheduledFor),
    [schedules]
  );

  const pendingReviewCount = useMemo(
    () => projects.filter((p) => p.status === 'in_review').length,
    [projects]
  );

  const navigateTo = (tab: StudioTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#111827] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-[248px] shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => navigateTo('overview')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Karsa Studio
          </button>
        </div>

        <nav className="flex-1 p-4 flex flex-col gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === 'review' && pendingReviewCount > 0 ? (
                  <span className="font-mono tabular-nums text-xs text-amber-700 font-semibold">
                    {pendingReviewCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200">
          {user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 truncate">
                  {user.displayName || 'Kreator Studio'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Keluar akun"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleSignIn}
                className="w-full px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                Masuk dengan Google
              </button>
              {authError ? <p className="text-[11px] text-red-600">{authError}</p> : null}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
                Karsa Studio
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-slate-100 text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              {user ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
                >
                  Keluar ({user.displayName || user.email})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="w-full px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
                >
                  Masuk dengan Google
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold text-slate-900 truncate whitespace-nowrap">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => navigateTo('production')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Buat Video Baru
          </button>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1320px] w-full mx-auto">
          {loadingData && projects.length === 0 && user ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Memuat data studio Anda...
            </div>
          ) : activeTab === 'overview' ? (
            <OverviewView
              isAuthenticated={Boolean(user)}
              onSignIn={handleSignIn}
              projects={projects}
              schedules={schedules}
              agents={agents}
              settings={settings}
              sampleScenes={SAMPLE_SCENES}
              onOpenNewProduction={() => navigateTo('production')}
              onSelectProject={handleSelectProject}
              onDeleteProject={handleDeleteProject}
              onNavigate={navigateTo}
            />
          ) : activeTab === 'production' ? (
            <ProductionStudioView
              ownerId={user?.uid || null}
              onRequireSignIn={handleSignIn}
              agents={agents}
              settings={settings}
              onProjectCreated={handleProjectCreated}
            />
          ) : activeTab === 'review' ? (
            <ReviewQueueView
              ownerId={user?.uid || null}
              onRequireSignIn={handleSignIn}
              projects={projects}
              selectedProject={selectedProject}
              scenes={selectedScenes}
              existingScheduleDates={existingScheduleDates}
              settings={settings}
              agents={agents}
              isPlatformConnected={isPlatformConnected}
              onSelectProject={handleSelectProject}
              onScenesChange={setSelectedScenes}
              onRefreshAll={refreshAll}
              onApprovedToSchedule={() => navigateTo('schedule')}
            />
          ) : activeTab === 'schedule' ? (
            <ScheduleView
              ownerId={user?.uid || null}
              onRequireSignIn={handleSignIn}
              schedules={schedules}
              projects={projects}
              channels={channels}
              settings={settings}
              onRefreshAll={refreshAll}
              onNavigateToSettings={() => navigateTo('team')}
            />
          ) : (
            <TeamAndChannelsView
              ownerId={user?.uid || null}
              onRequireSignIn={handleSignIn}
              agents={agents}
              settings={settings}
              channels={channels}
              onRefreshAll={refreshAll}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioApp />
    </ErrorBoundary>
  );
}

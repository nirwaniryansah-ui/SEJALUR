export type SocialPlatform = 'instagram' | 'facebook' | 'tiktok';

export type ProjectStatus =
  | 'draft'
  | 'generating'
  | 'in_review'
  | 'revision_requested'
  | 'approved'
  | 'scheduled'
  | 'published'
  | 'failed';

export type CameraMotion =
  | 'zoom_in'
  | 'zoom_out'
  | 'pan_left'
  | 'pan_right'
  | 'tilt_up'
  | 'static_focus';

export type SceneTransition = 'crossfade' | 'cut' | 'slide_up' | 'dip_black';

export type AgentRoleKey =
  | 'scriptwriter'
  | 'art_director'
  | 'storyboard_artist'
  | 'voice_director'
  | 'video_editor'
  | 'social_publisher';

export interface StudioSettings {
  ownerId: string;
  dailyPostTime: string; // "HH:MM"
  timezone: string;
  defaultDurationSec: number; // 60 - 90
  enabledPlatforms: SocialPlatform[];
  instagramHandle?: string;
  facebookPageName?: string;
  tiktokHandle?: string;
  webhookUrl?: string;
  autoQueueAfterApprove: boolean;
  brandVoice?: string;
  updatedAt?: unknown;
}

export interface VideoProject {
  id: string;
  ownerId: string;
  title: string;
  topic: string;
  targetDurationSec: number;
  aspectRatio: '9:16' | '4:5' | '16:9';
  status: ProjectStatus;
  scheduledAt?: string;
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
  evaluationNote?: string;
  scenesCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectScene {
  id: string;
  projectId: string;
  ownerId: string;
  order: number;
  durationSec: number;
  title?: string;
  narration: string;
  subtitle: string;
  visualPrompt?: string;
  cameraMotion: CameraMotion;
  transition: SceneTransition;
  imageUrl?: string;
  tone?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReviewLog {
  id: string;
  projectId: string;
  ownerId: string;
  decision: 'approved' | 'revision_requested' | 'scheduled' | 'exported';
  note: string;
  createdAt?: unknown;
}

export interface PublishSchedule {
  id: string;
  ownerId: string;
  projectId: string;
  projectTitle: string;
  platform: SocialPlatform;
  scheduledFor: string;
  status:
    | 'pending_review'
    | 'scheduled'
    | 'needs_connection'
    | 'dispatched'
    | 'failed'
    | 'cancelled';
  caption: string;
  lastError?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeamAgentConfig {
  id: string;
  ownerId: string;
  roleKey: AgentRoleKey;
  displayName: string;
  roleTitle: string;
  systemPrompt: string;
  modelLabel: string;
  enabled: boolean;
  updatedAt?: unknown;
}

export interface ReferenceAsset {
  id: string;
  label: string;
  url: string;
  mimeType: string;
  isBuiltin?: boolean;
}

export interface SocialChannelStatus {
  platform: SocialPlatform;
  connected: boolean;
  mode: 'api_token' | 'webhook_only' | 'not_connected';
  hint: string;
}

export interface PipelineProgressEvent {
  roleKey: AgentRoleKey;
  roleTitle: string;
  status: 'working' | 'done' | 'warning' | 'error';
  message: string;
}

export const BUILTIN_REFERENCES: ReferenceAsset[] = [
  {
    id: 'builtin_character',
    label: 'Karakter Utama Studio',
    url: '/src/assets/images/anim_ref_character_1797783847801.jpg',
    mimeType: 'image/jpeg',
    isBuiltin: true,
  },
  {
    id: 'builtin_cityscape',
    label: 'Latar Kota Pagi',
    url: '/src/assets/images/anim_ref_cityscape_1797783848487.jpg',
    mimeType: 'image/jpeg',
    isBuiltin: true,
  },
  {
    id: 'builtin_cafe',
    label: 'Meja Kerja & Kopi',
    url: '/src/assets/images/anim_ref_cafe_1797783847878.jpg',
    mimeType: 'image/jpeg',
    isBuiltin: true,
  },
  {
    id: 'builtin_sky',
    label: 'Langit Senja Penutup',
    url: '/src/assets/images/anim_ref_sky_1797783848291.jpg',
    mimeType: 'image/jpeg',
    isBuiltin: true,
  },
];

export const DEFAULT_AGENTS: Array<Omit<TeamAgentConfig, 'id' | 'ownerId' | 'updatedAt'>> = [
  {
    roleKey: 'scriptwriter',
    displayName: 'Raka',
    roleTitle: 'Penulis Skrip',
    modelLabel: 'Gemini Helium',
    enabled: true,
    systemPrompt:
      'Tulis naskah video animasi vertikal berbahasa Indonesia natural berdurasi 60–90 detik dengan hook kuat pada 3 detik pertama, alur bercerita yang padat dan emosional, serta CTA penutup yang mengundang interaksi.',
  },
  {
    roleKey: 'art_director',
    displayName: 'Nadia',
    roleTitle: 'Sutradara Visual',
    modelLabel: 'Gemini Helium Vision',
    enabled: true,
    systemPrompt:
      'Analisis gambar referensi pengguna untuk menjaga konsistensi desain karakter, palet warna, pencahayaan, dan gaya ilustrasi di seluruh adegan animasi.',
  },
  {
    roleKey: 'storyboard_artist',
    displayName: 'Bima',
    roleTitle: 'Seniman Storyboard',
    modelLabel: 'Kompositor Referensi',
    enabled: true,
    systemPrompt:
      'Susun pembagian framing 9:16 setiap adegan, komposisi subjek, arahan prompt animasi detail, dan petakan referensi gambar paling relevan ke setiap beat cerita.',
  },
  {
    roleKey: 'voice_director',
    displayName: 'Sari',
    roleTitle: 'Penata Suara & Dubbing',
    modelLabel: 'Gemini Flash Lite TTS',
    enabled: true,
    systemPrompt:
      'Ubah narasi menjadi sulih suara Bahasa Indonesia yang hangat, jernih, ritme pas untuk durasi 60–90 detik, lengkap dengan catatan intonasi dan mood musik latar.',
  },
  {
    roleKey: 'video_editor',
    displayName: 'Dimas',
    roleTitle: 'Editor Video & Subtitle',
    modelLabel: 'Timeline Engine',
    enabled: true,
    systemPrompt:
      'Atur durasi presisi tiap adegan agar total video berada tepat di rentang 60–90 detik, tentukan gerakan kamera (pan/zoom/tilt), transisi halus, dan subtitle pendek yang mudah dibaca di layar ponsel.',
  },
  {
    roleKey: 'social_publisher',
    displayName: 'Laras',
    roleTitle: 'Spesialis Publikasi',
    modelLabel: 'Gemini Helium',
    enabled: true,
    systemPrompt:
      'Siapkan caption menarik, hashtag relevan, serta penjadwalan harian otomatis untuk Instagram Reels, Facebook Reels, dan TikTok setelah video disetujui pengguna.',
  },
];

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  draft: 'Draf',
  generating: 'Sedang Diproduksi AI',
  in_review: 'Menunggu Evaluasi',
  revision_requested: 'Perlu Revisi',
  approved: 'Disetujui',
  scheduled: 'Terjadwal',
  published: 'Terbit',
  failed: 'Gagal',
};

export const SCHEDULE_STATUS_LABEL: Record<PublishSchedule['status'], string> = {
  pending_review: 'Menunggu Evaluasi',
  scheduled: 'Terjadwal',
  needs_connection: 'Perlu Koneksi API',
  dispatched: 'Terkirim',
  failed: 'Gagal Kirim',
  cancelled: 'Dibatalkan',
};

export const PLATFORM_LABEL: Record<SocialPlatform, string> = {
  instagram: 'Instagram Reels',
  facebook: 'Facebook Reels',
  tiktok: 'TikTok',
};

export function formatDuration(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

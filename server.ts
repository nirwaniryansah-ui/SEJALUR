import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';

const PORT = 3000;
const ROOT_DIR = process.cwd();
const MEDIA_DIR = path.join(ROOT_DIR, 'data', 'media');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SRC_ASSETS_DIR = path.join(ROOT_DIR, 'src', 'assets');

fs.mkdirSync(MEDIA_DIR, { recursive: true });

// Server-side Gemini clients (strictly honoring gemini-api SDK guidelines)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const SAFE_MEDIA_FILE_REGEX = /^[a-zA-Z0-9_\-]+\.(jpg|jpeg|png|webp|wav|webm)$/;

const MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.webm': 'video/webm',
};

const EXT_FROM_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function ensureApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return key;
}

function isSafeHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('172.') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function resolveImageAsInlinePart(url: string): Promise<{ mime_type: string; data: string } | null> {
  try {
    if (url.startsWith('data:image/')) {
      const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(url);
      if (!match) return null;
      return { mime_type: match[1], data: match[2].replace(/\s+/g, '') };
    }

    if (url.startsWith('/api/media/')) {
      const filename = url.slice('/api/media/'.length);
      if (!SAFE_MEDIA_FILE_REGEX.test(filename)) return null;
      const fullPath = path.join(MEDIA_DIR, filename);
      if (!fs.existsSync(fullPath)) return null;
      const ext = path.extname(fullPath).toLowerCase();
      const mime = MIME_MAP[ext] || 'image/jpeg';
      if (!mime.startsWith('image/')) return null;
      return { mime_type: mime, data: fs.readFileSync(fullPath).toString('base64') };
    }

    if (url.startsWith('/src/assets/')) {
      const rel = url.slice('/src/assets/'.length);
      const safeRel = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
      const fullPath = path.join(SRC_ASSETS_DIR, safeRel);
      if (!fullPath.startsWith(SRC_ASSETS_DIR) || !fs.existsSync(fullPath)) return null;
      const ext = path.extname(fullPath).toLowerCase();
      const mime = MIME_MAP[ext] || 'image/jpeg';
      if (!mime.startsWith('image/')) return null;
      return { mime_type: mime, data: fs.readFileSync(fullPath).toString('base64') };
    }
    return null;
  } catch {
    return null;
  }
}

function sendSse(res: express.Response, event: string, data: unknown) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function extractJsonObject(text: string): Record<string, unknown> {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as Record<string, unknown>;
}

async function generateVoiceWav(
  narrationText: string,
  voiceName: string,
  styleNote: string
): Promise<{ audioUrl?: string; warning?: string }> {
  const allowedVoices = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];
  const selectedVoice = allowedVoices.includes(voiceName) ? voiceName : 'Kore';
  const trimmed = narrationText.slice(0, 2400).trim();
  if (!trimmed) {
    return { warning: 'Teks narasi kosong sehingga audio belum dibuat.' };
  }

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: trimmed,
          annotations: [
            {
              type: 'speech_metadata',
              style: styleNote || 'Narator Bahasa Indonesia yang hangat, natural, jelas, tempo sedang untuk Reels dan TikTok.',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'id-ID',
            voice: selectedVoice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      return { warning: 'Model sulih suara tidak mengembalikan audio. Anda dapat mencoba ulang di panel Evaluasi.' };
    }
    const wavBuffer = Buffer.from(audio.data, 'base64');
    const filename = `vo_${crypto.randomUUID()}.wav`;
    fs.writeFileSync(path.join(MEDIA_DIR, filename), wavBuffer);
    return { audioUrl: `/api/media/${filename}` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal membuat audio TTS.';
    console.error('TTS generation error:', msg);
    return {
      warning: `Audio sulih suara belum dapat dibuat otomatis (${msg.slice(0, 140)}). Video tetap siap ditinjau dengan narasi teks dan suara cadangan browser.`,
    };
  }
}

const UploadSchema = z.object({
  dataUrl: z.string().min(20).max(12_000_000),
  filename: z.string().max(120).optional(),
});

const PipelineSchema = z.object({
  topic: z.string().min(3).max(500),
  targetDurationSec: z.number().int().min(60).max(90).default(75),
  aspectRatio: z.enum(['9:16', '4:5', '16:9']).default('9:16'),
  styleNote: z.string().max(400).optional().default(''),
  brandVoice: z.string().max(400).optional().default(''),
  voiceName: z.string().max(40).optional().default('Kore'),
  platforms: z
    .array(z.enum(['instagram', 'facebook', 'tiktok']))
    .min(1)
    .max(3)
    .default(['instagram', 'facebook', 'tiktok']),
  referenceImages: z
    .array(
      z.object({
        url: z.string().max(500),
        label: z.string().max(120).optional().default('Referensi'),
      })
    )
    .max(6)
    .default([]),
  agentPrompts: z.record(z.string(), z.string().max(2000)).optional().default({}),
  revisionNote: z.string().max(1000).optional().default(''),
  previousScriptSummary: z.string().max(3000).optional().default(''),
});

const VoiceRegenSchema = z.object({
  narration: z.string().min(5).max(3000),
  voiceName: z.string().max(40).default('Kore'),
  styleNote: z.string().max(300).optional().default(''),
});

const DispatchSchema = z.object({
  webhookUrl: z.string().max(500).optional().default(''),
  projectId: z.string().min(1).max(128),
  projectTitle: z.string().min(1).max(140),
  platform: z.enum(['instagram', 'facebook', 'tiktok']),
  scheduledFor: z.string().min(1).max(40),
  caption: z.string().max(2200),
  hashtags: z.string().max(600).optional().default(''),
  audioUrl: z.string().max(500).optional().default(''),
  referenceImageUrl: z.string().max(500).optional().default(''),
});

function getSocialStatus() {
  const igReady = Boolean(
    process.env.INSTAGRAM_ACCESS_TOKEN?.trim() && process.env.INSTAGRAM_IG_USER_ID?.trim()
  );
  const fbReady = Boolean(
    process.env.FACEBOOK_PAGE_TOKEN?.trim() && process.env.FACEBOOK_PAGE_ID?.trim()
  );
  const ttReady = Boolean(process.env.TIKTOK_ACCESS_TOKEN?.trim());

  return [
    {
      platform: 'instagram' as const,
      connected: igReady,
      mode: igReady ? ('api_token' as const) : ('not_connected' as const),
      hint: igReady
        ? 'Token Meta Graph API Instagram terpasang.'
        : 'Tambahkan INSTAGRAM_ACCESS_TOKEN & INSTAGRAM_IG_USER_ID, atau gunakan Webhook Make/Zapier.',
    },
    {
      platform: 'facebook' as const,
      connected: fbReady,
      mode: fbReady ? ('api_token' as const) : ('not_connected' as const),
      hint: fbReady
        ? 'Token Facebook Page terpasang.'
        : 'Tambahkan FACEBOOK_PAGE_TOKEN & FACEBOOK_PAGE_ID, atau gunakan Webhook Make/Zapier.',
    },
    {
      platform: 'tiktok' as const,
      connected: ttReady,
      mode: ttReady ? ('api_token' as const) : ('not_connected' as const),
      hint: ttReady
        ? 'Token TikTok Content Posting API terpasang.'
        : 'Tambahkan TIKTOK_ACCESS_TOKEN, atau gunakan Webhook Make/Zapier.',
    },
  ];
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Serve generated/uploaded media safely
  app.get('/api/media/:filename', (req, res) => {
    const filename = req.params.filename;
    if (!SAFE_MEDIA_FILE_REGEX.test(filename)) {
      res.status(400).json({ error: 'Nama file media tidak valid.' });
      return;
    }
    const fullPath = path.join(MEDIA_DIR, filename);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'File media tidak ditemukan.' });
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.setHeader('Content-Type', MIME_MAP[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    fs.createReadStream(fullPath).pipe(res);
  });

  // Upload user reference image
  app.post('/api/media/upload', (req, res) => {
    const parsed = UploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Format gambar tidak valid atau melebihi batas ukuran.' });
      return;
    }
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(
      parsed.data.dataUrl
    );
    if (!match) {
      res.status(400).json({ error: 'Hanya mendukung format gambar JPG, PNG, atau WebP.' });
      return;
    }
    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const ext = EXT_FROM_MIME[mimeType] || 'jpg';
    const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (buffer.byteLength > 8 * 1024 * 1024) {
      res.status(413).json({ error: 'Ukuran gambar maksimal 8 MB.' });
      return;
    }
    const id = `ref_${crypto.randomUUID()}`;
    const filename = `${id}.${ext}`;
    fs.writeFileSync(path.join(MEDIA_DIR, filename), buffer);
    res.json({
      id,
      url: `/api/media/${filename}`,
      mimeType,
      label: parsed.data.filename || 'Referensi Pengguna',
    });
  });

  // Honest social publishing connection status
  app.get('/api/social/status', (_req, res) => {
    res.json({
      geminiReady: Boolean(ensureApiKey()),
      channels: getSocialStatus(),
    });
  });

  // Dispatch scheduled post via verified HTTPS webhook (Make/Zapier/n8n)
  app.post('/api/social/dispatch', async (req, res) => {
    const parsed = DispatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data pengiriman jadwal tidak lengkap.' });
      return;
    }
    const { webhookUrl, projectId, projectTitle, platform, scheduledFor, caption, hashtags, audioUrl, referenceImageUrl } =
      parsed.data;

    if (!webhookUrl) {
      res.status(422).json({
        status: 'needs_connection',
        error:
          'Kanal API langsung atau URL Webhook otomatisasi (Make/Zapier/n8n) belum dikonfigurasi pada menu Tim AI & Kanal.',
      });
      return;
    }

    if (!isSafeHttpsUrl(webhookUrl)) {
      res.status(400).json({
        status: 'failed',
        error: 'URL Webhook harus menggunakan protokol HTTPS publik yang valid.',
      });
      return;
    }

    try {
      const origin = process.env.APP_URL || `http://localhost:${PORT}`;
      const upstream = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'karsa-studio',
          projectId,
          projectTitle,
          platform,
          scheduledFor,
          caption: `${caption}\n\n${hashtags}`.trim(),
          mediaReferenceUrl: referenceImageUrl.startsWith('/') ? `${origin}${referenceImageUrl}` : referenceImageUrl,
          audioUrl: audioUrl.startsWith('/') ? `${origin}${audioUrl}` : audioUrl,
          dispatchedAt: new Date().toISOString(),
        }),
      });
      if (!upstream.ok) {
        res.status(502).json({
          status: 'failed',
          error: `Webhook mengembalikan status HTTP ${upstream.status}.`,
        });
        return;
      }
      res.json({ status: 'dispatched', message: 'Paket jadwal berhasil dikirim ke webhook otomatisasi.' });
    } catch (err) {
      res.status(502).json({
        status: 'failed',
        error: err instanceof Error ? err.message : 'Gagal menghubungi endpoint webhook.',
      });
    }
  });

  // Regenerate Indonesian voiceover WAV independently
  app.post('/api/studio/regenerate-voice', async (req, res) => {
    if (!ensureApiKey()) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum tersedia. Periksa pengaturan Secrets aplikasi.',
      });
      return;
    }
    const parsed = VoiceRegenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input regenerasi suara tidak valid.' });
      return;
    }
    const result = await generateVoiceWav(
      parsed.data.narration,
      parsed.data.voiceName,
      parsed.data.styleNote
    );
    if (!result.audioUrl) {
      res.status(502).json({ error: result.warning || 'Gagal menghasilkan audio sulih suara.' });
      return;
    }
    res.json({ audioUrl: result.audioUrl });
  });

  // Autonomous Multi-Role AI Production Pipeline (SSE stream)
  app.post('/api/studio/pipeline-stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const finishError = (message: string) => {
      sendSse(res, 'pipeline_error', { error: message });
      res.end();
    };

    if (!ensureApiKey()) {
      finishError('GEMINI_API_KEY belum dikonfigurasi. Silakan periksa panel Settings > Secrets.');
      return;
    }

    const parsed = PipelineSchema.safeParse(req.body);
    if (!parsed.success) {
      finishError('Data permintaan produksi tidak valid.');
      return;
    }

    const input = parsed.data;
    const targetSec = input.targetDurationSec;
    const sceneCount = targetSec <= 65 ? 7 : targetSec <= 78 ? 8 : 9;

    // Resolve up to 3 reference images as inline multimodal parts
    const imageParts: Array<{ type: 'image'; mime_type: string; data: string }> = [];
    for (const ref of input.referenceImages.slice(0, 3)) {
      const part = await resolveImageAsInlinePart(ref.url);
      if (part) {
        imageParts.push({ type: 'image', ...part });
      }
    }

    const refListDescription =
      input.referenceImages.length > 0
        ? input.referenceImages.map((r, i) => `Ref[${i}]: "${r.label}"`).join(', ')
        : 'Tidak ada gambar referensi khusus (gunakan indeks 0).';

    const revisionClause = input.revisionNote
      ? `\nCATATAN REVISI PENGGUNA (WAJIB DITERAPKAN): ${input.revisionNote}\nRINGKASAN VERSI SEBELUMNYA:\n${input.previousScriptSummary}`
      : '';

    try {
      // ROLE 1: Penulis Skrip
      sendSse(res, 'progress', {
        roleKey: 'scriptwriter',
        roleTitle: 'Penulis Skrip',
        status: 'working',
        message: 'Menyusun hook 3 detik, alur cerita, dan naskah narasi Bahasa Indonesia...',
      });

      const scriptInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          input.agentPrompts.scriptwriter ||
          'Anda adalah penulis skrip senior untuk video animasi pendek media sosial Indonesia. Tulis Bahasa Indonesia yang alami, hangat, memikat, dan pas durasi.',
        input: [
          ...imageParts,
          {
            type: 'text',
            text: `Topik video: "${input.topic}"
Durasi target: ${targetSec} detik (tepat di antara 60-90 detik)
Jumlah adegan: ${sceneCount} adegan
Rasio video: ${input.aspectRatio}
Gaya/Catatan tambahan: ${input.styleNote || 'Animasi modern yang hangat dan sinematik'}
Karakter suara brand: ${input.brandVoice || 'Ramah, inspiratif, dekat dengan audiens Indonesia'}
Platform tujuan: ${input.platforms.join(', ')}${revisionClause}

Buat skrip video animasi dalam JSON valid. Pastikan total durasi seluruh adegan mendekati ${targetSec} detik (sekitar 140-200 kata total agar nyaman dibacakan dalam ${targetSec} detik).`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              hook: { type: 'string' },
              cta: { type: 'string' },
              scenes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    order: { type: 'integer' },
                    title: { type: 'string' },
                    durationSec: { type: 'number' },
                    narration: { type: 'string' },
                    subtitle: { type: 'string' },
                    tone: { type: 'string' },
                  },
                  required: ['order', 'title', 'durationSec', 'narration', 'subtitle', 'tone'],
                },
              },
            },
            required: ['title', 'hook', 'cta', 'scenes'],
          },
        },
        store: false,
      });

      const scriptData = extractJsonObject(scriptInteraction.output_text || '{}') as {
        title: string;
        hook: string;
        cta: string;
        scenes: Array<{
          order: number;
          title: string;
          durationSec: number;
          narration: string;
          subtitle: string;
          tone: string;
        }>;
      };

      sendSse(res, 'progress', {
        roleKey: 'scriptwriter',
        roleTitle: 'Penulis Skrip',
        status: 'done',
        message: `Naskah "${scriptData.title}" selesai (${scriptData.scenes.length} adegan).`,
      });

      // ROLE 2 & 3: Sutradara Visual & Seniman Storyboard
      sendSse(res, 'progress', {
        roleKey: 'art_director',
        roleTitle: 'Sutradara Visual',
        status: 'working',
        message: 'Menganalisis referensi gambar & merancang arahan visual konsisten...',
      });

      const visualInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `${
          input.agentPrompts.art_director ||
          'Anda adalah sutradara visual & storyboard artist film animasi pendek.'
        }\n${input.agentPrompts.storyboard_artist || ''}`,
        input: [
          ...imageParts,
          {
            type: 'text',
            text: `Berdasarkan gambar referensi yang dilampirkan (${refListDescription}) dan naskah berikut, buat arahan visual menyeluruh, mood musik latar, dan detail kamera/transisi/prompt visual untuk setiap adegan.

Naskah:
${JSON.stringify(scriptData.scenes, null, 2)}

Aturan:
- Pilih "referenceIndex" (0 sampai ${Math.max(0, input.referenceImages.length - 1)}) untuk setiap adegan agar setiap adegan memetakan referensi gambar yang paling cocok.
- Variasikan cameraMotion agar animasi terasa hidup dan tidak monoton.
- Gunakan transition yang mulus antar adegan.`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              visualDirection: { type: 'string' },
              musicMood: { type: 'string' },
              sceneDirections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    order: { type: 'integer' },
                    visualPrompt: { type: 'string' },
                    cameraMotion: {
                      type: 'string',
                      enum: ['zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'tilt_up', 'static_focus'],
                    },
                    transition: {
                      type: 'string',
                      enum: ['crossfade', 'cut', 'slide_up', 'dip_black'],
                    },
                    referenceIndex: { type: 'integer' },
                  },
                  required: ['order', 'visualPrompt', 'cameraMotion', 'transition', 'referenceIndex'],
                },
              },
            },
            required: ['visualDirection', 'musicMood', 'sceneDirections'],
          },
        },
        store: false,
      });

      const visualData = extractJsonObject(visualInteraction.output_text || '{}') as {
        visualDirection: string;
        musicMood: string;
        sceneDirections: Array<{
          order: number;
          visualPrompt: string;
          cameraMotion: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'tilt_up' | 'static_focus';
          transition: 'crossfade' | 'cut' | 'slide_up' | 'dip_black';
          referenceIndex: number;
        }>;
      };

      sendSse(res, 'progress', {
        roleKey: 'art_director',
        roleTitle: 'Sutradara Visual',
        status: 'done',
        message: 'Arahan visual, palet warna, dan komposisi kamera selesai.',
      });

      sendSse(res, 'progress', {
        roleKey: 'storyboard_artist',
        roleTitle: 'Seniman Storyboard',
        status: 'done',
        message: `${visualData.sceneDirections.length} frame storyboard terpetakan ke referensi Anda.`,
      });

      // Merge & normalize durations strictly into 60-90s window (Editor Video math)
      sendSse(res, 'progress', {
        roleKey: 'video_editor',
        roleTitle: 'Editor Video & Subtitle',
        status: 'working',
        message: `Menyelaraskan timeline agar tepat ${targetSec} detik & merapikan subtitle...`,
      });

      const rawSum = scriptData.scenes.reduce((acc, s) => acc + Math.max(3, Number(s.durationSec) || 8), 0);
      const scale = rawSum > 0 ? targetSec / rawSum : 1;

      const mergedScenes = scriptData.scenes.map((scene, idx) => {
        const dir =
          visualData.sceneDirections.find((d) => d.order === scene.order) ||
          visualData.sceneDirections[idx];
        const refIdx =
          input.referenceImages.length > 0
            ? Math.abs(dir?.referenceIndex ?? idx) % input.referenceImages.length
            : 0;
        const scaledDur = Math.max(4, Math.min(20, Math.round((Number(scene.durationSec) || 8) * scale)));
        return {
          order: idx + 1,
          title: (scene.title || `Adegan ${idx + 1}`).slice(0, 120),
          durationSec: scaledDur,
          narration: (scene.narration || '').slice(0, 1000),
          subtitle: (scene.subtitle || scene.narration || '').slice(0, 260),
          tone: (scene.tone || 'Hangat').slice(0, 80),
          visualPrompt: (dir?.visualPrompt || scriptData.title).slice(0, 1100),
          cameraMotion: dir?.cameraMotion || 'zoom_in',
          transition: dir?.transition || 'crossfade',
          imageUrl: input.referenceImages[refIdx]?.url || '',
        };
      });

      // Nudge final scene so total sits cleanly inside 60..90s
      const currentTotal = mergedScenes.reduce((sum, s) => sum + s.durationSec, 0);
      const diff = targetSec - currentTotal;
      if (mergedScenes.length > 0 && Math.abs(diff) <= 12) {
        const last = mergedScenes[mergedScenes.length - 1];
        last.durationSec = Math.max(4, Math.min(22, last.durationSec + diff));
      }

      sendSse(res, 'progress', {
        roleKey: 'video_editor',
        roleTitle: 'Editor Video & Subtitle',
        status: 'done',
        message: `Timeline siap: ${mergedScenes.reduce((s, x) => s + x.durationSec, 0)} detik (${mergedScenes.length} adegan).`,
      });

      // ROLE 4: Penata Suara & Dubbing (Gemini TTS WAV)
      sendSse(res, 'progress', {
        roleKey: 'voice_director',
        roleTitle: 'Penata Suara & Dubbing',
        status: 'working',
        message: 'Merekam sulih suara Bahasa Indonesia otomatis...',
      });

      const fullNarration = mergedScenes.map((s) => s.narration).join(' ');
      const ttsResult = await generateVoiceWav(
        fullNarration,
        input.voiceName,
        input.agentPrompts.voice_director ||
          'Narator Bahasa Indonesia yang ramah, jernih, ekspresif, cocok untuk video animasi Reels dan TikTok.'
      );

      if (ttsResult.audioUrl) {
        sendSse(res, 'progress', {
          roleKey: 'voice_director',
          roleTitle: 'Penata Suara & Dubbing',
          status: 'done',
          message: 'Sulih suara Bahasa Indonesia (.wav) berhasil direkam.',
        });
      } else {
        sendSse(res, 'progress', {
          roleKey: 'voice_director',
          roleTitle: 'Penata Suara & Dubbing',
          status: 'warning',
          message: ttsResult.warning || 'Sulih suara AI belum tersedia saat ini.',
        });
      }

      // ROLE 5: Spesialis Publikasi
      sendSse(res, 'progress', {
        roleKey: 'social_publisher',
        roleTitle: 'Spesialis Publikasi',
        status: 'working',
        message: 'Menyusun caption & hashtag untuk Instagram, Facebook, dan TikTok...',
      });

      const publishInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          input.agentPrompts.social_publisher ||
          'Anda adalah spesialis strategi media sosial Indonesia untuk Instagram Reels, Facebook Reels, dan TikTok.',
        input: `Judul video: "${scriptData.title}"
Hook: "${scriptData.hook}"
CTA: "${scriptData.cta}"
Platform: ${input.platforms.join(', ')}
Ringkasan isi: ${fullNarration.slice(0, 1200)}

Buat 1 caption kuat yang cocok untuk lintas platform (Instagram Reels, Facebook Reels, TikTok) dan 6-10 hashtag relevan berbahasa Indonesia/Inggris.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              caption: { type: 'string' },
              hashtags: { type: 'string' },
            },
            required: ['caption', 'hashtags'],
          },
        },
        store: false,
      });

      const publishData = extractJsonObject(publishInteraction.output_text || '{}') as {
        caption: string;
        hashtags: string;
      };

      sendSse(res, 'progress', {
        roleKey: 'social_publisher',
        roleTitle: 'Spesialis Publikasi',
        status: 'done',
        message: 'Caption, hashtag, dan paket siap evaluasi selesai.',
      });

      sendSse(res, 'pipeline_complete', {
        result: {
          title: (scriptData.title || input.topic).slice(0, 140),
          hook: (scriptData.hook || '').slice(0, 300),
          cta: (scriptData.cta || '').slice(0, 250),
          visualDirection: (visualData.visualDirection || '').slice(0, 1200),
          musicMood: (visualData.musicMood || 'Hangat & Inspiratif').slice(0, 100),
          voiceProfile: input.voiceName,
          audioUrl: ttsResult.audioUrl || '',
          caption: (publishData.caption || '').slice(0, 2200),
          hashtags: (publishData.hashtags || '').slice(0, 600),
          scenes: mergedScenes,
          totalDurationSec: mergedScenes.reduce((s, x) => s + x.durationSec, 0),
        },
      });
      res.end();
    } catch (err) {
      console.error('Pipeline error:', err);
      const message =
        err instanceof Error
          ? `Produksi tim AI mengalami kendala: ${err.message}`
          : 'Produksi tim AI gagal dijalankan. Silakan coba lagi.';
      finishError(message);
    }
  });

  // Mount Vite middleware in dev, or static bundle in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (fs.existsSync(DIST_DIR)) {
      app.use(express.static(DIST_DIR));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(DIST_DIR, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Karsa Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

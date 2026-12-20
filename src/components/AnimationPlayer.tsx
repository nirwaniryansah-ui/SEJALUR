import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BUILTIN_REFERENCES,
  formatDuration,
  type ProjectScene,
} from '../types/studio';

interface AnimationPlayerProps {
  title: string;
  scenes: ProjectScene[];
  audioUrl?: string;
  aspectRatio?: '9:16' | '4:5' | '16:9';
  onExportComplete?: () => void;
  compact?: boolean;
}

const CANVAS_DIMS: Record<'9:16' | '4:5' | '16:9', { w: number; h: number }> = {
  '9:16': { w: 540, h: 960 },
  '4:5': { w: 576, h: 720 },
  '16:9': { w: 960, h: 540 },
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

export function AnimationPlayer({
  title,
  scenes,
  audioUrl,
  aspectRatio = '9:16',
  onExportComplete,
  compact = false,
}: AnimationPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const imagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [muted, setMuted] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportNote, setExportNote] = useState('');
  const [loadedTick, setLoadedTick] = useState(0);

  const dims = CANVAS_DIMS[aspectRatio];

  const timeline = useMemo(() => {
    let cursor = 0;
    return scenes.map((scene) => {
      const start = cursor;
      const dur = Math.max(2, Number(scene.durationSec) || 8);
      cursor += dur;
      return { scene, start, end: cursor, duration: dur };
    });
  }, [scenes]);

  const totalDuration = useMemo(
    () => (timeline.length > 0 ? timeline[timeline.length - 1].end : 0),
    [timeline]
  );

  // Preload scene images cleanly
  useEffect(() => {
    const urls = new Set<string>();
    for (const s of scenes) {
      urls.add(s.imageUrl || BUILTIN_REFERENCES[0].url);
    }
    urls.forEach((url) => {
      if (imagesRef.current.has(url)) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        imagesRef.current.set(url, img);
        setLoadedTick((t) => t + 1);
      };
      img.src = url;
    });
  }, [scenes]);

  const activeEntry = useMemo(() => {
    if (timeline.length === 0) return null;
    return (
      timeline.find((t) => currentTime >= t.start && currentTime < t.end) ||
      timeline[timeline.length - 1]
    );
  }, [timeline, currentTime]);

  const drawFrameAt = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { w, h } = dims;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);

      if (timeline.length === 0) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Belum ada adegan animasi', w / 2, h / 2);
        return;
      }

      const idx = Math.max(
        0,
        timeline.findIndex((t) => timeSec >= t.start && timeSec < t.end)
      );
      const entry =
        timeSec >= totalDuration ? timeline[timeline.length - 1] : timeline[idx];
      const prevEntry = idx > 0 ? timeline[idx - 1] : null;
      const localT = Math.max(0, Math.min(1, (timeSec - entry.start) / entry.duration));

      const drawSceneLayer = (
        scene: ProjectScene,
        progress: number,
        alpha: number,
        slideOffsetY = 0
      ) => {
        const imgUrl = scene.imageUrl || BUILTIN_REFERENCES[0].url;
        const img = imagesRef.current.get(imgUrl);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(0, slideOffsetY);

        if (img && img.complete && img.naturalWidth > 0) {
          const imgRatio = img.naturalWidth / img.naturalHeight;
          const canvasRatio = w / h;
          let baseW = w;
          let baseH = h;
          if (imgRatio > canvasRatio) {
            baseH = h * 1.14;
            baseW = baseH * imgRatio;
          } else {
            baseW = w * 1.14;
            baseH = baseW / imgRatio;
          }

          let scale = 1.0;
          let dx = 0;
          let dy = 0;
          const ease = 0.5 - 0.5 * Math.cos(Math.PI * progress);
          switch (scene.cameraMotion) {
            case 'zoom_in':
              scale = 1.0 + 0.12 * ease;
              break;
            case 'zoom_out':
              scale = 1.13 - 0.12 * ease;
              break;
            case 'pan_left':
              scale = 1.08;
              dx = (0.5 - ease) * w * 0.09;
              break;
            case 'pan_right':
              scale = 1.08;
              dx = (ease - 0.5) * w * 0.09;
              break;
            case 'tilt_up':
              scale = 1.08;
              dy = (0.5 - ease) * h * 0.08;
              break;
            default:
              scale = 1.03 + 0.02 * ease;
          }

          const drawW = baseW * scale;
          const drawH = baseH * scale;
          const drawX = (w - drawW) / 2 + dx;
          const drawY = (h - drawH) / 2 + dy;
          ctx.drawImage(img, drawX, drawY, drawW, drawH);
        } else {
          // Graceful visual fallback gradient while loading
          const grad = ctx.createLinearGradient(0, 0, w, h);
          grad.addColorStop(0, '#1e293b');
          grad.addColorStop(1, '#334155');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
        }
        ctx.restore();
      };

      const transDur = 0.55;
      const inTransition = prevEntry && timeSec - entry.start < transDur;
      if (inTransition && prevEntry) {
        const transP = Math.max(0, Math.min(1, (timeSec - entry.start) / transDur));
        if (entry.scene.transition === 'dip_black') {
          if (transP < 0.5) {
            drawSceneLayer(prevEntry.scene, 1, 1 - transP * 2);
          } else {
            drawSceneLayer(entry.scene, localT, (transP - 0.5) * 2);
          }
        } else if (entry.scene.transition === 'slide_up') {
          drawSceneLayer(prevEntry.scene, 1, 1);
          drawSceneLayer(entry.scene, localT, 1, (1 - transP) * h * 0.25);
        } else if (entry.scene.transition === 'cut') {
          drawSceneLayer(entry.scene, localT, 1);
        } else {
          drawSceneLayer(prevEntry.scene, 1, 1);
          drawSceneLayer(entry.scene, localT, transP);
        }
      } else {
        drawSceneLayer(entry.scene, localT, 1);
      }

      // Subtle top/bottom cinematic scrims for WCAG contrast on subtitles
      const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.16);
      topGrad.addColorStop(0, 'rgba(0,0,0,0.45)');
      topGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, w, h * 0.16);

      const botGrad = ctx.createLinearGradient(0, h * 0.56, 0, h);
      botGrad.addColorStop(0, 'rgba(0,0,0,0)');
      botGrad.addColorStop(0.55, 'rgba(0,0,0,0.52)');
      botGrad.addColorStop(1, 'rgba(0,0,0,0.82)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, h * 0.56, w, h * 0.44);

      // Clean progress bar at very top of video frame
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(24, 22, w - 48, 3);
      ctx.fillStyle = '#ffffff';
      const pct = totalDuration > 0 ? Math.min(1, timeSec / totalDuration) : 0;
      ctx.fillRect(24, 22, (w - 48) * pct, 3);

      // Minimal scene caption index
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = '500 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(
        `${String(entry.scene.order).padStart(2, '0')} / ${String(timeline.length).padStart(2, '0')}`,
        24,
        46
      );

      // Burned-in Indonesian subtitle
      const subText = (entry.scene.subtitle || entry.scene.narration || '').trim();
      if (subText) {
        ctx.font = `700 ${aspectRatio === '16:9' ? 24 : 26}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        const lines = wrapCanvasText(ctx, subText, w - 72);
        const lineHeight = 35;
        const baseBottom = aspectRatio === '16:9' ? h - 54 : h - 155;
        const startY = baseBottom - (lines.length - 1) * lineHeight;

        lines.forEach((line, i) => {
          const y = startY + i * lineHeight;
          ctx.lineWidth = 6;
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.strokeText(line, w / 2, y);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(line, w / 2, y);
        });
      }

      // Optional Reels / TikTok safe zone overlay (preview only, hidden during export)
      if (showSafeZone && !isExporting && aspectRatio === '9:16') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.42)';
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(26, 86, w - 108, h - 220);
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.font = '500 11px "DM Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Area Aman Reels / TikTok', 34, 106);
        ctx.restore();
      }
    },
    [aspectRatio, dims, isExporting, showSafeZone, timeline, totalDuration]
  );

  // Re-draw when time/images/overlays change
  useEffect(() => {
    drawFrameAt(currentTime);
  }, [currentTime, drawFrameAt, loadedTick]);

  // Stop speech synthesis on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Playback loop synced to <audio> if present
  useEffect(() => {
    if (!isPlaying || isExporting) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    lastFrameTsRef.current = performance.now();
    const audioEl = audioRef.current;

    if (audioEl && audioUrl) {
      audioEl.muted = muted;
      if (Math.abs(audioEl.currentTime - currentTime) > 0.35 && currentTime < (audioEl.duration || totalDuration)) {
        audioEl.currentTime = Math.min(currentTime, audioEl.duration || currentTime);
      }
      audioEl.play().catch(() => {
        // Autoplay restriction handled gracefully
      });
    }

    const tick = (now: number) => {
      const dt = (now - lastFrameTsRef.current) / 1000;
      lastFrameTsRef.current = now;
      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= totalDuration) {
          setIsPlaying(false);
          if (audioEl) {
            audioEl.pause();
            audioEl.currentTime = 0;
          }
          return 0;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioEl) audioEl.pause();
    };
  }, [isPlaying, isExporting, audioUrl, muted, totalDuration]);

  // Sync mute state on audio element
  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);

  const handleTogglePlay = () => {
    if (totalDuration === 0) return;
    setIsPlaying((p) => !p);
  };

  const handleRestart = () => {
    setCurrentTime(0);
    if (audioRef.current) {
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(true);
  };

  const handleScrub = (val: number) => {
    const clamped = Math.max(0, Math.min(totalDuration, val));
    setCurrentTime(clamped);
    if (audioRef.current && audioUrl && isFinite(audioRef.current.duration)) {
      audioRef.current.currentTime = Math.min(clamped, audioRef.current.duration);
    }
  };

  const handleExportWebm = async () => {
    const canvas = canvasRef.current;
    if (!canvas || totalDuration === 0 || isExporting) return;

    if (typeof MediaRecorder === 'undefined') {
      setExportNote('Browser Anda belum mendukung perekaman video WebM.');
      return;
    }

    setIsPlaying(false);
    setIsExporting(true);
    setExportProgress(0);
    setExportNote('Merender video animasi...');

    try {
      const stream = canvas.captureStream(30);
      let audioCtx: AudioContext | null = null;
      let sourceNode: AudioBufferSourceNode | null = null;

      if (audioUrl) {
        try {
          const resp = await fetch(audioUrl);
          if (resp.ok) {
            const arr = await resp.arrayBuffer();
            audioCtx = new AudioContext();
            const decoded = await audioCtx.decodeAudioData(arr);
            const dest = audioCtx.createMediaStreamDestination();
            sourceNode = audioCtx.createBufferSource();
            sourceNode.buffer = decoded;
            sourceNode.connect(dest);
            dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
          }
        } catch {
          // Continue exporting video-only if audio track fails to decode
        }
      }

      const preferredMime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';

      const recorder = new MediaRecorder(
        stream,
        preferredMime ? { mimeType: preferredMime, videoBitsPerSecond: 2_500_000 } : undefined
      );
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
      });

      recorder.start(200);
      if (sourceNode) sourceNode.start(0);

      // Cap export render step speed cleanly at real-time 1x so MediaRecorder timestamps match
      const startWall = performance.now();
      await new Promise<void>((resolve) => {
        const renderLoop = () => {
          const elapsed = (performance.now() - startWall) / 1000;
          if (elapsed >= totalDuration) {
            drawFrameAt(totalDuration - 0.01);
            setExportProgress(100);
            resolve();
            return;
          }
          drawFrameAt(elapsed);
          setExportProgress(Math.round((elapsed / totalDuration) * 100));
          requestAnimationFrame(renderLoop);
        };
        requestAnimationFrame(renderLoop);
      });

      recorder.stop();
      if (sourceNode) {
        try {
          sourceNode.stop();
        } catch {
          // ignore
        }
      }
      await donePromise;
      if (audioCtx) {
        await audioCtx.close().catch(() => undefined);
      }

      const blob = new Blob(chunks, { type: 'video/webm' });
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'video-animasi';
      a.download = `${safeName}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 10_000);
      setExportNote('File video .webm berhasil diunduh dan siap diunggah.');
      onExportComplete?.();
    } catch (err) {
      setExportNote(
        err instanceof Error ? `Gagal mengekspor video: ${err.message}` : 'Gagal mengekspor video.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {audioUrl ? <audio ref={audioRef} src={audioUrl} preload="metadata" /> : null}

      <div
        className={`relative mx-auto w-full overflow-hidden rounded-xl bg-slate-900 border border-slate-200 ${
          aspectRatio === '9:16'
            ? compact
              ? 'max-w-[260px] aspect-[9/16]'
              : 'max-w-[320px] aspect-[9/16]'
            : aspectRatio === '4:5'
              ? 'max-w-[340px] aspect-[4/5]'
              : 'w-full aspect-video'
        }`}
      >
        <canvas
          ref={canvasRef}
          width={dims.w}
          height={dims.h}
          className="w-full h-full block cursor-pointer"
          onClick={handleTogglePlay}
        />

        {!isPlaying && !isExporting && totalDuration > 0 ? (
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label="Putar pratinjau animasi"
            className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-white/90 text-slate-900 flex items-center justify-center shadow-lg hover:bg-white transition-transform hover:scale-105 cursor-pointer"
          >
            <Play className="w-6 h-6 ml-0.5" />
          </button>
        ) : null}

        {isExporting ? (
          <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center p-6 text-center text-white">
            <p className="text-sm font-medium">Merender video .webm</p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-semibold">{exportProgress}%</p>
            <div className="mt-4 w-full max-w-[180px] h-1.5 bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-500 transition-all"
                style={{ width: `${exportProgress}%` }}
              />
            </div>
            <p className="mt-3 text-xs text-slate-300">Mohon biarkan tab ini tetap terbuka.</p>
          </div>
        ) : null}
      </div>

      {/* Transport controls */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <span className="font-mono tabular-nums text-xs text-slate-500 w-10">
            {formatDuration(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(1, totalDuration)}
            step={0.1}
            value={Math.min(currentTime, totalDuration)}
            onChange={(e) => handleScrub(Number(e.target.value))}
            aria-label="Posisi timeline video"
            className="flex-1 accent-blue-600 h-1.5 cursor-pointer"
          />
          <span className="font-mono tabular-nums text-xs text-slate-500 w-10 text-right">
            {formatDuration(totalDuration)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={isExporting || totalDuration === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Jeda' : 'Putar'}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              disabled={isExporting || totalDuration === 0}
              aria-label="Ulang dari awal"
              className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Nyalakan suara' : 'Bisukan suara'}
              className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            {aspectRatio === '9:16' ? (
              <button
                type="button"
                onClick={() => setShowSafeZone((s) => !s)}
                aria-label="Tampilkan panduan area aman"
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  showSafeZone
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" />
                Area Aman
              </button>
            ) : null}
          </div>

          {!compact ? (
            <button
              type="button"
              onClick={handleExportWebm}
              disabled={isExporting || totalDuration === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor .webm
            </button>
          ) : null}
        </div>

        {activeEntry ? (
          <p className="text-xs text-slate-500">
            Adegan {activeEntry.scene.order}: {activeEntry.scene.title || 'Tanpa Judul'} ·{' '}
            {activeEntry.duration} detik · {audioUrl ? 'Sulih suara AI aktif' : 'Pratinjau visual & subtitle'}
          </p>
        ) : null}

        {exportNote ? <p className="text-xs text-slate-600">{exportNote}</p> : null}
      </div>
    </div>
  );
}

import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { spawn, spawnSync } from 'child_process';
import JSZip from 'jszip';
import { GlobalFonts, createCanvas } from '@napi-rs/canvas';
import { createServer as createViteServer } from 'vite';
import {
  ENGINE,
  RGB,
  ResolvedTheme,
  StyleName,
  THEMES,
  WaveformConfig,
  buildExportConfigJson,
  cleanStem,
  createDefaultConfig,
  getTierSpec,
  hueColor,
  mix,
  parseSize,
  resolveTheme,
  styleParams,
} from './src/shared/waveformConfig.ts';
import { demoSamples } from './src/shared/waveformDsp.ts';
import { createRenderContext } from './src/shared/waveformRenderer.ts';

const PORT = Number(process.env.PORT || 3000);
const WORK_ROOT = path.join(os.tmpdir(), 'waveform-gif-studio');
const UPLOADS_DIR = path.join(WORK_ROOT, 'uploads');
const JOBS_DIR = path.join(WORK_ROOT, 'jobs');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(JOBS_DIR, { recursive: true });

for (const [fontPath, family] of [
  ['/usr/share/fonts/truetype/noto/NotoNaskhArabic-Bold.ttf', 'Noto Naskh Arabic'],
  ['/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf', 'Noto Sans'],
] as const) {
  if (fs.existsSync(fontPath)) {
    try {
      GlobalFonts.registerFromPath(fontPath, family);
    } catch {
      // ignore optional font load errors
    }
  }
}

interface UploadRecord {
  id: string;
  originalName: string;
  filePath: string;
  wavPath: string;
  duration: number;
  createdAt: number;
}

interface RenderedFileInfo {
  name: string;
  url: string;
  sizeBytes: number;
  format: 'gif' | 'mov';
  style: StyleName;
  theme: string;
  transparent: boolean;
  frames: number;
  duration: number;
}

interface RenderJob {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error';
  progress: number;
  currentStep: string;
  files: RenderedFileInfo[];
  zipName?: string;
  zipUrl?: string;
  error?: string;
  createdAt: number;
}

const uploads = new Map<string, UploadRecord>();
const jobs = new Map<string, RenderJob>();

// Periodic cleanup of temporary artifacts older than 2 hours
setInterval(() => {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [id, rec] of uploads.entries()) {
    if (rec.createdAt < cutoff) {
      uploads.delete(id);
      fs.rmSync(path.dirname(rec.filePath), { recursive: true, force: true });
    }
  }
  for (const [id, job] of jobs.entries()) {
    if (job.createdAt < cutoff) {
      jobs.delete(id);
      fs.rmSync(path.join(JOBS_DIR, id), { recursive: true, force: true });
    }
  }
}, 15 * 60 * 1000).unref();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const id = crypto.randomBytes(8).toString('hex');
    const dir = path.join(UPLOADS_DIR, id);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').slice(0, 12) || '.bin';
    cb(null, `source${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
});

function probeAudioDuration(filePath: string): number {
  const res = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf-8' }
  );
  const val = parseFloat((res.stdout || '').trim());
  return Number.isFinite(val) && val > 0 ? val : 0;
}

function runFfmpegSimple(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (c) => {
      stderr += c.toString('utf-8');
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim().split('\n').pop() || 'ffmpeg failed'));
    });
  });
}

function decodePcmAudioAsync(filePath: string, sr: number, start: number, seconds: number): Promise<Int16Array> {
  const args = ['-v', 'error', '-nostdin', '-threads', '0'];
  if (start > 0) args.push('-ss', String(start));
  args.push('-i', filePath);
  if (seconds > 0) args.push('-t', String(seconds));
  args.push('-vn', '-ac', '1', '-ar', String(sr), '-f', 's16le', '-');

  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let stderr = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
      totalBytes += chunk.length;
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code !== 0) {
        const errText = stderr.trim().split('\n').pop() || 'unknown error';
        if (errText.includes('does not contain any stream') || errText.includes('Error opening output')) {
          reject(new Error('این فایل هیچ ترک صوتی ندارد.'));
        } else {
          reject(new Error(`خطای ffmpeg در خواندن فایل: ${errText}`));
        }
        return;
      }
      const usable = totalBytes - (totalBytes % 2);
      if (usable < Math.floor(sr / 10) * 2) {
        reject(new Error('صدایی در این بازه زمانی یافت نشد.'));
        return;
      }
      const totalSamples = usable / 2;
      const samples = new Int16Array(totalSamples);
      let sampleIdx = 0;
      let carry: number | null = null;
      for (let ci = 0; ci < chunks.length; ci++) {
        const chunk = chunks[ci];
        let pos = 0;
        if (carry !== null && chunk.length > 0) {
          const lo = carry;
          const hi = chunk[0];
          const val = (hi << 8) | lo;
          samples[sampleIdx++] = val >= 32768 ? val - 65536 : val;
          carry = null;
          pos = 1;
        }
        while (pos + 1 < chunk.length && sampleIdx < totalSamples) {
          samples[sampleIdx++] = chunk.readInt16LE(pos);
          pos += 2;
        }
        if (pos < chunk.length && sampleIdx < totalSamples) {
          carry = chunk[pos];
        }
      }
      chunks.length = 0;
      resolve(samples);
    });
  });
}

function makePalettePng(th: ResolvedTheme, transparent: boolean, rainbow: boolean, outPath: string) {
  const bg = th.bg;
  const main = th.main;
  const specs: Array<[RGB, RGB, number]> = transparent
    ? [
        [main, th.accent, 3],
        [main, th.dim, 2],
        [main, th.glow, 1],
        [main, th.text, 1],
        [main, th.prog, 1],
      ]
    : [
        [bg, main, 3],
        [bg, th.accent, 2],
        [bg, th.dim, 1.5],
        [main, th.accent, 3],
        [bg, th.bg2 || bg, 1],
        [bg, th.glow, 1],
        [bg, th.text, 1],
        [bg, th.prog, 1],
      ];
  const size = transparent ? 255 : 256;
  const extra: RGB[] = rainbow ? Array.from({ length: 72 }, (_, i) => hueColor(i / 71.0)) : [];
  const budget = size - extra.length;
  const totalW = specs.reduce((acc, s) => acc + s[2], 0);
  const cols: RGB[] = [];
  for (const [a, b, w] of specs) {
    const n = Math.max(2, Math.floor((budget * w) / totalW));
    for (let i = 0; i < n; i++) {
      cols.push(mix(a, b, i / (n - 1)));
    }
  }
  const finalCols = cols.slice(0, budget).concat(extra).slice(0, size);
  const pad = transparent ? main : bg;
  while (finalCols.length < 256) finalCols.push(pad);

  const palCanvas = createCanvas(16, 16);
  const pctx = palCanvas.getContext('2d');
  const imgData = pctx.createImageData(16, 16);
  for (let i = 0; i < 256; i++) {
    const [r, g, b] = finalCols[i];
    const a = transparent && i === 255 ? 0 : 255;
    imgData.data[i * 4] = r;
    imgData.data[i * 4 + 1] = g;
    imgData.data[i * 4 + 2] = b;
    imgData.data[i * 4 + 3] = a;
  }
  pctx.putImageData(imgData, 0, 0);
  fs.writeFileSync(outPath, palCanvas.toBuffer('image/png'));
}

async function runFfmpegFramePipe(
  args: string[],
  nframes: number,
  renderFrameRgba: (k: number) => Buffer,
  onProgress: (k: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf-8');
    });
    proc.on('error', (err) => reject(err));

    let closedEarly = false;
    proc.stdin.on('error', () => {
      closedEarly = true;
    });

    (async () => {
      try {
        const reportEvery = Math.max(1, Math.floor(nframes / 100));
        for (let k = 0; k < nframes; k++) {
          if (closedEarly) break;
          const raw = renderFrameRgba(k);
          const ok = proc.stdin.write(raw);
          if (!ok) {
            await new Promise<void>((res) => proc.stdin.once('drain', () => res()));
          } else if (k % 240 === 0) {
            await new Promise<void>((res) => setImmediate(() => res()));
          }
          if (k % reportEvery === 0 || k === nframes - 1) onProgress(k + 1);
        }
        proc.stdin.end();
      } catch (err) {
        proc.kill();
        reject(err);
      }
    })();

    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        const lastLine = stderr.trim().split('\n').pop() || 'ffmpeg failed';
        reject(new Error(`خطا در خروجی ffmpeg: ${lastLine}`));
      }
    });
  });
}

async function executeRenderJob(
  job: RenderJob,
  cfg: WaveformConfig,
  uploadRec: UploadRecord | null
) {
  try {
    job.status = 'running';
    job.progress = 2;
    job.currentStep = 'در حال آماده‌سازی صدا...';
    const jobDir = path.join(JOBS_DIR, job.id);
    const filesDir = path.join(jobDir, 'files');
    const tmpDir = path.join(jobDir, 'tmp');
    fs.mkdirSync(filesDir, { recursive: true });
    fs.mkdirSync(tmpDir, { recursive: true });

    const precision = cfg.analysis.precision || 'auto';
    const start = Math.max(0, Number(cfg.start) || 0);
    const seconds = Math.max(0, Number(cfg.seconds) || 0);
    const estDur =
      seconds > 0
        ? seconds
        : uploadRec?.duration
        ? Math.max(0, uploadRec.duration - start)
        : 4.0;
    const tier = getTierSpec(precision, estDur);
    const sr = tier.sr;

    let samples: Int16Array;
    let displayName: string;
    let srcPath: string | null = null;

    if (uploadRec) {
      if (uploadRec.duration > 0 && start >= uploadRec.duration) {
        throw new Error('زمان شروع (start) از کل مدت فایل بیشتر است.');
      }
      samples = await decodePcmAudioAsync(uploadRec.filePath, sr, start, seconds);
      displayName = uploadRec.originalName.replace(/\.[^/.]+$/, '');
      srcPath = uploadRec.filePath;
    } else {
      const demoDur = seconds > 0 ? Math.min(12, seconds) : 4.0;
      samples = demoSamples(sr, demoDur);
      displayName = 'demo';
    }
    job.progress = 5;

    const stem = cleanStem(displayName);
    const styles: StyleName[] = cfg.styles.length ? cfg.styles : [cfg.style];
    const themes: string[] = cfg.themes.length ? cfg.themes : [cfg.theme];
    const formats: Array<'gif' | 'mov'> = cfg.format === 'both' ? ['gif', 'mov'] : [cfg.format];
    const variants: boolean[] =
      cfg.transparent === 'both' ? [false, true] : [Boolean(cfg.transparent)];

    let pattern = cfg.output.name || '{name}_{style}';
    if (themes.length > 1 && !pattern.includes('{theme}')) {
      pattern += '_{theme}';
    }

    interface Task {
      style: StyleName;
      themeName: string;
      fmt: 'gif' | 'mov';
      transparent: boolean;
      targetName: string;
      targetPath: string;
    }

    const allThemePool = Object.keys(THEMES);
    const tasks: Task[] = [];
    for (const style of styles) {
      for (let themeName of themes) {
        if (themeName === 'random') {
          themeName = allThemePool[Math.floor(Math.random() * allThemePool.length)];
        }
        const core = pattern
          .replace(/\{name\}/g, stem)
          .replace(/\{style\}/g, style)
          .replace(/\{theme\}/g, themeName)
          .replace(/[^\w\-.]+/g, '_');
        for (const fmt of formats) {
          for (const tr of variants) {
            const targetName = `${core}${tr ? '_transparent' : ''}.${fmt}`;
            tasks.push({
              style,
              themeName,
              fmt,
              transparent: tr,
              targetName,
              targetPath: path.join(filesDir, targetName),
            });
          }
        }
      }
    }

    const analysisCache = new Map<string, any>();
    const [W, H] = parseSize(cfg.size);

    for (let tIdx = 0; tIdx < tasks.length; tIdx++) {
      const task = tasks[tIdx];
      job.currentStep = `رندر ${task.targetName} (${tIdx + 1} از ${tasks.length})`;

      const effectiveCfg: WaveformConfig = { ...cfg };
      let delayCs = 4;
      if (task.fmt === 'gif') {
        delayCs = Math.max(2, Math.round(100.0 / Math.max(2, Math.min(60, cfg.fps))));
        effectiveCfg.fps = 100.0 / delayCs;
      }

      const ctxState = createRenderContext(
        samples,
        sr,
        task.style,
        effectiveCfg,
        task.themeName,
        displayName,
        task.transparent,
        analysisCache
      );

      if (ctxState.nframes > 240000) {
        throw new Error(`تعداد فریم‌ها (${ctxState.nframes}) بسیار زیاد است؛ مدت زمان (seconds) یا fps را کمتر کنید.`);
      }

      const hiCanvas = createCanvas(ctxState.w, ctxState.h);
      const hiCtx = hiCanvas.getContext('2d');
      const outCanvas = ctxState.SS > 1 ? createCanvas(W, H) : hiCanvas;
      const outCtx = ctxState.SS > 1 ? outCanvas.getContext('2d') : hiCtx;

      const renderFrameRgba = (k: number): Buffer => {
        ctxState.drawFrame(hiCtx, k);
        if (ctxState.SS > 1) {
          outCtx.clearRect(0, 0, W, H);
          outCtx.drawImage(hiCanvas, 0, 0, W, H);
        }
        const imgData = outCtx.getImageData(0, 0, W, H);
        return Buffer.from(imgData.data.buffer, imgData.data.byteOffset, imgData.data.byteLength);
      };

      const onFrameProg = (doneFrames: number) => {
        const taskShare = 1 / tasks.length;
        const pct = Math.min(
          99,
          Math.max(5, Math.round(5 + (tIdx * taskShare + (doneFrames / ctxState.nframes) * taskShare) * 94))
        );
        job.progress = pct;
      };

      if (task.fmt === 'gif') {
        const palPath = path.join(tmpDir, `pal_${tIdx}.png`);
        const vis = styleParams(effectiveCfg, task.style).vis;
        const rainbow = vis.color_mode === 'rainbow';
        makePalettePng(ctxState.th, task.transparent, rainbow, palPath);
        const filt =
          '[0:v][1:v]paletteuse=dither=none' + (task.transparent ? ':alpha_threshold=128' : '');
        const ffArgs = [
          '-v',
          'error',
          '-nostdin',
          '-threads',
          '0',
          '-y',
          '-f',
          'rawvideo',
          '-pix_fmt',
          'rgba',
          '-s',
          `${W}x${H}`,
          '-framerate',
          (100.0 / delayCs).toFixed(6),
          '-i',
          '-',
          '-i',
          palPath,
          '-filter_complex',
          filt,
          '-loop',
          String(Math.max(0, Math.round(cfg.loop))),
          '-f',
          'gif',
          task.targetPath,
        ];
        await runFfmpegFramePipe(ffArgs, ctxState.nframes, renderFrameRgba, onFrameProg);
      } else {
        const repeat = Math.max(1, Math.min(50, Math.round(cfg.mov.repeat || 1)));
        const firstPath = repeat > 1 ? `${task.targetPath}.once.mov` : task.targetPath;
        const withAudio =
          Boolean(srcPath) &&
          (cfg.mov.audio === true || (cfg.mov.audio === 'solid' && !task.transparent));

        const ffArgs = [
          '-v',
          'error',
          '-nostdin',
          '-threads',
          '0',
          '-y',
          '-f',
          'rawvideo',
          '-pix_fmt',
          'rgba',
          '-s',
          `${W}x${H}`,
          '-framerate',
          ctxState.fps.toFixed(6),
          '-i',
          '-',
        ];
        if (withAudio && srcPath) {
          if (start > 0) ffArgs.push('-ss', String(start));
          ffArgs.push('-t', ctxState.dur.toFixed(3), '-i', srcPath);
        }
        if (task.transparent) {
          if (cfg.mov.codec === 'prores') {
            ffArgs.push('-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-vendor', 'apl0');
          } else if (cfg.mov.codec === 'png') {
            ffArgs.push('-c:v', 'png', '-pix_fmt', 'rgba');
          } else {
            ffArgs.push('-c:v', 'qtrle', '-pix_fmt', 'argb');
          }
        } else {
          ffArgs.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'veryfast');
        }
        ffArgs.push('-map', '0:v:0');
        if (withAudio) {
          ffArgs.push('-map', '1:a:0?', '-c:a', 'aac', '-b:a', '192k', '-shortest');
        }
        ffArgs.push(firstPath);
        await runFfmpegFramePipe(ffArgs, ctxState.nframes, renderFrameRgba, onFrameProg);

        if (repeat > 1) {
          const repRes = spawnSync(
            'ffmpeg',
            [
              '-v',
              'error',
              '-nostdin',
              '-y',
              '-stream_loop',
              String(repeat - 1),
              '-i',
              firstPath,
              '-c',
              'copy',
              task.targetPath,
            ],
            { encoding: 'utf-8' }
          );
          fs.rmSync(firstPath, { force: true });
          if (repRes.status !== 0) {
            throw new Error(`خطا در تکرار ویدیو: ${repRes.stderr || 'unknown'}`);
          }
        }
      }

      const stat = fs.statSync(task.targetPath);
      job.files.push({
        name: task.targetName,
        url: `/api/jobs/${job.id}/file/${encodeURIComponent(task.targetName)}`,
        sizeBytes: stat.size,
        format: task.fmt,
        style: task.style,
        theme: task.themeName,
        transparent: task.transparent,
        frames: ctxState.nframes,
        duration: ctxState.dur,
      });
    }

    if (job.files.length > 1) {
      job.currentStep = 'ساخت فایل فشرده ZIP...';
      const zip = new JSZip();
      for (const f of job.files) {
        zip.file(f.name, fs.createReadStream(path.join(filesDir, f.name)));
      }
      const zipName = `${stem}_waveforms.zip`;
      const zipOutPath = path.join(jobDir, zipName);
      await new Promise<void>((resolve, reject) => {
        zip
          .generateNodeStream({ type: 'nodebuffer', streamFiles: true })
          .pipe(fs.createWriteStream(zipOutPath))
          .on('finish', () => resolve())
          .on('error', (err) => reject(err));
      });
      job.zipName = zipName;
      job.zipUrl = `/api/jobs/${job.id}/zip`;
    }

    job.progress = 100;
    job.status = 'done';
    job.currentStep = 'تکمیل شد';
  } catch (err: any) {
    job.status = 'error';
    job.error = err?.message || 'خطا در پردازش خروجی';
    job.currentStep = 'خطا';
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const singleUpload = upload.single('media');

  app.post('/api/probe', (req, res) => {
    singleUpload(req, res, async (uploadErr: any) => {
      if (uploadErr) {
        const msg =
          uploadErr?.code === 'LIMIT_FILE_SIZE'
            ? 'حجم فایل بیشتر از حد مجاز (۲ گیگابایت) است.'
            : uploadErr?.message || 'خطا در دریافت فایل';
        res.status(400).json({ error: msg });
        return;
      }
      try {
        if (!req.file) {
          res.status(400).json({ error: 'فایلی ارسال نشد.' });
          return;
        }
        const id = path.basename(path.dirname(req.file.path));
        const originalName = req.file.originalname || 'media';
        const duration = probeAudioDuration(req.file.path);
        const wavPath = path.join(path.dirname(req.file.path), 'preview.wav');
        const previewSr = duration > 2400 ? 12000 : duration > 600 ? 16000 : 32000;

        try {
          await runFfmpegSimple([
            '-v',
            'error',
            '-nostdin',
            '-threads',
            '0',
            '-y',
            '-i',
            req.file.path,
            '-vn',
            '-ac',
            '1',
            '-ar',
            String(previewSr),
            '-f',
            'wav',
            wavPath,
          ]);
        } catch {
          fs.rmSync(path.dirname(req.file.path), { recursive: true, force: true });
          res.status(400).json({ error: 'این فایل ترک صوتی قابل استخراج ندارد یا فرمت آن پشتیبانی نمی‌شود.' });
          return;
        }

        if (!fs.existsSync(wavPath)) {
          fs.rmSync(path.dirname(req.file.path), { recursive: true, force: true });
          res.status(400).json({ error: 'این فایل ترک صوتی قابل استخراج ندارد یا فرمت آن پشتیبانی نمی‌شود.' });
          return;
        }

        const rec: UploadRecord = {
          id,
          originalName,
          filePath: req.file.path,
          wavPath,
          duration,
          createdAt: Date.now(),
        };
        uploads.set(id, rec);

        res.json({
          uploadId: id,
          filename: originalName,
          duration,
          audioUrl: `/api/upload/${id}/audio`,
        });
      } catch (err: any) {
        res.status(500).json({ error: err?.message || 'خطا در بررسی فایل' });
      }
    });
  });

  app.get('/api/upload/:id/audio', (req, res) => {
    const rec = uploads.get(req.params.id);
    if (!rec || !fs.existsSync(rec.wavPath)) {
      res.status(404).json({ error: 'فایل پیدا نشد.' });
      return;
    }
    res.setHeader('Content-Type', 'audio/wav');
    res.sendFile(rec.wavPath);
  });

  app.post('/api/render', (req, res) => {
    const { uploadId, config } = req.body || {};
    let uploadRec: UploadRecord | null = null;
    if (uploadId) {
      uploadRec = uploads.get(uploadId) || null;
      if (!uploadRec) {
        res.status(404).json({ error: 'فایل آپلودشده منقضی شده یا وجود ندارد. لطفاً دوباره آپلود کنید.' });
        return;
      }
    }
    const def = createDefaultConfig();
    const c = config || {};
    const mergedCfg: WaveformConfig = {
      ...def,
      ...c,
      colors: { ...def.colors, ...(c.colors || {}) },
      layout: { ...def.layout, ...(c.layout || {}) },
      analysis: { ...def.analysis, ...(c.analysis || {}) },
      fence: { ...def.fence, ...(c.fence || {}) },
      radial: { ...def.radial, ...(c.radial || {}) },
      siri: { ...def.siri, ...(c.siri || {}) },
      area: { ...def.area, ...(c.area || {}) },
      bars: { ...def.bars, ...(c.bars || {}) },
      scroll: { ...def.scroll, ...(c.scroll || {}) },
      scope: { ...def.scope, ...(c.scope || {}) },
      mov: { ...def.mov, ...(c.mov || {}) },
      progress_bar: { ...def.progress_bar, ...(c.progress_bar || {}) },
      text: { ...def.text, ...(c.text || {}) },
      output: { ...def.output, ...(c.output || {}) },
    };
    const jobId = crypto.randomBytes(8).toString('hex');
    const job: RenderJob = {
      id: jobId,
      status: 'queued',
      progress: 0,
      currentStep: 'در صف پردازش...',
      files: [],
      createdAt: Date.now(),
    };
    jobs.set(jobId, job);
    void executeRenderJob(job, mergedCfg, uploadRec);
    res.json({ jobId });
  });

  app.get('/api/jobs/:jobId', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'درخواست رندر یافت نشد.' });
      return;
    }
    res.json(job);
  });

  app.get('/api/jobs/:jobId/file/:filename', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).end();
      return;
    }
    const safeName = path.basename(req.params.filename);
    const full = path.join(JOBS_DIR, job.id, 'files', safeName);
    if (!fs.existsSync(full)) {
      res.status(404).end();
      return;
    }
    res.download(full, safeName);
  });

  app.get('/api/jobs/:jobId/zip', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job || !job.zipName) {
      res.status(404).end();
      return;
    }
    const full = path.join(JOBS_DIR, job.id, job.zipName);
    if (!fs.existsSync(full)) {
      res.status(404).end();
      return;
    }
    res.download(full, job.zipName);
  });

  app.get('/api/source/python', (_req, res) => {
    const pyPath = path.join(process.cwd(), 'waveform_gif.py');
    if (!fs.existsSync(pyPath)) {
      res.status(404).end();
      return;
    }
    res.download(pyPath, 'waveform_gif.py');
  });

  app.post('/api/github-bundle', async (req, res) => {
    try {
      const { config } = req.body || {};
      const zip = new JSZip();
      const rootDir = process.cwd();

      const includeFiles = [
        'waveform_gif.py',
        'README.md',
        'package.json',
        'tsconfig.json',
        'vite.config.ts',
        'server.ts',
        'index.html',
        '.gitignore',
        '.npmrc',
        '.env.example',
        'metadata.json',
        'public/waveform_gif.py',
      ];
      for (const rel of includeFiles) {
        const p = path.join(rootDir, rel);
        if (fs.existsSync(p)) {
          zip.file(rel, fs.readFileSync(p));
        }
      }

      const addDir = (dirRel: string) => {
        const abs = path.join(rootDir, dirRel);
        if (!fs.existsSync(abs)) return;
        for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
          const entryRel = path.join(dirRel, entry.name);
          if (entry.isDirectory()) {
            addDir(entryRel);
          } else {
            zip.file(entryRel, fs.readFileSync(path.join(rootDir, entryRel)));
          }
        }
      };
      addDir('src');
      addDir('public/guide-gifs');
      addDir('.github');

      if (config) {
        zip.file('config.json', JSON.stringify(buildExportConfigJson(config), null, 2));
      }

      const buf = await zip.generateAsync({ type: 'nodebuffer' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="waveform-gif-studio-github.zip"');
      res.send(buf);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'خطا در ساخت بسته گیت‌هاب' });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const mod = await vite.transformRequest('/@vite/client');
        if (!mod) return next();
        const patched = mod.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled in AI Studio preview */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Waveform GIF Studio listening on http://0.0.0.0:${PORT}`);
  });
  httpServer.requestTimeout = 0;
  httpServer.headersTimeout = 0;
  httpServer.keepAliveTimeout = 65000;
}

startServer();

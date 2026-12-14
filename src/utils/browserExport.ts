import JSZip from 'jszip';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import {
  StyleName,
  THEMES,
  WaveformConfig,
  cleanStem,
  parseSize,
} from '../shared/waveformConfig.ts';
import { Lang } from '../shared/i18n.ts';
import { PrecomputedDsp, buildDspCacheKey } from '../shared/waveformDsp.ts';
import { createRenderContext } from '../shared/waveformRenderer.ts';
import { computeDspParallel } from './parallelDsp.ts';
import { buildQuicktimeMovBlob } from './quicktimeMov.ts';
import type { RenderWorkerChunkRequest, RenderWorkerChunkResponse } from '../workers/renderWorker.ts';

export interface BrowserRenderedFile {
  name: string;
  url: string;
  previewUrl?: string;
  sizeBytes: number;
  format: 'gif' | 'mov';
  style: string;
  theme: string;
  transparent: boolean;
  frames: number;
  duration: number;
}

export interface BrowserRenderResult {
  files: BrowserRenderedFile[];
  zipName?: string;
  zipUrl?: string;
  note?: string;
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        reject(new Error('PNG frame encoding failed'));
        return;
      }
      const buf = await blob.arrayBuffer();
      resolve(new Uint8Array(buf));
    }, 'image/png');
  });
}

async function renderFramesParallelPool(
  nframes: number,
  samples: Int16Array,
  sampleRate: number,
  style: StyleName,
  config: WaveformConfig,
  themeName: string,
  displayName: string,
  transparent: boolean,
  format: 'gif' | 'mov',
  precomputed: PrecomputedDsp,
  sharedPalette: number[][] | undefined,
  onProgress: (doneFrames: number) => void
): Promise<Uint8Array[]> {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  const poolSize = Math.min(6, Math.max(2, cores), Math.ceil(nframes / 24));
  const perChunk = Math.ceil(nframes / poolSize);

  return new Promise<Uint8Array[]>((resolve, reject) => {
    const workers: Worker[] = [];
    const doneByChunk = new Int32Array(poolSize);
    const frameChunks = new Array<Uint8Array[]>(poolSize);
    let finishedChunks = 0;
    let settled = false;
    const reqId = Date.now();

    const cleanup = () => {
      for (const w of workers) {
        try {
          w.terminate();
        } catch {
          // ignore
        }
      }
      workers.length = 0;
    };

    const emitProg = () => {
      let totalDone = 0;
      for (let i = 0; i < poolSize; i++) totalDone += doneByChunk[i];
      onProgress(totalDone);
    };

    for (let c = 0; c < poolSize; c++) {
      const startFrame = c * perChunk;
      const endFrame = Math.min(nframes, startFrame + perChunk);
      const worker = new Worker(new URL('../workers/renderWorker.ts', import.meta.url), {
        type: 'module',
      });
      workers.push(worker);

      worker.onmessage = (ev: MessageEvent<RenderWorkerChunkResponse>) => {
        if (settled) return;
        const msg = ev.data;
        if (msg.type === 'progress') {
          doneByChunk[msg.chunkIdx] = msg.doneFrames || 0;
          emitProg();
          return;
        }
        if (msg.type === 'chunkDone' && msg.frames) {
          doneByChunk[msg.chunkIdx] = endFrame - startFrame;
          frameChunks[msg.chunkIdx] = msg.frames;
          finishedChunks++;
          emitProg();
          if (finishedChunks === poolSize) {
            settled = true;
            cleanup();
            const merged: Uint8Array[] = [];
            for (let ci = 0; ci < poolSize; ci++) {
              for (const f of frameChunks[ci]) merged.push(f);
            }
            resolve(merged);
          }
          return;
        }
        if (msg.type === 'error') {
          settled = true;
          cleanup();
          reject(new Error(msg.error || 'Worker pool failed'));
        }
      };

      worker.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Render worker unavailable'));
      };

      const req: RenderWorkerChunkRequest = {
        requestId: reqId,
        chunkIdx: c,
        startFrame,
        endFrame,
        samples,
        sampleRate,
        style,
        config,
        themeName,
        displayName,
        transparent,
        format,
        precomputed,
        sharedPalette,
      };
      worker.postMessage(req);
    }
  });
}

export async function renderInBrowserStatic(
  samples: Int16Array,
  sampleRate: number,
  mediaName: string,
  config: WaveformConfig,
  isDemo: boolean,
  lang: Lang,
  onProgress: (pct: number, step: string) => void
): Promise<BrowserRenderResult> {
  const displayName = isDemo ? 'demo' : mediaName.replace(/\.[^/.]+$/, '');
  const stem = cleanStem(displayName);
  const styles: StyleName[] = config.styles.length ? config.styles : [config.style];
  const themes: string[] = config.themes.length ? config.themes : [config.theme];
  const formats: Array<'gif' | 'mov'> =
    config.format === 'both' ? ['gif', 'mov'] : [config.format];
  const variants: boolean[] =
    config.transparent === 'both' ? [false, true] : [Boolean(config.transparent)];

  let pattern = config.output.name || '{name}_{style}';
  if (themes.length > 1 && !pattern.includes('{theme}')) {
    pattern += '_{theme}';
  }

  const [W, H] = parseSize(config.size);
  const precomputedCache = new Map<string, PrecomputedDsp>();
  const allThemePool = Object.keys(THEMES);

  interface Task {
    style: StyleName;
    themeName: string;
    format: 'gif' | 'mov';
    transparent: boolean;
    targetName: string;
  }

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
          tasks.push({
            style,
            themeName,
            format: fmt,
            transparent: tr,
            targetName: `${core}${tr ? '_transparent' : ''}.${fmt}`,
          });
        }
      }
    }
  }

  const renderedFiles: BrowserRenderedFile[] = [];
  const rawBlobs: Array<{ name: string; blob: Blob }> = [];
  const needZip = tasks.length > 1;
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 1 : 1;
  const canUseRenderPool =
    typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined' && cores > 1;

  for (let tIdx = 0; tIdx < tasks.length; tIdx++) {
    const task = tasks[tIdx];
    const effectiveCfg: WaveformConfig = { ...config };
    let delayCs = 4;
    if (task.format === 'gif') {
      delayCs = Math.max(2, Math.round(100.0 / Math.max(2, Math.min(60, config.fps))));
      effectiveCfg.fps = 100.0 / delayCs;
    } else {
      effectiveCfg.fps = Math.max(2, Math.min(60, config.fps));
    }

    const dspKey = buildDspCacheKey(stem, task.style, effectiveCfg, W);
    let precomputed = precomputedCache.get(dspKey);
    if (!precomputed) {
      onProgress(
        Math.min(94, Math.round((tIdx / tasks.length) * 90)),
        `${task.targetName} (DSP)`
      );
      precomputed = await computeDspParallel(
        samples,
        sampleRate,
        task.style,
        effectiveCfg,
        W,
        dspKey,
        Date.now() + tIdx,
        () => {}
      );
      precomputedCache.set(dspKey, precomputed);
    }

    const rctx = createRenderContext(
      samples,
      sampleRate,
      task.style,
      effectiveCfg,
      task.themeName,
      displayName,
      task.transparent,
      undefined,
      precomputed
    );

    const frameCap = task.format === 'mov' ? 36000 : 60000;
    if (rctx.nframes > frameCap) {
      throw new Error(
        lang === 'fa'
          ? `تعداد فریم‌ها (${rctx.nframes}) از سقف مجاز مرورگر (${frameCap} فریم) بیشتر است؛ مدت برش (seconds) یا fps را کمی کاهش دهید یا از سرور Node.js/FFmpeg استفاده کنید.`
          : `Frame count (${rctx.nframes}) exceeds browser limit (${frameCap}); reduce clip length or fps, or use the Node.js/FFmpeg server.`
      );
    }

    const hiCanvas = document.createElement('canvas');
    hiCanvas.width = rctx.w;
    hiCanvas.height = rctx.h;
    const hiCtx = hiCanvas.getContext('2d', { willReadFrequently: true });
    if (!hiCtx) throw new Error('Canvas 2D context unavailable');

    const outCanvas = rctx.SS > 1 ? document.createElement('canvas') : hiCanvas;
    if (rctx.SS > 1) {
      outCanvas.width = W;
      outCanvas.height = H;
    }
    const outCtx = rctx.SS > 1 ? outCanvas.getContext('2d', { willReadFrequently: true }) : hiCtx;
    if (!outCtx) throw new Error('Output Canvas 2D context unavailable');

    const updateTaskProgress = (doneFrames: number) => {
      const share = 1 / tasks.length;
      const pct = Math.min(95, Math.round((tIdx * share + (doneFrames / rctx.nframes) * share) * 93));
      onProgress(pct, `${task.targetName} (${tIdx + 1}/${tasks.length})`);
    };

    const usePoolForTask = canUseRenderPool && !effectiveCfg.text.enabled && rctx.nframes >= 24;

    if (task.format === 'gif') {
      const sampleFrames = Array.from(
        new Set([
          0,
          Math.floor(rctx.nframes * 0.25),
          Math.floor(rctx.nframes * 0.5),
          Math.floor(rctx.nframes * 0.75),
        ])
      ).filter((idx) => idx >= 0 && idx < rctx.nframes);

      const frameByteLen = W * H * 4;
      const sampleBuf = new Uint8Array(sampleFrames.length * frameByteLen);
      for (let si = 0; si < sampleFrames.length; si++) {
        rctx.drawFrame(hiCtx, sampleFrames[si]);
        if (rctx.SS > 1) {
          outCtx.clearRect(0, 0, W, H);
          outCtx.drawImage(hiCanvas, 0, 0, W, H);
        }
        const img = outCtx.getImageData(0, 0, W, H);
        const src = new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength);
        if (task.transparent) {
          for (let i = 0; i < src.length; i += 4) {
            src[i + 3] = src[i + 3] < 128 ? 0 : 255;
          }
        }
        sampleBuf.set(src, si * frameByteLen);
      }

      let sharedPalette: any;
      let transparentIndex = 0;
      if (task.transparent) {
        const pal = quantize(sampleBuf, 255, { format: 'rgba4444', oneBitAlpha: true });
        const hasTrans = pal.some((c: any) => (c[3] ?? 255) === 0);
        if (!hasTrans) {
          pal.push([0, 0, 0, 0]);
        }
        transparentIndex = pal.findIndex((c: any) => (c[3] ?? 255) === 0);
        sharedPalette = pal;
      } else {
        sharedPalette = quantize(sampleBuf, 256, { format: 'rgb565' });
      }

      const gif = GIFEncoder();
      const delayMs = delayCs * 10;
      const repeat = Math.max(0, Math.round(config.loop));

      let indexedFrames: Uint8Array[] | null = null;
      if (usePoolForTask) {
        try {
          indexedFrames = await renderFramesParallelPool(
            rctx.nframes,
            samples,
            sampleRate,
            task.style,
            effectiveCfg,
            task.themeName,
            displayName,
            task.transparent,
            'gif',
            precomputed,
            sharedPalette,
            updateTaskProgress
          );
        } catch {
          indexedFrames = null;
        }
      }

      if (indexedFrames) {
        for (let k = 0; k < indexedFrames.length; k++) {
          gif.writeFrame(indexedFrames[k], W, H, {
            palette: k === 0 ? sharedPalette : null,
            delay: delayMs,
            repeat: k === 0 ? repeat : -1,
            transparent: task.transparent,
            transparentIndex,
            dispose: task.transparent ? 2 : -1,
          });
        }
        indexedFrames.length = 0;
      } else {
        for (let k = 0; k < rctx.nframes; k++) {
          rctx.drawFrame(hiCtx, k);
          if (rctx.SS > 1) {
            outCtx.clearRect(0, 0, W, H);
            outCtx.drawImage(hiCanvas, 0, 0, W, H);
          }
          const img = outCtx.getImageData(0, 0, W, H);
          const rgba = new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength);

          if (task.transparent) {
            for (let i = 0; i < rgba.length; i += 4) {
              rgba[i + 3] = rgba[i + 3] < 128 ? 0 : 255;
            }
          }

          const index = applyPalette(
            rgba,
            sharedPalette,
            task.transparent ? 'rgba4444' : 'rgb565'
          );

          gif.writeFrame(index, W, H, {
            palette: k === 0 ? sharedPalette : null,
            delay: delayMs,
            repeat: k === 0 ? repeat : -1,
            transparent: task.transparent,
            transparentIndex,
            dispose: task.transparent ? 2 : -1,
          });

          if (k % 24 === 0 || k === rctx.nframes - 1) {
            updateTaskProgress(k + 1);
            await new Promise((res) => setTimeout(res, 0));
          }
        }
      }

      gif.finish();
      const gifView = gif.bytes();
      const exactCopy = new Uint8Array(gifView.byteLength);
      exactCopy.set(gifView);
      const blob = new Blob([exactCopy], { type: 'image/gif' });
      const url = URL.createObjectURL(blob);

      if (needZip) rawBlobs.push({ name: task.targetName, blob });
      renderedFiles.push({
        name: task.targetName,
        url,
        sizeBytes: blob.size,
        format: 'gif',
        style: task.style,
        theme: task.themeName,
        transparent: task.transparent,
        frames: rctx.nframes,
        duration: rctx.dur,
      });
    } else {
      let pngFrames: Uint8Array[] | null = null;
      if (usePoolForTask) {
        try {
          pngFrames = await renderFramesParallelPool(
            rctx.nframes,
            samples,
            sampleRate,
            task.style,
            effectiveCfg,
            task.themeName,
            displayName,
            task.transparent,
            'mov',
            precomputed,
            undefined,
            updateTaskProgress
          );
        } catch {
          pngFrames = null;
        }
      }

      if (!pngFrames) {
        pngFrames = [];
        for (let k = 0; k < rctx.nframes; k++) {
          rctx.drawFrame(hiCtx, k);
          if (rctx.SS > 1) {
            outCtx.clearRect(0, 0, W, H);
            outCtx.drawImage(hiCanvas, 0, 0, W, H);
          }
          const pngBytes = await canvasToPngBytes(outCanvas);
          pngFrames.push(pngBytes);

          if (k % 24 === 0 || k === rctx.nframes - 1) {
            updateTaskProgress(k + 1);
            await new Promise((res) => setTimeout(res, 0));
          }
        }
      }

      const withAudio =
        config.mov.audio === true || (config.mov.audio === 'solid' && !task.transparent);
      const repeatCount = Math.max(1, Math.min(50, Math.round(config.mov.repeat || 1)));
      const { blob: movBlob, sizeBytes } = buildQuicktimeMovBlob({
        width: W,
        height: H,
        fps: rctx.fps,
        transparent: task.transparent,
        pngFrames,
        audioSamples: withAudio ? samples : null,
        audioSampleRate: sampleRate,
        repeat: repeatCount,
      });
      const movUrl = URL.createObjectURL(movBlob);

      const midPng = pngFrames[Math.min(pngFrames.length - 1, Math.floor(pngFrames.length / 2))];
      const previewUrl = URL.createObjectURL(
        new Blob([new Uint8Array(midPng.buffer as ArrayBuffer, midPng.byteOffset, midPng.byteLength)], {
          type: 'image/png',
        })
      );
      pngFrames.length = 0;

      if (needZip) rawBlobs.push({ name: task.targetName, blob: movBlob });
      renderedFiles.push({
        name: task.targetName,
        url: movUrl,
        previewUrl,
        sizeBytes,
        format: 'mov',
        style: task.style,
        theme: task.themeName,
        transparent: task.transparent,
        frames: rctx.nframes * repeatCount,
        duration: rctx.dur * repeatCount,
      });
    }
  }

  let zipName: string | undefined;
  let zipUrl: string | undefined;
  if (rawBlobs.length > 1) {
    onProgress(97, 'ZIP...');
    const zip = new JSZip();
    for (const item of rawBlobs) {
      zip.file(item.name, item.blob);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    zipName = `${stem}_waveforms.zip`;
    zipUrl = URL.createObjectURL(zipBlob);
  }

  onProgress(100, lang === 'fa' ? 'تکمیل شد' : 'Done');
  return {
    files: renderedFiles,
    zipName,
    zipUrl,
    note:
      config.format !== 'gif'
        ? lang === 'fa'
          ? 'فایل‌های .mov در نسخه مرورگر با کدک استاندارد QuickTime PNG (بدون افت کیفیت و با پشتیبانی کامل از کانال آلفای شفاف و صدای اصلی) ساخته شدند و مستقیماً در نرم‌افزارهای تدوین و پلیرهایی مثل VLC و QuickTime قابل استفاده هستند.'
          : '.mov files in browser mode are built using lossless QuickTime PNG (with 32-bit RGBA alpha transparency and PCM audio) ready for Premiere, DaVinci, CapCut, VLC, and QuickTime.'
        : undefined,
  };
}

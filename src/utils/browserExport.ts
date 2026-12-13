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
import { createRenderContext } from '../shared/waveformRenderer.ts';
import { buildQuicktimeMov } from './quicktimeMov.ts';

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
  const analysisCache = new Map<string, any>();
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
  const rawBuffers: Array<{ name: string; bytes: Uint8Array }> = [];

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

    const rctx = createRenderContext(
      samples,
      sampleRate,
      task.style,
      effectiveCfg,
      task.themeName,
      displayName,
      task.transparent,
      analysisCache
    );

    const frameCap = task.format === 'mov' ? 4500 : 10000;
    if (rctx.nframes > frameCap) {
      throw new Error(
        lang === 'fa'
          ? `تعداد فریم‌ها (${rctx.nframes}) برای پردازش مستقیم مرورگر زیاد است؛ بخش برش (seconds) را کوتاه‌تر (مثلاً ۳۰ تا ۶۰ ثانیه) تنظیم کنید.`
          : `Frame count (${rctx.nframes}) is too large for in-browser rendering; set clip length (seconds) to 30–60s.`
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

        if (k % 3 === 0 || k === rctx.nframes - 1) {
          const share = 1 / tasks.length;
          const pct = Math.min(96, Math.round((tIdx * share + ((k + 1) / rctx.nframes) * share) * 94));
          onProgress(pct, `${task.targetName} (${tIdx + 1}/${tasks.length})`);
          await new Promise((res) => setTimeout(res, 0));
        }
      }

      gif.finish();
      const exactBytes = gif.bytes().slice();
      const blob = new Blob([exactBytes], { type: 'image/gif' });
      const url = URL.createObjectURL(blob);

      rawBuffers.push({ name: task.targetName, bytes: exactBytes });
      renderedFiles.push({
        name: task.targetName,
        url,
        sizeBytes: exactBytes.byteLength,
        format: 'gif',
        style: task.style,
        theme: task.themeName,
        transparent: task.transparent,
        frames: rctx.nframes,
        duration: rctx.dur,
      });
    } else {
      // Pure TypeScript QuickTime (.mov) PNG-in-MOV + 16-bit PCM ('sowt') audio muxer
      const pngFrames: Uint8Array[] = [];
      for (let k = 0; k < rctx.nframes; k++) {
        rctx.drawFrame(hiCtx, k);
        if (rctx.SS > 1) {
          outCtx.clearRect(0, 0, W, H);
          outCtx.drawImage(hiCanvas, 0, 0, W, H);
        }
        const pngBytes = await canvasToPngBytes(outCanvas);
        pngFrames.push(pngBytes);

        if (k % 2 === 0 || k === rctx.nframes - 1) {
          const share = 1 / tasks.length;
          const pct = Math.min(95, Math.round((tIdx * share + ((k + 1) / rctx.nframes) * share) * 92));
          onProgress(pct, `${task.targetName} (${tIdx + 1}/${tasks.length})`);
          await new Promise((res) => setTimeout(res, 0));
        }
      }

      const withAudio =
        config.mov.audio === true || (config.mov.audio === 'solid' && !task.transparent);
      const repeatCount = Math.max(1, Math.min(50, Math.round(config.mov.repeat || 1)));
      const movRaw = buildQuicktimeMov({
        width: W,
        height: H,
        fps: rctx.fps,
        transparent: task.transparent,
        pngFrames,
        audioSamples: withAudio ? samples : null,
        audioSampleRate: sampleRate,
        repeat: repeatCount,
      });
      const movBytes = movRaw.slice();
      const movBlob = new Blob([movBytes], { type: 'video/quicktime' });
      const movUrl = URL.createObjectURL(movBlob);

      // Middle frame preview image for browsers that don't natively preview QuickTime PNG codec in <video>
      const midPng = pngFrames[Math.min(pngFrames.length - 1, Math.floor(pngFrames.length / 2))];
      const previewUrl = URL.createObjectURL(new Blob([midPng.slice()], { type: 'image/png' }));

      rawBuffers.push({ name: task.targetName, bytes: movBytes });
      renderedFiles.push({
        name: task.targetName,
        url: movUrl,
        previewUrl,
        sizeBytes: movBytes.byteLength,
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
  if (rawBuffers.length > 1) {
    onProgress(97, 'ZIP...');
    const zip = new JSZip();
    for (const item of rawBuffers) {
      zip.file(item.name, item.bytes);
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

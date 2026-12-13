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

export interface BrowserRenderedFile {
  name: string;
  url: string;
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
      for (const tr of variants) {
        tasks.push({
          style,
          themeName,
          transparent: tr,
          targetName: `${core}${tr ? '_transparent' : ''}.gif`,
        });
      }
    }
  }

  const renderedFiles: BrowserRenderedFile[] = [];
  const rawBuffers: Array<{ name: string; bytes: Uint8Array }> = [];

  for (let tIdx = 0; tIdx < tasks.length; tIdx++) {
    const task = tasks[tIdx];
    const delayCs = Math.max(2, Math.round(100.0 / Math.max(2, Math.min(60, config.fps))));
    const effectiveCfg: WaveformConfig = { ...config, fps: 100.0 / delayCs };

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

    if (rctx.nframes > 10000) {
      throw new Error(
        lang === 'fa'
          ? `تعداد فریم‌ها (${rctx.nframes}) برای پردازش مرورگر زیاد است؛ در حالت استاتیک بخش برش (seconds) را مثلاً روی ۶۰ یا ۱۲۰ ثانیه تنظیم کنید.`
          : `Frame count (${rctx.nframes}) is too large for in-browser GIF export; set clip length (seconds) to e.g. 60–120s.`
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

    // Sample 4 frames across the clip to build a stable global palette (avoids missing colors on quiet intro frames)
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
        const pct = Math.min(99, Math.round((tIdx * share + ((k + 1) / rctx.nframes) * share) * 95));
        onProgress(pct, `${task.targetName} (${tIdx + 1}/${tasks.length})`);
        await new Promise((res) => setTimeout(res, 0));
      }
    }

    gif.finish();
    const raw = gif.bytes();
    const exactBytes = raw.slice();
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
          ? 'در نسخه استاتیک GitHub Pages خروجی استاندارد GIF (عادی و شفاف) مستقیماً در مرورگر ساخته می‌شود. برای رندر فایل MOV با صدای اصلی، از سرور Node.js/FFmpeg یا اسکریپت پایتون استفاده کنید.'
          : 'In static GitHub Pages mode, standard solid & transparent GIFs are rendered directly in your browser. For MOV video with muxed audio, run the Node.js/FFmpeg server or Python CLI script.'
        : undefined,
  };
}

import { ENGINE, StyleName, WaveformConfig, clamp, styleParams } from '../shared/waveformConfig.ts';
import { PrecomputedDsp, computeDspForStyle, finalizeSpectrumLevels } from '../shared/waveformDsp.ts';
import type { DspWorkerRequest, DspWorkerResponse } from '../workers/dspWorker.ts';

export async function computeDspParallel(
  samples: Int16Array,
  sampleRate: number,
  style: StyleName,
  config: WaveformConfig,
  W: number,
  cacheKey: string,
  requestId: number,
  onProgress: (pct: number) => void,
  onCancelRegister?: (cancelFn: () => void) => void
): Promise<PrecomputedDsp> {
  const eng = ENGINE[style];
  const { vis, an } = styleParams(config, style);
  const fps = clamp(config.fps, 2, 60);
  const nframes = Math.max(2, Math.floor((samples.length / sampleRate) * fps));
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;

  const isSpectrumEngine = eng === 'fence' || eng === 'radial' || eng === 'area';
  const poolSize =
    isSpectrumEngine && nframes >= 120 && cores > 1
      ? Math.min(6, Math.max(2, cores - 1), Math.ceil(nframes / 60))
      : 1;

  if (typeof Worker === 'undefined') {
    return computeDspForStyle(samples, sampleRate, style, config, W, onProgress);
  }

  if (!isSpectrumEngine || poolSize === 1) {
    return new Promise<PrecomputedDsp>((resolve, reject) => {
      const worker = new Worker(new URL('../workers/dspWorker.ts', import.meta.url), {
        type: 'module',
      });
      let settled = false;
      onCancelRegister?.(() => {
        if (!settled) {
          settled = true;
          worker.terminate();
          reject(new Error('cancelled'));
        }
      });

      worker.onmessage = (ev: MessageEvent<DspWorkerResponse>) => {
        if (settled) return;
        const data = ev.data;
        if (data.type === 'progress') {
          onProgress(data.progress);
          return;
        }
        settled = true;
        worker.terminate();
        if (data.type === 'done' && data.result) {
          onProgress(100);
          resolve(data.result);
        } else {
          reject(new Error(data.error || 'DSP error'));
        }
      };

      worker.onerror = () => {
        if (settled) return;
        settled = true;
        worker.terminate();
        try {
          resolve(computeDspForStyle(samples, sampleRate, style, config, W, onProgress));
        } catch (err) {
          reject(err);
        }
      };

      const req: DspWorkerRequest = {
        mode: 'full',
        requestId,
        cacheKey,
        samples,
        sampleRate,
        style,
        config,
        W,
      };
      worker.postMessage(req);
    });
  }

  const rawN = eng === 'radial' ? Math.max(8, Math.round(vis.count)) : eng === 'area' ? Math.max(8, Math.round(vis.count)) : Math.max(4, Math.round(vis.count));
  const n = eng === 'radial' && vis.mirror ? Math.ceil(rawN / 2) : rawN;

  return new Promise<PrecomputedDsp>((resolve, reject) => {
    const workers: Worker[] = [];
    const progressByChunk = new Float64Array(poolSize);
    const chunks = new Array<Float32Array>(poolSize);
    let completed = 0;
    let settled = false;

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

    onCancelRegister?.(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('cancelled'));
      }
    });

    const emitAggregatedProgress = () => {
      let sum = 0;
      for (let i = 0; i < poolSize; i++) sum += progressByChunk[i];
      onProgress(Math.min(85, Math.round((sum / poolSize) * 0.85)));
    };

    const perChunk = Math.ceil(nframes / poolSize);

    for (let c = 0; c < poolSize; c++) {
      const startFrame = c * perChunk;
      const endFrame = Math.min(nframes, startFrame + perChunk);
      const worker = new Worker(new URL('../workers/dspWorker.ts', import.meta.url), {
        type: 'module',
      });
      workers.push(worker);

      worker.onmessage = (ev: MessageEvent<DspWorkerResponse>) => {
        if (settled) return;
        const data = ev.data;
        if (data.type === 'progress' && data.chunkIdx !== undefined) {
          progressByChunk[data.chunkIdx] = data.progress;
          emitAggregatedProgress();
          return;
        }
        if (data.type === 'chunkDone' && data.flatChunk && data.chunkIdx !== undefined) {
          progressByChunk[data.chunkIdx] = 100;
          chunks[data.chunkIdx] = data.flatChunk;
          completed++;
          emitAggregatedProgress();
          if (completed === poolSize) {
            settled = true;
            cleanup();
            try {
              const raw: Float32Array[] = new Array(nframes);
              let cursor = 0;
              for (let ci = 0; ci < poolSize; ci++) {
                const flat = chunks[ci];
                const rowsInChunk = Math.floor(flat.length / n);
                for (let r = 0; r < rowsInChunk && cursor < nframes; r++) {
                  raw[cursor++] = flat.subarray(r * n, (r + 1) * n);
                }
              }
              const levels = finalizeSpectrumLevels(raw, fps, an, n, (pct) => onProgress(pct));
              resolve({ levels });
            } catch (err) {
              reject(err);
            }
          }
          return;
        }
        if (data.type === 'error') {
          settled = true;
          cleanup();
          reject(new Error(data.error || 'Parallel DSP error'));
        }
      };

      worker.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          resolve(computeDspForStyle(samples, sampleRate, style, config, W, onProgress));
        } catch (err) {
          reject(err);
        }
      };

      const msg: DspWorkerRequest = {
        mode: 'rawChunk',
        requestId,
        chunkIdx: c,
        startFrame,
        endFrame,
        nframes,
        fps,
        samples,
        sampleRate,
        an,
        n,
      };
      worker.postMessage(msg);
    }
  });
}

import { AnalysisConfig, StyleName, WaveformConfig, getTierSpec } from '../shared/waveformConfig.ts';
import { PrecomputedDsp, computeDspForStyle, computeSpectrumRawChunk } from '../shared/waveformDsp.ts';

export type DspWorkerRequest =
  | {
      mode?: 'full';
      requestId: number;
      cacheKey: string;
      samples: Int16Array;
      sampleRate: number;
      style: StyleName;
      config: WaveformConfig;
      W: number;
    }
  | {
      mode: 'rawChunk';
      requestId: number;
      chunkIdx: number;
      startFrame: number;
      endFrame: number;
      nframes: number;
      fps: number;
      samples: Int16Array;
      sampleRate: number;
      an: AnalysisConfig;
      n: number;
    };

export interface DspWorkerResponse {
  type: 'progress' | 'done' | 'chunkDone' | 'error';
  requestId: number;
  cacheKey?: string;
  chunkIdx?: number;
  startFrame?: number;
  progress: number;
  result?: PrecomputedDsp;
  flatChunk?: Float32Array;
  error?: string;
}

self.onmessage = (e: MessageEvent<DspWorkerRequest>) => {
  const req = e.data;
  if (req.mode === 'rawChunk') {
    let lastReported = -1;
    try {
      const dur = req.nframes / req.fps;
      const tier = getTierSpec(req.an.precision, dur);
      const flat = computeSpectrumRawChunk(
        req.samples,
        req.sampleRate,
        req.startFrame,
        req.endFrame,
        req.nframes,
        req.fps,
        req.an,
        req.n,
        tier,
        (pct) => {
          const clamped = Math.max(0, Math.min(99, Math.round(pct)));
          if (clamped >= lastReported + 3) {
            lastReported = clamped;
            const progMsg: DspWorkerResponse = {
              type: 'progress',
              requestId: req.requestId,
              chunkIdx: req.chunkIdx,
              progress: clamped,
            };
            self.postMessage(progMsg);
          }
        }
      );
      const msg: DspWorkerResponse = {
        type: 'chunkDone',
        requestId: req.requestId,
        chunkIdx: req.chunkIdx,
        startFrame: req.startFrame,
        progress: 100,
        flatChunk: flat,
      };
      (self as any).postMessage(msg, [flat.buffer]);
    } catch (err: any) {
      const errMsg: DspWorkerResponse = {
        type: 'error',
        requestId: req.requestId,
        chunkIdx: req.chunkIdx,
        progress: 0,
        error: err?.message || 'DSP chunk error',
      };
      self.postMessage(errMsg);
    }
    return;
  }

  const { requestId, cacheKey, samples, sampleRate, style, config, W } = req;
  let lastReported = -1;
  try {
    const result = computeDspForStyle(samples, sampleRate, style, config, W, (pct) => {
      const clamped = Math.max(0, Math.min(99, Math.round(pct)));
      if (clamped >= lastReported + 1) {
        lastReported = clamped;
        const progMsg: DspWorkerResponse = {
          type: 'progress',
          requestId,
          cacheKey,
          progress: clamped,
        };
        self.postMessage(progMsg);
      }
    });
    const doneMsg: DspWorkerResponse = {
      type: 'done',
      requestId,
      cacheKey,
      progress: 100,
      result,
    };
    self.postMessage(doneMsg);
  } catch (err: any) {
    const errMsg: DspWorkerResponse = {
      type: 'error',
      requestId,
      cacheKey,
      progress: 0,
      error: err?.message || 'DSP computation error',
    };
    self.postMessage(errMsg);
  }
};

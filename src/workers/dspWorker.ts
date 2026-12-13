import { StyleName, WaveformConfig } from '../shared/waveformConfig.ts';
import { PrecomputedDsp, computeDspForStyle } from '../shared/waveformDsp.ts';

export interface DspWorkerRequest {
  requestId: number;
  cacheKey: string;
  samples: Int16Array;
  sampleRate: number;
  style: StyleName;
  config: WaveformConfig;
  W: number;
}

export interface DspWorkerResponse {
  type: 'progress' | 'done' | 'error';
  requestId: number;
  cacheKey: string;
  progress: number;
  result?: PrecomputedDsp;
  error?: string;
}

self.onmessage = (e: MessageEvent<DspWorkerRequest>) => {
  const { requestId, cacheKey, samples, sampleRate, style, config, W } = e.data;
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

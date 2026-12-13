import { StyleName, WaveformConfig } from '../shared/waveformConfig.ts';
import { computeDspForStyle } from '../shared/waveformDsp.ts';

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
  requestId: number;
  cacheKey: string;
  result?: ReturnType<typeof computeDspForStyle>;
  error?: string;
}

self.onmessage = (e: MessageEvent<DspWorkerRequest>) => {
  const { requestId, cacheKey, samples, sampleRate, style, config, W } = e.data;
  try {
    const result = computeDspForStyle(samples, sampleRate, style, config, W);
    const msg: DspWorkerResponse = { requestId, cacheKey, result };
    self.postMessage(msg);
  } catch (err: any) {
    const msg: DspWorkerResponse = {
      requestId,
      cacheKey,
      error: err?.message || 'DSP computation error',
    };
    self.postMessage(msg);
  }
};

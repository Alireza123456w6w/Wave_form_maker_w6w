import { applyPalette } from 'gifenc';
import { StyleName, WaveformConfig } from '../shared/waveformConfig.ts';
import { PrecomputedDsp } from '../shared/waveformDsp.ts';
import { createRenderContext } from '../shared/waveformRenderer.ts';

export interface RenderWorkerChunkRequest {
  requestId: number;
  chunkIdx: number;
  startFrame: number;
  endFrame: number;
  samples: Int16Array;
  sampleRate: number;
  style: StyleName;
  config: WaveformConfig;
  themeName: string;
  displayName: string;
  transparent: boolean;
  format: 'gif' | 'mov';
  precomputed: PrecomputedDsp;
  sharedPalette?: any[];
}

export interface RenderWorkerChunkResponse {
  type: 'progress' | 'chunkDone' | 'error';
  requestId: number;
  chunkIdx: number;
  startFrame: number;
  doneFrames?: number;
  frames?: Uint8Array[];
  error?: string;
}

self.onmessage = async (e: MessageEvent<RenderWorkerChunkRequest>) => {
  const req = e.data;
  try {
    if (typeof OffscreenCanvas === 'undefined') {
      throw new Error('OffscreenCanvas unavailable in Worker');
    }

    const rctx = createRenderContext(
      req.samples,
      req.sampleRate,
      req.style,
      req.config,
      req.themeName,
      req.displayName,
      req.transparent,
      undefined,
      req.precomputed
    );

    const W = rctx.W;
    const H = rctx.H;
    const hiCanvas = new OffscreenCanvas(rctx.w, rctx.h);
    const hiCtx = hiCanvas.getContext('2d', { willReadFrequently: true });
    if (!hiCtx) throw new Error('OffscreenCanvas 2D unavailable');

    const outCanvas = rctx.SS > 1 ? new OffscreenCanvas(W, H) : hiCanvas;
    const outCtx = rctx.SS > 1 ? outCanvas.getContext('2d', { willReadFrequently: true }) : hiCtx;
    if (!outCtx) throw new Error('Output OffscreenCanvas 2D unavailable');

    const count = Math.max(0, req.endFrame - req.startFrame);
    const frames: Uint8Array[] = new Array(count);
    const reportEvery = Math.max(4, Math.floor(count / 12));

    for (let idx = 0; idx < count; idx++) {
      const k = req.startFrame + idx;
      rctx.drawFrame(hiCtx, k);
      if (rctx.SS > 1) {
        outCtx.clearRect(0, 0, W, H);
        outCtx.drawImage(hiCanvas, 0, 0, W, H);
      }

      if (req.format === 'gif') {
        const img = outCtx.getImageData(0, 0, W, H);
        const rgba = new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength);
        if (req.transparent) {
          for (let i = 0; i < rgba.length; i += 4) {
            rgba[i + 3] = rgba[i + 3] < 128 ? 0 : 255;
          }
        }
        frames[idx] = applyPalette(
          rgba,
          req.sharedPalette as any,
          req.transparent ? 'rgba4444' : 'rgb565'
        );
      } else {
        const blob = await outCanvas.convertToBlob({ type: 'image/png' });
        const buf = await blob.arrayBuffer();
        frames[idx] = new Uint8Array(buf);
      }

      if ((idx + 1) % reportEvery === 0 || idx === count - 1) {
        const msg: RenderWorkerChunkResponse = {
          type: 'progress',
          requestId: req.requestId,
          chunkIdx: req.chunkIdx,
          startFrame: req.startFrame,
          doneFrames: idx + 1,
        };
        self.postMessage(msg);
      }
    }

    const transferList = frames.map((f) => f.buffer);
    const doneMsg: RenderWorkerChunkResponse = {
      type: 'chunkDone',
      requestId: req.requestId,
      chunkIdx: req.chunkIdx,
      startFrame: req.startFrame,
      doneFrames: count,
      frames,
    };
    (self as any).postMessage(doneMsg, transferList);
  } catch (err: any) {
    const errMsg: RenderWorkerChunkResponse = {
      type: 'error',
      requestId: req.requestId,
      chunkIdx: req.chunkIdx,
      startFrame: req.startFrame,
      error: err?.message || 'Render worker error',
    };
    self.postMessage(errMsg);
  }
};

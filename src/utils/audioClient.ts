/**
 * Encodes mono Int16Array PCM samples into a playable browser WAV Blob URL.
 */
export function int16ToWavBlobUrl(samples: Int16Array, sampleRate: number): string {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    view.setInt16(offset, samples[i], true);
    offset += 2;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

/**
 * Parses a standard PCM WAV buffer directly in milliseconds (avoiding AudioContext sampleRate errors).
 */
function parsePcmWavFast(
  arrayBuf: ArrayBuffer
): { samples: Int16Array; sampleRate: number; duration: number } | null {
  if (arrayBuf.byteLength < 44) return null;
  const view = new DataView(arrayBuf);
  const tag = (off: number) =>
    String.fromCharCode(
      view.getUint8(off),
      view.getUint8(off + 1),
      view.getUint8(off + 2),
      view.getUint8(off + 3)
    );
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;

  let pos = 12;
  let audioFormat = 0;
  let numChannels = 1;
  let sampleRate = 32000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (pos + 8 <= arrayBuf.byteLength) {
    const chunkId = tag(pos);
    const chunkSize = view.getUint32(pos + 4, true);
    const bodyPos = pos + 8;
    if (chunkId === 'fmt ' && bodyPos + 16 <= arrayBuf.byteLength) {
      audioFormat = view.getUint16(bodyPos, true);
      numChannels = view.getUint16(bodyPos + 2, true);
      sampleRate = view.getUint32(bodyPos + 4, true);
      bitsPerSample = view.getUint16(bodyPos + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = bodyPos;
      dataSize = Math.min(chunkSize, arrayBuf.byteLength - bodyPos);
      break;
    }
    pos = bodyPos + chunkSize + (chunkSize % 2);
  }

  if (audioFormat !== 1 || bitsPerSample !== 16 || dataOffset < 0 || dataSize < 2) {
    return null;
  }

  const totalFrames = Math.floor(dataSize / (2 * numChannels));
  const out = new Int16Array(totalFrames);
  if (numChannels === 1) {
    for (let i = 0; i < totalFrames; i++) {
      out[i] = view.getInt16(dataOffset + i * 2, true);
    }
  } else {
    for (let i = 0; i < totalFrames; i++) {
      let sum = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        sum += view.getInt16(dataOffset + (i * numChannels + ch) * 2, true);
      }
      out[i] = Math.round(sum / numChannels);
    }
  }
  return {
    samples: out,
    sampleRate,
    duration: totalFrames / sampleRate,
  };
}

/**
 * Decodes a WAV audio URL from /api/upload/:id/audio into mono Int16Array.
 */
export async function fetchWavAsInt16(
  url: string
): Promise<{ samples: Int16Array; sampleRate: number; duration: number }> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error('خطا در دریافت فایل صوتی');
  }
  const arrayBuf = await resp.arrayBuffer();
  const fast = parsePcmWavFast(arrayBuf);
  if (fast) return fast;

  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioCtx();
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuf.slice(0));
    const ch0 = decoded.getChannelData(0);
    const out = new Int16Array(ch0.length);
    for (let i = 0; i < ch0.length; i++) {
      const s = Math.max(-1, Math.min(1, ch0[i]));
      out[i] = Math.round(s * 32767);
    }
    return {
      samples: out,
      sampleRate: decoded.sampleRate,
      duration: decoded.duration,
    };
  } finally {
    await audioCtx.close().catch(() => {});
  }
}

export function sliceSamples(
  samples: Int16Array,
  sr: number,
  startSec: number,
  seconds: number
): Int16Array {
  const startIdx = Math.max(0, Math.min(samples.length, Math.floor(startSec * sr)));
  if (seconds <= 0) {
    return samples.subarray(startIdx);
  }
  const endIdx = Math.min(samples.length, startIdx + Math.floor(seconds * sr));
  if (endIdx <= startIdx) {
    return samples.subarray(0, Math.min(samples.length, sr));
  }
  return samples.subarray(startIdx, endIdx);
}

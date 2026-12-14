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

/**
 * Resolves a public asset path relative to Vite BASE_URL (safe for GitHub Pages subpaths).
 */
export function assetUrl(relPath: string): string {
  const base = (import.meta as any)?.env?.BASE_URL || '/';
  const cleanRel = relPath.replace(/^\/+/, '');
  return base.endsWith('/') ? `${base}${cleanRel}` : `${base}/${cleanRel}`;
}

/**
 * Streams a PCM WAV File/Blob in small chunks via Blob.slice() so even 1-2GB WAV files
 * decode without loading the whole file into memory at once.
 */
async function parseWavFileChunked(
  file: File,
  onProgress?: (pct: number) => void
): Promise<{ samples: Int16Array; sampleRate: number; duration: number } | null> {
  const headLen = Math.min(file.size, 65536);
  if (headLen < 44) return null;
  const headBuf = await file.slice(0, headLen).arrayBuffer();
  const hView = new DataView(headBuf);
  const tag = (off: number) =>
    String.fromCharCode(
      hView.getUint8(off),
      hView.getUint8(off + 1),
      hView.getUint8(off + 2),
      hView.getUint8(off + 3)
    );
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;

  let pos = 12;
  let audioFormat = 0;
  let numChannels = 1;
  let srcRate = 32000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (pos + 8 <= headBuf.byteLength) {
    const chunkId = tag(pos);
    const chunkSize = hView.getUint32(pos + 4, true);
    const bodyPos = pos + 8;
    if (chunkId === 'fmt ' && bodyPos + 16 <= headBuf.byteLength) {
      audioFormat = hView.getUint16(bodyPos, true);
      numChannels = hView.getUint16(bodyPos + 2, true);
      srcRate = hView.getUint32(bodyPos + 4, true);
      bitsPerSample = hView.getUint16(bodyPos + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = bodyPos;
      dataSize = Math.min(chunkSize, file.size - bodyPos);
      break;
    }
    pos = bodyPos + chunkSize + (chunkSize % 2);
  }

  if (audioFormat !== 1 || (bitsPerSample !== 16 && bitsPerSample !== 24 && bitsPerSample !== 32) || dataOffset < 0 || dataSize < 4) {
    return null;
  }

  const bytesPerSample = bitsPerSample / 8;
  const frameBytes = bytesPerSample * numChannels;
  const totalFrames = Math.floor(dataSize / frameBytes);
  const duration = totalFrames / srcRate;
  const targetSr = duration > 2400 ? 12000 : duration > 900 ? 16000 : 32000;
  const outLen = Math.max(1, Math.floor(duration * targetSr));
  const out = new Int16Array(outLen);

  // Read in 4MB frame-aligned slices so peak memory stays tiny regardless of file size
  const CHUNK_FRAMES = Math.max(1024, Math.floor((4 * 1024 * 1024) / frameBytes));
  const ratio = srcRate / targetSr;
  let outIdx = 0;
  let framesRead = 0;

  while (framesRead < totalFrames && outIdx < outLen) {
    const batchFrames = Math.min(CHUNK_FRAMES, totalFrames - framesRead);
    const startByte = dataOffset + framesRead * frameBytes;
    const endByte = startByte + batchFrames * frameBytes;
    const sliceBuf = await file.slice(startByte, endByte).arrayBuffer();
    const view = new DataView(sliceBuf);

    while (outIdx < outLen) {
      const srcFrame = Math.floor(outIdx * ratio);
      const localFrame = srcFrame - framesRead;
      if (localFrame >= batchFrames) break;
      const base = localFrame * frameBytes;

      let sum = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        const off = base + ch * bytesPerSample;
        if (bitsPerSample === 16) {
          sum += view.getInt16(off, true);
        } else if (bitsPerSample === 24) {
          const b0 = view.getUint8(off);
          const b1 = view.getUint8(off + 1);
          const b2 = view.getInt8(off + 2);
          const val24 = (b2 << 16) | (b1 << 8) | b0;
          sum += val24 >> 8;
        } else {
          sum += view.getInt32(off, true) >> 16;
        }
      }
      out[outIdx++] = Math.max(-32768, Math.min(32767, Math.round(sum / numChannels)));
    }

    framesRead += batchFrames;
    onProgress?.(Math.min(92, 10 + Math.round((framesRead / totalFrames) * 82)));
    await new Promise((r) => setTimeout(r, 0));
  }

  return {
    samples: out,
    sampleRate: targetSr,
    duration,
  };
}

/**
 * Decodes an uploaded audio/video file directly inside the browser (for static hosts like GitHub Pages).
 * Optimized with chunked WAV streaming and single-buffer decode for large files.
 */
export async function decodeMediaFileInBrowser(
  file: File,
  onProgress?: (pct: number) => void,
  lang: 'fa' | 'en' = 'fa'
): Promise<{ samples: Int16Array; sampleRate: number; duration: number; audioUrl: string }> {
  onProgress?.(5);

  // Fast streaming path for PCM WAV files of any size (even 1GB+)
  const chunkedWav = await parseWavFileChunked(file, onProgress).catch(() => null);
  if (chunkedWav) {
    const playbackUrl =
      chunkedWav.samples.length <= chunkedWav.sampleRate * 600
        ? int16ToWavBlobUrl(chunkedWav.samples, chunkedWav.sampleRate)
        : URL.createObjectURL(file);
    onProgress?.(100);
    return {
      ...chunkedWav,
      audioUrl: playbackUrl,
    };
  }

  onProgress?.(12);
  let arrayBuf: ArrayBuffer;
  try {
    arrayBuf = await file.arrayBuffer();
  } catch {
    throw new Error(
      lang === 'fa'
        ? 'حافظه مرورگر برای خواندن این فایل بسیار بزرگ کافی نبود؛ برای فایل‌های خیلی سنگین از سرور کامل یا فرمت WAV استفاده کنید.'
        : 'Browser memory limit exceeded reading this file; use the Node server or a WAV file for very large media.'
    );
  }
  onProgress?.(35);

  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error(
      lang === 'fa'
        ? 'مرورگر شما از Web Audio API پشتیبانی نمی‌کند.'
        : 'Your browser does not support Web Audio API.'
    );
  }
  const audioCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    // Pass arrayBuf directly without .slice(0) to avoid doubling RAM usage on large media files
    decoded = await audioCtx.decodeAudioData(arrayBuf);
  } catch {
    throw new Error(
      lang === 'fa'
        ? 'امکان استخراج صدا در مرورگر وجود نداشت (فایل خیلی بزرگ یا کدک ویدیو پشتیبانی‌نشده است). با سرور Node.js/FFmpeg فایل‌های تا ۲ گیگابایت پشتیبانی می‌شوند.'
        : 'Could not decode audio in browser (file too large or unsupported video codec). The Node.js/FFmpeg server supports files up to 2 GB.'
    );
  } finally {
    await audioCtx.close().catch(() => {});
  }
  onProgress?.(65);
  if (!decoded.length || decoded.duration <= 0) {
    throw new Error(
      lang === 'fa' ? 'فایل صوتی خالی یا غیرقابل رمزگشایی است.' : 'Audio stream is empty or unreadable.'
    );
  }

  const duration = decoded.duration;
  // Use 12kHz/16kHz preview for long tracks so massive audio stays well within browser memory limits
  const targetSr = duration > 2400 ? 12000 : duration > 900 ? 16000 : 32000;
  const targetLength = Math.max(1, Math.floor(duration * targetSr));
  const outSamples = new Int16Array(targetLength);

  const chCount = decoded.numberOfChannels;
  const srcLen = decoded.length;
  const channels = Array.from({ length: chCount }, (_, c) => decoded.getChannelData(c));
  const ratio = decoded.sampleRate / targetSr;
  const reportStep = Math.max(1, Math.floor(targetLength / 25));

  for (let i = 0; i < targetLength; i++) {
    const srcIdx = Math.min(srcLen - 1, Math.floor(i * ratio));
    let sum = 0;
    for (let c = 0; c < chCount; c++) {
      sum += channels[c][srcIdx];
    }
    const val = Math.max(-1, Math.min(1, sum / chCount));
    outSamples[i] = Math.round(val * 32767);
    if (i % reportStep === 0) {
      onProgress?.(Math.min(95, 65 + Math.round((i / targetLength) * 30)));
    }
  }

  const playbackUrl =
    outSamples.length <= targetSr * 600
      ? int16ToWavBlobUrl(outSamples, targetSr)
      : URL.createObjectURL(file);
  onProgress?.(100);

  return {
    samples: outSamples,
    sampleRate: targetSr,
    duration,
    audioUrl: playbackUrl,
  };
}


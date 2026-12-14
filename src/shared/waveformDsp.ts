import {
  AnalysisConfig,
  ENGINE,
  StyleName,
  TierSpec,
  WaveformConfig,
  clamp,
  getTierSpec,
  styleParams,
} from './waveformConfig.ts';

export interface PrecomputedDsp {
  levels?: ArrayLike<number>[];
  caps?: ArrayLike<number>[] | null;
  loud?: number[];
  peaks?: number[];
  ref?: number;
}

/**
 * Generates the exact 4-second synthetic song from waveform_gif_97cc2081.py
 * (kick, bass, melody, hi-hats, swell) so previews and the guide work without an uploaded file.
 */
export function demoSamples(sr = 32000, seconds = 4.0): Int16Array {
  const n = Math.floor(sr * seconds);
  const out = new Int16Array(n);
  let seed = 7;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const bass = [55.0, 55.0, 65.41, 49.0];
  const mel = [440.0, 523.25, 659.25, 587.33, 783.99, 659.25, 523.25, 392.0];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const tb = t % 0.5;
    const kick = Math.sin(2 * Math.PI * (50 * tb + 4.8 * (1 - Math.exp(-25 * tb)))) * Math.exp(-7 * tb);
    const b =
      Math.sin(2 * Math.PI * bass[Math.floor(t / 2.0) % 4] * t) *
      (0.5 + 0.5 * Math.exp(-3 * (t % 0.5))) *
      0.55;
    const f = mel[Math.floor(t / 0.25) % 8];
    const m =
      (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t)) *
      Math.exp(-5 * (t % 0.25)) *
      0.22;
    const ht = (t + 0.125) % 0.25;
    const hat = ht < 0.05 ? (nextRand() * 2 - 1) * Math.exp(-60 * ht) * 0.25 : 0.0;
    const swell = 0.6 + 0.4 * Math.sin((2 * Math.PI * t) / 4.0) ** 2;
    const val = clamp((0.85 * kick + b + m + hat) * swell * 0.8, -1.0, 1.0);
    out[i] = Math.round(val * 32767);
  }
  return out;
}

export function binPeaks(
  samples: Int16Array,
  n: number,
  onProgress?: (pct: number) => void
): number[] {
  const L = samples.length;
  const out = new Array<number>(n);
  const step = Math.max(1, Math.floor(n / 100));
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * L) / n);
    const b = Math.max(a + 1, Math.floor(((i + 1) * L) / n));
    let mx = 0;
    for (let j = a; j < b && j < L; j++) {
      const v = Math.abs(samples[j]);
      if (v > mx) mx = v;
    }
    out[i] = mx;
    if (onProgress && (i % step === 0 || i === n - 1)) {
      onProgress(Math.round(((i + 1) / n) * 95));
    }
  }
  return out;
}

export function referenceLevel(peaks: number[]): number {
  if (!peaks.length) return 200;
  const v = [...peaks].sort((a, b) => a - b);
  const idx = Math.min(v.length - 1, Math.floor(v.length * 0.98));
  return Math.max(v[idx], 200);
}

function createFftWorkspace(N: number) {
  const bits = Math.round(Math.log2(N));
  const rev = new Uint32Array(N);
  for (let i = 0; i < N; i++) {
    let x = i;
    let r = 0;
    for (let b = 0; b < bits; b++) {
      r = (r << 1) | (x & 1);
      x >>= 1;
    }
    rev[i] = r;
  }
  const cosTable = new Float32Array(N / 2);
  const sinTable = new Float32Array(N / 2);
  for (let k = 0; k < N / 2; k++) {
    const ang = (-2 * Math.PI * k) / N;
    cosTable[k] = Math.cos(ang);
    sinTable[k] = Math.sin(ang);
  }
  const re = new Float32Array(N);
  const im = new Float32Array(N);

  function compute() {
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1;
      const step = N / size;
      for (let s = 0; s < N; s += size) {
        let k = 0;
        for (let j = s; j < s + half; j++) {
          const wr = cosTable[k];
          const wi = sinTable[k];
          const jr = re[j + half];
          const ji = im[j + half];
          const tr = jr * wr - ji * wi;
          const ti = jr * wi + ji * wr;
          const ur = re[j];
          const ui = im[j];
          re[j + half] = ur - tr;
          im[j + half] = ui - ti;
          re[j] = ur + tr;
          im[j] = ui + ti;
          k += step;
        }
      }
    }
  }

  return { rev, re, im, compute };
}

interface BandPlanItem {
  res: number;
  lo: number;
  hi: number;
  pos: number;
  tilt: number;
}

function makeBandPlan(
  an: AnalysisConfig,
  n: number,
  sr: number,
  winN: number,
  osf: number,
  bassN: number,
  xover: number
): { plan: BandPlanItem[]; isLog: boolean } {
  const isLog = an.scale === 'log';
  const fmin = isLog ? Math.max(20.0, an.min_freq) : an.min_freq;
  const fmax = Math.min(an.max_freq, (sr / 2.0) * 0.98);
  const edges = new Array<number>(n + 1);
  if (fmin >= fmax) {
    for (let i = 0; i <= n; i++) edges[i] = 20 + i;
  } else if (isLog) {
    const ratio = fmax / fmin;
    for (let i = 0; i <= n; i++) {
      edges[i] = fmin * Math.pow(ratio, i / n);
    }
  } else {
    for (let i = 0; i <= n; i++) {
      edges[i] = fmin + ((fmax - fmin) * i) / n;
    }
  }
  const plan: BandPlanItem[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const fc = isLog ? Math.sqrt(edges[i] * edges[i + 1]) : (edges[i] + edges[i + 1]) / 2.0;
    const res = bassN && fc < xover ? 1 : 0;
    const nfft = (res ? bassN : winN) * osf;
    const nb = nfft >> 1;
    const binHz = sr / nfft;
    const lo = Math.max(1, Math.min(Math.floor(edges[i] / binHz), nb - 2));
    const hi = Math.max(lo + 1, Math.min(Math.ceil(edges[i + 1] / binHz), nb - 1));
    const tilt = Math.pow(10, (an.tilt * Math.log2(Math.max(fc, 20.0) / 1000.0)) / 20.0);
    plan[i] = { res, lo, hi, pos: fc / binHz, tilt };
  }
  return { plan, isLog };
}

function smoothLevels(rows: Float32Array[], fps: number, attackMs: number, releaseMs: number): Float32Array[] {
  const dt = 1.0 / fps;
  const ca = 1 - Math.exp(-dt / (Math.max(1, attackMs) / 1000.0));
  const cr = 1 - Math.exp(-dt / (Math.max(1, releaseMs) / 1000.0));
  const cols = rows[0]?.length || 0;
  const prev = new Float64Array(cols);
  for (let k = 0; k < rows.length; k++) {
    const row = rows[k];
    for (let i = 0; i < cols; i++) {
      const t = row[i];
      const p = prev[i];
      const next = p + (t - p) * (t > p ? ca : cr);
      prev[i] = next;
      row[i] = next;
    }
  }
  return rows;
}

function frameRefs(rows: ArrayLike<number>[], fps: number, dynamics: number, gref: number): Float64Array {
  const nf = rows.length;
  const out = new Float64Array(nf);
  if (dynamics <= 0 || nf < 4) {
    out.fill(gref);
    return out;
  }
  const bs = Math.max(1, Math.round(fps));
  const nblk = Math.ceil(nf / bs);
  const bref = new Float64Array(nblk);
  const cols = rows[0]?.length || 1;
  const scratch = new Float64Array(bs * cols);

  for (let b = 0; b < nblk; b++) {
    const start = b * bs;
    const end = Math.min(nf, start + bs);
    let idx = 0;
    for (let r = start; r < end; r++) {
      const row = rows[r];
      for (let j = 0; j < cols; j++) scratch[idx++] = row[j];
    }
    if (idx > 0) {
      const sub = scratch.subarray(0, idx);
      sub.sort();
      bref[b] = sub[Math.min(idx - 1, Math.floor(idx * 0.99))];
    } else {
      bref[b] = gref;
    }
  }
  const wide = new Float64Array(nblk);
  for (let i = 0; i < nblk; i++) {
    let mx = 0;
    for (let j = Math.max(0, i - 2); j < Math.min(nblk, i + 3); j++) {
      if (bref[j] > mx) mx = bref[j];
    }
    wide[i] = mx;
  }
  const sm = new Float64Array(nblk);
  for (let i = 0; i < nblk; i++) {
    let sum = 0;
    let cnt = 0;
    for (let j = Math.max(0, i - 2); j < Math.min(nblk, i + 3); j++) {
      sum += wide[j];
      cnt++;
    }
    sm[i] = sum / cnt;
  }
  for (let k = 0; k < nf; k++) {
    const pos = clamp((k - bs / 2.0) / bs, 0.0, nblk - 1.0);
    const i0 = Math.floor(pos);
    const i1 = Math.min(nblk - 1, i0 + 1);
    let loc = sm[i0] * (1 - (pos - i0)) + sm[i1] * (pos - i0);
    loc = Math.max(loc, 0.15 * gref);
    out[k] = Math.pow(gref, 1 - dynamics) * Math.pow(loc, dynamics);
  }
  return out;
}

export function computeSpectrumRawChunk(
  samples: Int16Array,
  sr: number,
  startFrame: number,
  endFrame: number,
  nframes: number,
  fps: number,
  an: AnalysisConfig,
  n: number,
  tierOverride?: TierSpec,
  onProgress?: (pct: number) => void
): Float32Array {
  const s0 = Math.max(0, startFrame);
  const e0 = Math.min(nframes, endFrame);
  const chunkCount = Math.max(0, e0 - s0);
  const flat = new Float32Array(chunkCount * n);
  if (chunkCount === 0) return flat;

  const tier = tierOverride || getTierSpec(an.precision, nframes / fps);
  const winN = an.fft_size || tier.winN;
  const osf = tier.osf;
  const bassN = tier.bassN;
  const xover = tier.xover;

  const { plan, isLog } = makeBandPlan(an, n, sr, winN, osf, bassN, xover);
  const wins: Array<{ res: number; nw: number; nfft: number }> = [{ res: 0, nw: winN, nfft: winN * osf }];
  if (bassN > 0) {
    wins.push({ res: 1, nw: bassN, nfft: bassN * osf });
  }

  const L = samples.length;
  const activeWins = wins.filter(({ res }) => {
    for (let i = 0; i < n; i++) {
      if (plan[i].res === res) return true;
    }
    return false;
  });
  const totalPasses = Math.max(1, activeWins.length);

  for (let passIdx = 0; passIdx < activeWins.length; passIdx++) {
    const { res, nw, nfft } = activeWins[passIdx];
    const cols: number[] = [];
    for (let i = 0; i < n; i++) {
      if (plan[i].res === res) cols.push(i);
    }
    if (!cols.length) continue;

    const win = new Float32Array(nw);
    for (let i = 0; i < nw; i++) {
      win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / nw);
    }
    const norm = (nw / 4.0) * 32768.0;
    const nb = nfft >> 1;
    const ws = createFftWorkspace(nfft);
    const magsA = new Float32Array(nb);
    const magsB = new Float32Array(nb);
    const bufA = new Float32Array(nw);
    const bufB = new Float32Array(nw);

    const readWindowed = (frameIdx: number, outArr: Float32Array) => {
      const c = Math.floor(((frameIdx + 0.5) / fps) * sr);
      const a = c - (nw >> 1);
      for (let i = 0; i < nw; i++) {
        const si = a + i;
        outArr[i] = si >= 0 && si < L ? samples[si] * win[i] : 0;
      }
    };

    const extractBands = (mags: Float32Array, localIdx: number) => {
      const baseOff = localIdx * n;
      for (let ci = 0; ci < cols.length; ci++) {
        const i = cols[ci];
        const { lo, hi, pos, tilt } = plan[i];
        let v = 0;
        if (hi - lo <= 1) {
          const p = Math.max(1, Math.min(Math.floor(pos), nb - 2));
          const fr = clamp(pos - p);
          v = mags[p] * (1 - fr) + mags[p + 1] * fr;
        } else if (isLog) {
          for (let b = lo; b < hi; b++) {
            if (mags[b] > v) v = mags[b];
          }
        } else {
          let sum = 0;
          for (let b = lo; b < hi; b++) sum += mags[b];
          v = sum / (hi - lo);
        }
        flat[baseOff + i] = (v * tilt) / norm;
      }
    };

    const reportEvery = Math.max(2, Math.floor(chunkCount / 40));
    for (let local = 0; local < chunkCount; local += 2) {
      const k = s0 + local;
      readWindowed(k, bufA);
      if (local + 1 < chunkCount) {
        readWindowed(k + 1, bufB);
      } else {
        bufB.fill(0);
      }
      ws.re.fill(0);
      ws.im.fill(0);
      for (let i = 0; i < nw; i++) {
        const r = ws.rev[i];
        ws.re[r] = bufA[i];
        ws.im[r] = bufB[i];
      }
      ws.compute();
      for (let j = 1; j < nb; j++) {
        const zr = ws.re[j];
        const zi = ws.im[j];
        const znr = ws.re[nfft - j];
        const zni = -ws.im[nfft - j];
        const ar = (zr + znr) * 0.5;
        const ai = (zi + zni) * 0.5;
        const br = (zr - znr) * 0.5;
        const bi = (zi - zni) * 0.5;
        magsA[j] = Math.hypot(ar, ai);
        magsB[j] = Math.hypot(br, bi);
      }
      extractBands(magsA, local);
      if (local + 1 < chunkCount) extractBands(magsB, local + 1);

      if (onProgress && (local % reportEvery < 2 || local + 2 >= chunkCount)) {
        const passFrac = Math.min(1, (local + 2) / chunkCount);
        const overall = ((passIdx + passFrac) / totalPasses) * 100;
        onProgress(Math.round(overall));
      }
    }
  }
  return flat;
}

export function finalizeSpectrumLevels(
  raw: Float32Array[],
  fps: number,
  an: AnalysisConfig,
  n: number,
  onProgress?: (pct: number) => void
): Float32Array[] {
  const nframes = raw.length;
  onProgress?.(86);

  if (an.balance > 0) {
    const refs = new Float64Array(n);
    const colBuf = new Float64Array(nframes);
    let logSum = 0;
    for (let i = 0; i < n; i++) {
      for (let r = 0; r < nframes; r++) colBuf[r] = raw[r][i];
      colBuf.sort();
      const rv = Math.max(colBuf[Math.floor(colBuf.length * 0.9)], 1e-6);
      refs[i] = rv;
      logSum += Math.log(rv);
    }
    const gm = Math.exp(logSum / n);
    const fac = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      fac[i] = clamp(Math.pow(gm / refs[i], an.balance), 0.2, 5.0);
    }
    for (let r = 0; r < nframes; r++) {
      const row = raw[r];
      for (let i = 0; i < n; i++) row[i] *= fac[i];
    }
  }

  const sm = an.smooth_bands;
  if (sm > 0 && n >= 3) {
    const sm4 = sm * 0.25;
    const tmpRow = new Float32Array(n);
    for (let r = 0; r < nframes; r++) {
      const row = raw[r];
      for (let i = 0; i < n; i++) {
        const prev = i > 0 ? row[i - 1] : row[0];
        const next = i < n - 1 ? row[i + 1] : row[n - 1];
        tmpRow[i] = (1 - sm) * row[i] + sm4 * (prev + 2 * row[i] + next);
      }
      row.set(tmpRow);
    }
  }

  onProgress?.(92);

  // Uniformly sample up to ~200k values to estimate 99th percentile without huge multi-megabyte sort arrays
  const totalCells = nframes * n;
  const frameStride = Math.max(1, Math.floor(totalCells / 200000));
  const sampleCount = Math.ceil(nframes / frameStride) * n;
  const allv = new Float64Array(sampleCount);
  let aIdx = 0;
  for (let r = 0; r < nframes; r += frameStride) {
    const row = raw[r];
    for (let c = 0; c < n; c++) allv[aIdx++] = row[c];
  }
  const usedV = allv.subarray(0, aIdx);
  usedV.sort();
  const gref = Math.max(usedV.length ? usedV[Math.min(usedV.length - 1, Math.floor(usedV.length * 0.99))] : 0, 0.003);
  const refs = frameRefs(raw, fps, an.dynamics, gref);
  const floor = an.floor_db;
  const gain = an.gain;

  onProgress?.(96);
  for (let k = 0; k < nframes; k++) {
    const r = refs[k];
    const row = raw[k];
    for (let i = 0; i < n; i++) {
      const dbNorm = clamp((20.0 * Math.log10(Math.max(row[i] / r, 1e-9)) - floor) / (0.0 - floor));
      row[i] = clamp(dbNorm * gain);
    }
  }

  const pu = an.punch;
  if (pu > 0) {
    const prevRow = new Float32Array(n);
    if (nframes > 0) prevRow.set(raw[0]);
    for (let k = 1; k < nframes; k++) {
      const cur = raw[k];
      for (let i = 0; i < n; i++) {
        const a = cur[i];
        const p = prevRow[i];
        prevRow[i] = a;
        cur[i] = Math.min(1.0, a + pu * 1.5 * Math.max(0.0, a - p));
      }
    }
  }

  smoothLevels(raw, fps, an.attack_ms, an.release_ms);
  onProgress?.(100);
  return raw;
}

export function spectrumLevels(
  samples: Int16Array,
  sr: number,
  nframes: number,
  fps: number,
  an: AnalysisConfig,
  n: number,
  tierOverride?: TierSpec,
  onProgress?: (pct: number) => void
): Float32Array[] {
  const flat = computeSpectrumRawChunk(
    samples,
    sr,
    0,
    nframes,
    nframes,
    fps,
    an,
    n,
    tierOverride,
    onProgress ? (p) => onProgress(Math.round(p * 0.84)) : undefined
  );
  const raw: Float32Array[] = new Array(nframes);
  for (let k = 0; k < nframes; k++) {
    raw[k] = flat.subarray(k * n, (k + 1) * n);
  }
  return finalizeSpectrumLevels(raw, fps, an, n, onProgress);
}

export function rmsLevels(
  samples: Int16Array,
  sr: number,
  nframes: number,
  fps: number,
  an: AnalysisConfig,
  onProgress?: (pct: number) => void
): number[] {
  const win = Math.floor(sr * 0.05);
  const L = samples.length;
  const vals = new Array<number>(nframes);
  const reportEvery = Math.max(1, Math.floor(nframes / 85));
  for (let k = 0; k < nframes; k++) {
    const c0 = Math.floor(((k + 0.5) / fps) * sr);
    const a = Math.max(0, c0 - (win >> 1));
    const b = Math.min(L, a + win);
    if (b <= a) {
      vals[k] = 0;
    } else {
      let sum = 0;
      for (let i = a; i < b; i++) {
        const x = samples[i];
        sum += x * x;
      }
      vals[k] = Math.sqrt(sum / (b - a));
    }
    if (onProgress && (k % reportEvery === 0 || k === nframes - 1)) {
      onProgress(Math.round(((k + 1) / nframes) * 88));
    }
  }
  onProgress?.(92);
  const sv = [...vals].sort((a, b) => a - b);
  const gref = Math.max(sv.length ? sv[Math.min(sv.length - 1, Math.floor(sv.length * 0.95))] : 0, 150.0);
  const refs = frameRefs(
    vals.map((v) => Float32Array.of(v)),
    fps,
    an.dynamics,
    gref
  );
  const floor = an.floor_db;
  const targets = vals.map((v, k) => {
    const dbNorm = clamp((20.0 * Math.log10(Math.max(v / refs[k], 1e-9)) - floor) / (0.0 - floor));
    return Float32Array.of(clamp(dbNorm * an.gain));
  });
  const smoothed = smoothLevels(targets, fps, an.attack_ms, an.release_ms);
  const out = smoothed.map((r) => r[0]);
  onProgress?.(100);
  return out;
}

export function capRows(levels: ArrayLike<number>[], fps: number, holdS: number, fall: number): Float32Array[] {
  const dt = 1.0 / fps;
  const n = levels[0]?.length || 0;
  const caps = new Float64Array(n);
  const hold = new Float64Array(n);
  const out: Float32Array[] = new Array(levels.length);
  for (let k = 0; k < levels.length; k++) {
    const row = levels[k];
    for (let i = 0; i < n; i++) {
      const p = row[i];
      if (p >= caps[i]) {
        caps[i] = p;
        hold[i] = holdS;
      } else if (hold[i] > 0) {
        hold[i] -= dt;
      } else {
        caps[i] = Math.max(p, caps[i] - fall * dt);
      }
    }
    out[k] = new Float32Array(caps);
  }
  return out;
}

/**
 * Generates a stable cache key for the DSP computation of a given style and audio slice.
 * Changing theme, colors, backdrop, text, progress bar, or minor visual flags reuses the cached DSP!
 */
export function buildDspCacheKey(mediaKey: string, style: StyleName, cfg: WaveformConfig, W: number): string {
  const eng = ENGINE[style];
  const { vis, an } = styleParams(cfg, style);
  const fps = clamp(cfg.fps, 2, 60);
  const start = cfg.start || 0;
  const seconds = cfg.seconds || 0;

  if (eng === 'fence') {
    const n = Math.max(4, Math.round(vis.count));
    return JSON.stringify([mediaKey, start, seconds, fps, 'spec', n, an]);
  }
  if (eng === 'radial') {
    const n = Math.max(8, Math.round(vis.count));
    const nb = vis.mirror ? Math.ceil(n / 2) : n;
    return JSON.stringify([mediaKey, start, seconds, fps, 'spec', nb, an]);
  }
  if (eng === 'area') {
    const n = Math.max(8, Math.round(vis.count));
    return JSON.stringify([mediaKey, start, seconds, fps, 'spec', n, an]);
  }
  if (eng === 'siri') {
    return JSON.stringify([mediaKey, start, seconds, fps, 'rms', an]);
  }
  if (eng === 'bars') {
    const SS = Math.max(1, Math.min(3, Math.round(cfg.smooth || 2)));
    const w = W * SS;
    const margin = Math.floor(w * cfg.layout.margin);
    const n = vis.count || Math.max(8, Math.floor((w - 2 * margin) / (w / 80.0)));
    return JSON.stringify([mediaKey, start, seconds, 'bars', n]);
  }
  if (eng === 'scroll') {
    return JSON.stringify([mediaKey, start, seconds, fps, 'scroll', vis.bars_per_second]);
  }
  // scope
  return JSON.stringify([mediaKey, start, seconds, fps, 'scope', vis.window_ms]);
}

export function computeDspForStyle(
  samples: Int16Array,
  sr: number,
  style: StyleName,
  cfg: WaveformConfig,
  W: number,
  onProgress?: (pct: number) => void
): PrecomputedDsp {
  const eng = ENGINE[style];
  const { vis, an } = styleParams(cfg, style);
  const fps = clamp(cfg.fps, 2, 60);
  const nframes = Math.max(2, Math.floor((samples.length / sr) * fps));
  const dur = nframes / fps;

  if (eng === 'fence') {
    const n = Math.max(4, Math.round(vis.count));
    const levels = spectrumLevels(samples, sr, nframes, fps, an, n, getTierSpec(an.precision, dur), onProgress);
    return { levels };
  }
  if (eng === 'radial') {
    const n = Math.max(8, Math.round(vis.count));
    const nb = vis.mirror ? Math.ceil(n / 2) : n;
    const levels = spectrumLevels(samples, sr, nframes, fps, an, nb, getTierSpec(an.precision, dur), onProgress);
    return { levels };
  }
  if (eng === 'area') {
    const n = Math.max(8, Math.round(vis.count));
    const levels = spectrumLevels(samples, sr, nframes, fps, an, n, getTierSpec(an.precision, dur), onProgress);
    return { levels };
  }
  if (eng === 'siri') {
    const loud = rmsLevels(samples, sr, nframes, fps, an, onProgress);
    return { loud };
  }
  if (eng === 'bars') {
    const SS = Math.max(1, Math.min(3, Math.round(cfg.smooth || 2)));
    const w = W * SS;
    const margin = Math.floor(w * cfg.layout.margin);
    const n = vis.count || Math.max(8, Math.floor((w - 2 * margin) / (w / 80.0)));
    const peaks = binPeaks(samples, n, onProgress);
    const ref = referenceLevel(peaks);
    onProgress?.(100);
    return { peaks, ref };
  }
  if (eng === 'scroll') {
    const nb = Math.max(1, Math.ceil(dur * vis.bars_per_second));
    const peaks = binPeaks(samples, nb, onProgress);
    const ref = referenceLevel(peaks);
    onProgress?.(100);
    return { peaks, ref };
  }
  // scope
  const peaks = binPeaks(samples, Math.max(1, Math.floor((dur * 1000.0) / vis.window_ms)), onProgress);
  const ref = referenceLevel(peaks);
  onProgress?.(100);
  return { ref };
}

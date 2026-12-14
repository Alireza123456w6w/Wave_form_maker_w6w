import {
  ColorMode,
  ENGINE,
  ResolvedTheme,
  StyleName,
  WaveformConfig,
  clamp,
  fmtTime,
  getTierSpec,
  hueColor,
  mix,
  parseSize,
  resolveTheme,
  rgbCss,
  styleParams,
} from './waveformConfig.ts';
import {
  PrecomputedDsp,
  binPeaks,
  capRows,
  referenceLevel,
  rmsLevels,
  spectrumLevels,
} from './waveformDsp.ts';

export type AnyCanvasContext = CanvasRenderingContext2D | any;

export interface RenderContext {
  W: number;
  H: number;
  w: number;
  h: number;
  SS: number;
  fps: number;
  nframes: number;
  dur: number;
  name: string;
  style: StyleName;
  transparent: boolean;
  th: ResolvedTheme;
  cfg: WaveformConfig;
  drawFrame: (ctx: AnyCanvasContext, k: number) => void;
}

function drawRoundedRect(
  ctx: AnyCanvasContext,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fill: string,
  rounded: boolean,
  flatBottom = false,
  customRadius?: number
) {
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw <= 0 || rh <= 0) return;
  ctx.fillStyle = fill;
  if (!rounded) {
    ctx.fillRect(x0, y0, rw, rh);
    return;
  }
  let r = Math.min(rw, rh) / 2.0;
  if (customRadius !== undefined) r = Math.min(r, customRadius);
  ctx.beginPath();
  if (flatBottom) {
    ctx.moveTo(x0, y1);
    ctx.lineTo(x0, y0 + r);
    ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
    ctx.lineTo(x1 - r, y0);
    ctx.quadraticCurveTo(x1, y0, x1, y0 + r);
    ctx.lineTo(x1, y1);
    ctx.closePath();
  } else {
    ctx.moveTo(x0 + r, y0);
    ctx.lineTo(x1 - r, y0);
    ctx.quadraticCurveTo(x1, y0, x1, y0 + r);
    ctx.lineTo(x1, y1 - r);
    ctx.quadraticCurveTo(x1, y1, x1 - r, y1);
    ctx.lineTo(x0 + r, y1);
    ctx.quadraticCurveTo(x0, y1, x0, y1 - r);
    ctx.lineTo(x0, y0 + r);
    ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
    ctx.closePath();
  }
  ctx.fill();
}

function paintBackground(ctx: AnyCanvasContext, w: number, h: number, th: ResolvedTheme, transparent: boolean) {
  if (transparent) {
    ctx.clearRect(0, 0, w, h);
    return;
  }
  if (th.bg2) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, rgbCss(th.bg));
    grad.addColorStop(1, rgbCss(th.bg2));
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = rgbCss(th.bg);
  }
  ctx.fillRect(0, 0, w, h);
}

function createColorFill(
  ctx: AnyCanvasContext,
  mode: ColorMode,
  th: ResolvedTheme,
  base: number,
  ext: number,
  x0: number,
  x1: number,
  h: number,
  mirror: boolean
): string | CanvasGradient {
  if (mode === 'solid') return rgbCss(th.main);
  if (mode === 'gradient') {
    if (mirror) {
      const topY = Math.max(0, base - ext);
      const botY = Math.min(h, base + ext);
      const grad = ctx.createLinearGradient(0, topY, 0, botY);
      grad.addColorStop(0, rgbCss(th.accent));
      grad.addColorStop(0.5, rgbCss(th.main));
      grad.addColorStop(1, rgbCss(th.accent));
      return grad;
    }
    const grad = ctx.createLinearGradient(0, base, 0, Math.max(0, base - ext));
    grad.addColorStop(0, rgbCss(th.main));
    grad.addColorStop(1, rgbCss(th.accent));
    return grad;
  }
  const grad = ctx.createLinearGradient(x0, 0, Math.max(x0 + 1, x1), 0);
  if (mode === 'rainbow') {
    const stops = 12;
    for (let i = 0; i <= stops; i++) {
      const t = i / stops;
      grad.addColorStop(t, rgbCss(hueColor(t)));
    }
  } else {
    grad.addColorStop(0, rgbCss(th.main));
    grad.addColorStop(1, rgbCss(th.accent));
  }
  return grad;
}

function barGeom(mirror: boolean, lv: number, full: number, cy: number, minh: number): [number, number] {
  const ht = Math.max(minh, lv * full);
  if (mirror) {
    return [cy - ht / 2.0, cy + ht / 2.0];
  }
  const base = cy + full / 2.0;
  return [base - ht, base];
}

export function createRenderContext(
  samples: Int16Array,
  sr: number,
  style: StyleName,
  cfg: WaveformConfig,
  themeName: string,
  name: string,
  transparent: boolean,
  analysisCache?: Map<string, any>,
  precomputed?: PrecomputedDsp
): RenderContext {
  const [W, H] = parseSize(cfg.size);
  const fps = clamp(cfg.fps, 2, 60);
  const nframes = Math.max(2, Math.floor((samples.length / sr) * fps));
  const dur = nframes / fps;
  const th = resolveTheme(cfg, themeName);
  const { vis, an } = styleParams(cfg, style);
  const eng = ENGINE[style];

  const isCrisp =
    eng === 'fence' &&
    !vis.rounded &&
    !vis.dots &&
    !vis.segments &&
    !cfg.text.enabled &&
    !cfg.progress_bar.enabled;

  const SS = isCrisp ? 1 : Math.max(1, Math.min(3, Math.round(cfg.smooth)));
  const w = W * SS;
  const h = H * SS;
  const lay = cfg.layout;
  const pb = cfg.progress_bar;
  const tx = cfg.text;
  const barH = pb.enabled ? Math.max(SS, Math.floor(h * pb.height)) : 0;
  const txPos = tx.position || 'top-left';
  const txIsTop = tx.enabled && (txPos === 'top' || txPos.startsWith('top-'));
  const txIsBottom = tx.enabled && (txPos === 'bottom' || txPos.startsWith('bottom-'));
  const fontPx = tx.enabled ? Math.max(10, Math.floor(h * tx.size)) : 0;
  const textPadY = Math.max(SS * 2, Math.floor(h * 0.025));
  const textWaveGap = Math.max(SS * 4, Math.floor(h * 0.04));
  const textBandH = tx.enabled ? Math.ceil(fontPx * 1.15) + textPadY + textWaveGap : 0;
  const pbTop = pb.enabled && pb.position === 'top' ? barH + SS * 2 : 0;
  const pbBot = pb.enabled && pb.position === 'bottom' ? barH + SS * 2 : 0;

  let reserveTop = pbTop + (txIsTop ? textBandH : 0);
  let reserveBot = pbBot + (txIsBottom ? textBandH : 0);
  const maxReserve = h * 0.72;
  if (reserveTop + reserveBot > maxReserve) {
    const scale = maxReserve / (reserveTop + reserveBot);
    reserveTop *= scale;
    reserveBot *= scale;
  }
  const availH = Math.max(h * 0.28, h - reserveTop - reserveBot);
  const safeCy = reserveTop + availH / 2.0;

  const cache = analysisCache || new Map<string, any>();

  const getCachedSpec = (n: number): ArrayLike<number>[] => {
    if (precomputed?.levels && precomputed.levels[0]?.length === n && precomputed.levels.length === nframes) {
      return precomputed.levels;
    }
    const key = `spec:${n}:${fps.toFixed(3)}:${nframes}:${JSON.stringify(an)}`;
    if (!cache.has(key)) {
      cache.set(key, spectrumLevels(samples, sr, nframes, fps, an, n, getTierSpec(an.precision, dur)));
    }
    return cache.get(key);
  };

  const getCachedRms = (): number[] => {
    if (precomputed?.loud && precomputed.loud.length === nframes) {
      return precomputed.loud;
    }
    const key = `rms:${fps.toFixed(3)}:${nframes}:${JSON.stringify(an)}`;
    if (!cache.has(key)) {
      cache.set(key, rmsLevels(samples, sr, nframes, fps, an));
    }
    return cache.get(key);
  };

  let drawEngine: (ctx: AnyCanvasContext, k: number) => void;

  if (eng === 'fence') {
    const n = Math.max(4, Math.round(vis.count));
    const S = Math.max(0, Math.round(vis.segments));
    const levels = getCachedSpec(n);
    const caps = vis.caps ? capRows(levels, fps, vis.cap_hold, vis.cap_fall) : null;
    const marginPx = Math.floor(W * lay.margin);
    const pitchPx = Math.max(2, Math.floor((W - 2 * marginPx) / n));
    const barPx = Math.max(1, Math.round(pitchPx * vis.width));
    const xStart = Math.floor((W - n * pitchPx) / 2);
    const xs = Array.from({ length: n }, (_, i) => (xStart + i * pitchPx + Math.floor((pitchPx - barPx) / 2)) * SS);
    const bw = barPx * SS;
    const mirror = Boolean(vis.mirror);
    const full = Math.round((availH * lay.height) / (2 * SS)) * 2 * SS;
    const cy = Math.floor(safeCy / SS) * SS;
    const ext = mirror ? full / 2 : full;
    const base = mirror ? cy : cy + full / 2;
    const stub = Math.max(vis.min_height * availH, 2 * SS);
    const capH = Math.max(2 * SS, Math.floor(vis.cap_height * h));
    const rounded = Boolean(vis.rounded || vis.dots);
    const segPitch = S ? ext / S : 0;
    const segH = S ? segPitch * (1 - vis.segment_gap) : 0;
    const segR = vis.dots ? undefined : Math.min(bw, segH) * 0.25;

    const getBlock = (j: number, x0: number, up: boolean): [number, number, number, number] => {
      let y0: number;
      let y1: number;
      if (mirror) {
        const off = j * segPitch + (segPitch - segH) / 2.0;
        if (up) {
          y0 = base - off - segH;
          y1 = base - off;
        } else {
          y0 = base + off;
          y1 = base + off + segH;
        }
      } else {
        y1 = base - j * segPitch - (segPitch - segH) / 2.0;
        y0 = y1 - segH;
      }
      if (vis.dots) {
        const d = Math.min(bw, segH);
        const xc = x0 + bw / 2.0;
        const yc = (y0 + y1) / 2.0;
        return [xc - d / 2.0, yc - d / 2.0, xc + d / 2.0, yc + d / 2.0];
      }
      return [x0, y0, x0 + bw, y1];
    };

    drawEngine = (ctx, k) => {
      const lv = levels[Math.min(k, levels.length - 1)];
      if (vis.baseline) {
        const yb = mirror ? base : base + SS * 2;
        ctx.strokeStyle = rgbCss(th.dim);
        ctx.lineWidth = SS;
        ctx.beginPath();
        ctx.moveTo(xs[0], yb);
        ctx.lineTo(xs[xs.length - 1] + bw, yb);
        ctx.stroke();
      }
      if (S && vis.show_unlit) {
        const dimCol = rgbCss(th.dim);
        const dirs = mirror ? [true, false] : [true];
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < S; j++) {
            for (const up of dirs) {
              const [bx0, by0, bx1, by1] = getBlock(j, xs[i], up);
              drawRoundedRect(ctx, bx0, by0, bx1, by1, dimCol, rounded, false, segR);
            }
          }
        }
      }
      const fillBrush = createColorFill(
        ctx,
        vis.color_mode,
        th,
        base,
        ext,
        xStart * SS,
        (xStart + n * pitchPx) * SS,
        h,
        mirror
      );
      ctx.fillStyle = fillBrush;
      const dirs = mirror ? [true, false] : [true];
      for (let i = 0; i < n; i++) {
        const x0 = xs[i];
        if (S) {
          const lit = Math.min(S, Math.floor(lv[i] * S + 0.5));
          for (let j = 0; j < lit; j++) {
            for (const up of dirs) {
              const [bx0, by0, bx1, by1] = getBlock(j, x0, up);
              drawRoundedRect(ctx, bx0, by0, bx1, by1, fillBrush as any, rounded, false, segR);
            }
          }
        } else {
          const ht = Math.round(Math.max(stub, lv[i] * ext) / SS) * SS;
          if (mirror) {
            drawRoundedRect(ctx, x0, base - ht, x0 + bw, base + ht, fillBrush as any, rounded, false);
          } else {
            drawRoundedRect(ctx, x0, base - ht, x0 + bw, base, fillBrush as any, rounded, true);
          }
        }
      }
      if (caps) {
        const cRow = caps[Math.min(k, caps.length - 1)];
        ctx.fillStyle = rgbCss(th.accent);
        for (let i = 0; i < n; i++) {
          const cl = cRow[i];
          if (cl > 0.02) {
            const ch = cl * ext;
            for (const up of dirs) {
              const yc = up || !mirror ? base - ch - capH : base + ch;
              ctx.fillRect(xs[i], yc, bw, capH);
            }
          }
        }
      }
    };
  } else if (eng === 'radial') {
    const n = Math.max(8, Math.round(vis.count));
    const nb = vis.mirror ? Math.ceil(n / 2) : n;
    const levels = getCachedSpec(nb);
    const cx = w / 2.0;
    const cy = safeCy;
    const maxSafeR = Math.max(
      8 * SS,
      Math.min(cx - SS * 1.5, cy - reserveTop - SS * 1.5, h - reserveBot - cy - SS * 1.5)
    );
    const R = Math.min(maxSafeR, (Math.min(w, availH) / 2.0) * clamp(lay.height, 0.2, 1.0));
    const innerFrac = clamp(vis.inner, 0.04, 0.9);
    const r0 = R * innerFrac;
    const spacingAtR0 = (2 * Math.PI * Math.max(r0, SS * 4)) / n;
    const rawBw = spacingAtR0 * clamp(vis.width, 0.05, 1.0);
    const bw = Math.max(SS * 1.0, Math.min(rawBw, Math.max(SS * 2, spacingAtR0 * 0.95), R * 0.22));
    const capPad = vis.rounded ? bw * 0.5 : 0;
    const availOuter = Math.max(SS * 3, R - r0 - capPad);
    const lmax = Math.max(SS * 3, Math.min(R * clamp(vis.length, 0.08, 1.0), availOuter));
    const minl = Math.min(lmax, Math.max(vis.min_height * lmax, Math.min(lmax * 0.45, bw * 0.5)));
    const mode: ColorMode = vis.color_mode;

    drawEngine = (ctx, k) => {
      if (vis.ring) {
        ctx.strokeStyle = rgbCss(th.dim);
        ctx.lineWidth = Math.max(1, SS);
        ctx.beginPath();
        ctx.arc(cx, cy, r0, 0, Math.PI * 2);
        ctx.stroke();
      }
      const lv = levels[Math.min(k, levels.length - 1)];
      const rot = ((vis.spin * k) / fps) * (Math.PI / 180);
      for (let i = 0; i < n; i++) {
        const j = !vis.mirror || i < nb ? i : n - 1 - i;
        const val = clamp(lv[j] ?? 0, 0, 1);
        const L = Math.max(minl, val * lmax);
        const ang = -Math.PI / 2.0 + (2 * Math.PI * i) / n + rot;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const x0 = cx + r0 * ca;
        const y0 = cy + r0 * sa;
        const x1 = cx + (r0 + L) * ca;
        const y1 = cy + (r0 + L) * sa;
        const nx = (-sa * bw) / 2.0;
        const ny = (ca * bw) / 2.0;
        let col = th.main;
        if (mode === 'gradient') col = mix(th.main, th.accent, val);
        else if (mode === 'rainbow') col = hueColor(i / n);
        else if (mode === 'freq') col = mix(th.main, th.accent, j / Math.max(1, nb - 1));
        ctx.fillStyle = rgbCss(col);
        ctx.beginPath();
        ctx.moveTo(x0 + nx, y0 + ny);
        ctx.lineTo(x0 - nx, y0 - ny);
        ctx.lineTo(x1 - nx, y1 - ny);
        ctx.lineTo(x1 + nx, y1 + ny);
        ctx.closePath();
        ctx.fill();
        if (vis.rounded) {
          ctx.beginPath();
          ctx.arc(x1, y1, bw / 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
  } else if (eng === 'siri') {
    const loud = getCachedRms();
    const margin = Math.floor(w * lay.margin);
    const cy = safeCy;
    const baseW = (vis.thickness || Math.max(2.5, H / 45.0)) * SS;
    const maxHalfSpan = Math.max(SS * 4, (availH * lay.height) / 2.0 - baseW * 0.65);
    const amp = maxHalfSpan * vis.amplitude;
    const L = Math.max(1, Math.round(vis.layers));
    const span = Math.max(1, w - 2 * margin);
    const xs: number[] = [];
    const env: number[] = [];
    for (let x = margin; x <= w - margin; x += 2 * SS) {
      xs.push(x);
      env.push(Math.pow(Math.sin((Math.PI * (x - margin)) / span), vis.sharpness));
    }
    const cols = Array.from({ length: L }, (_, l) =>
      vis.color_mode === 'solid' ? th.main : mix(th.main, th.accent, l / Math.max(1, L - 1))
    );

    drawEngine = (ctx, k) => {
      const t = k / fps;
      const lvl = loud[Math.min(k, loud.length - 1)];
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (let l = L - 1; l >= 0; l--) {
        const f = vis.waves * (0.75 + 0.3 * l);
        const ph = l * 1.9 + vis.speed * t * (1.3 + 0.55 * l);
        const a = amp * (0.12 + 0.88 * lvl) * (1.0 - 0.14 * l);
        ctx.strokeStyle = rgbCss(cols[l]);
        ctx.lineWidth = Math.max(1, baseW * (1.25 - 0.12 * l));
        ctx.beginPath();
        for (let idx = 0; idx < xs.length; idx++) {
          const x = xs[idx];
          const u = (x - margin) / span;
          const y =
            Math.sin(2 * Math.PI * f * u + ph) +
            0.35 * Math.sin(2 * Math.PI * f * 2.1 * u - 1.3 * ph);
          const py = cy + (a * env[idx] * y) / 1.35;
          if (idx === 0) ctx.moveTo(x, py);
          else ctx.lineTo(x, py);
        }
        ctx.stroke();
      }
    };
  } else if (eng === 'area') {
    const n = Math.max(8, Math.round(vis.count));
    const levels = getCachedSpec(n);
    const margin = Math.floor(w * lay.margin);
    const x0 = margin;
    const x1 = w - margin;
    const full = availH * lay.height;
    const cy = safeCy;
    const mirror = Boolean(vis.mirror);
    const ext = mirror ? full / 2.0 : full;
    const base = mirror ? cy : cy + full / 2.0;
    const xs: number[] = [];
    for (let x = x0; x <= x1; x += 2 * SS) xs.push(x);
    if (xs[xs.length - 1] !== x1) xs.push(x1);
    const idxMap = xs.map((x) => {
      const p = ((x - x0) / Math.max(1, x1 - x0)) * (n - 1);
      const i = Math.min(Math.floor(p), n - 2);
      const f = p - i;
      return [i, f * f * (3 - 2 * f)] as const;
    });
    const olw = Math.max(1, vis.outline_width * SS);
    const ocol = vis.color_mode === 'solid' ? th.accent : th.main;

    drawEngine = (ctx, k) => {
      if (vis.baseline) {
        ctx.strokeStyle = rgbCss(th.dim);
        ctx.lineWidth = SS;
        ctx.beginPath();
        ctx.moveTo(x0, base);
        ctx.lineTo(x1, base);
        ctx.stroke();
      }
      const lv = levels[Math.min(k, levels.length - 1)];
      const hs = idxMap.map(([i, f]) => (lv[i] * (1 - f) + lv[i + 1] * f) * ext);
      if (vis.fill) {
        ctx.fillStyle = createColorFill(ctx, vis.color_mode, th, base, ext, x0, x1, h, mirror);
        ctx.beginPath();
        for (let i = 0; i < xs.length; i++) {
          const py = base - Math.max(1.0, hs[i]);
          if (i === 0) ctx.moveTo(xs[i], py);
          else ctx.lineTo(xs[i], py);
        }
        if (mirror) {
          for (let i = xs.length - 1; i >= 0; i--) {
            ctx.lineTo(xs[i], base + Math.max(1.0, hs[i]));
          }
        } else {
          ctx.lineTo(xs[xs.length - 1], base);
          ctx.lineTo(xs[0], base);
        }
        ctx.closePath();
        ctx.fill();
      }
      if (vis.outline && olw > 0) {
        ctx.strokeStyle = rgbCss(ocol);
        ctx.lineWidth = olw;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < xs.length; i++) {
          const py = base - Math.max(1.0, hs[i]);
          if (i === 0) ctx.moveTo(xs[i], py);
          else ctx.lineTo(xs[i], py);
        }
        ctx.stroke();
        if (mirror) {
          ctx.beginPath();
          for (let i = 0; i < xs.length; i++) {
            const py = base + Math.max(1.0, hs[i]);
            if (i === 0) ctx.moveTo(xs[i], py);
            else ctx.lineTo(xs[i], py);
          }
          ctx.stroke();
        }
      }
    };
  } else if (eng === 'bars') {
    const sc = cfg.bars;
    const margin = Math.floor(w * lay.margin);
    const n = sc.count || Math.max(8, Math.floor((w - 2 * margin) / (w / 80.0)));
    const pitch = (w - 2 * margin) / n;
    const bw = Math.max(SS, pitch * sc.width);
    const peaks = precomputed?.peaks && precomputed.peaks.length === n ? precomputed.peaks : binPeaks(samples, n);
    const ref = precomputed?.ref ?? referenceLevel(peaks);
    const lv = peaks.map((p) => Math.min(1.0, Math.pow(Math.min(1.0, p / ref), sc.gamma) * sc.gain));
    const full = availH * lay.height;
    const cy = safeCy;
    const minh = Math.max(sc.min_height * availH, sc.rounded ? bw : 2 * SS);
    const rects = lv.map((v, i) => {
      const x0 = margin + i * pitch + (pitch - bw) / 2.0;
      const [y0, y1] = barGeom(sc.mirror, v, full, cy, minh);
      return [x0, y0, x0 + bw, y1] as const;
    });
    const played = lv.map((v) => rgbCss(sc.gradient ? mix(th.main, th.accent, v) : th.main));
    const dimCol = rgbCss(th.dim);
    const flat = !sc.mirror;
    const phW = sc.playhead_width * SS;
    const phY0 = Math.max(reserveTop, cy - full / 2 - availH * 0.03);
    const phY1 = Math.min(h - reserveBot, cy + full / 2 + availH * 0.03);

    drawEngine = (ctx, k) => {
      const prog = (k + 0.5) / nframes;
      const split = prog * n;
      for (let i = 0; i < n; i++) {
        const [x0, y0, x1, y1] = rects[i];
        if (i + 0.5 <= split) {
          drawRoundedRect(ctx, x0, y0, x1, y1, played[i], sc.rounded, flat);
        } else if (sc.show_unplayed) {
          drawRoundedRect(ctx, x0, y0, x1, y1, dimCol, sc.rounded, flat);
        }
      }
      if (sc.playhead && phW > 0) {
        const px = margin + prog * (w - 2 * margin);
        ctx.fillStyle = rgbCss(th.accent);
        ctx.fillRect(px - phW / 2.0, phY0, phW, phY1 - phY0);
      }
    };
  } else if (eng === 'scroll') {
    const sc = cfg.scroll;
    const bps = sc.bars_per_second;
    const nb = Math.max(1, Math.ceil(dur * bps));
    const peaks = precomputed?.peaks && precomputed.peaks.length === nb ? precomputed.peaks : binPeaks(samples, nb);
    const ref = precomputed?.ref ?? referenceLevel(peaks);
    const lv = peaks.map((p) => Math.min(1.0, Math.pow(Math.min(1.0, p / ref), sc.gamma) * sc.gain));
    const pitch = w / sc.bars_visible;
    const bw = Math.max(SS, pitch * sc.width);
    const now = w * sc.now_position;
    const full = availH * lay.height;
    const cy = safeCy;
    const minh = Math.max(sc.min_height * availH, sc.rounded ? bw : 2 * SS);
    const ys = lv.map((v) => barGeom(sc.mirror, v, full, cy, minh));
    const played = lv.map((v) => rgbCss(sc.gradient ? mix(th.main, th.accent, v) : th.main));
    const dimCol = rgbCss(th.dim);
    const flat = !sc.mirror;
    const phW = sc.playhead_width * SS;
    const phY0 = Math.max(reserveTop, cy - full / 2 - availH * 0.03);
    const phY1 = Math.min(h - reserveBot, cy + full / 2 + availH * 0.03);

    drawEngine = (ctx, k) => {
      const pos = (k / fps) * bps;
      const i0 = Math.max(0, Math.floor(pos - now / pitch) - 1);
      const i1 = Math.min(nb - 1, Math.ceil(pos + (w - now) / pitch) + 1);
      for (let i = i0; i <= i1; i++) {
        const x = now + (i + 0.5 - pos) * pitch;
        const past = x <= now;
        if (!past && !sc.show_unplayed) continue;
        drawRoundedRect(ctx, x - bw / 2.0, ys[i][0], x + bw / 2.0, ys[i][1], past ? played[i] : dimCol, sc.rounded, flat);
      }
      if (sc.playhead && phW > 0) {
        ctx.fillStyle = rgbCss(th.accent);
        ctx.fillRect(now - phW / 2.0, phY0, phW, phY1 - phY0);
      }
    };
  } else {
    // scope
    const sc = cfg.scope;
    const Lw = Math.max(64, Math.floor((sr * sc.window_ms) / 1000.0));
    const ref =
      precomputed?.ref ??
      referenceLevel(binPeaks(samples, Math.max(1, Math.floor((dur * 1000.0) / sc.window_ms))));
    const margin = Math.floor(w * lay.margin);
    const cy = safeCy;
    const xs = Array.from({ length: Lw }, (_, j) => margin + (j * (w - 2 * margin)) / (Lw - 1));
    const core = (sc.line_width || Math.max(2.5, H / 60.0)) * SS;
    const glow = core * sc.glow_size;
    const padStroke = sc.glow ? glow / 2 : core / 2;
    const amp = Math.max(SS * 4, (availH * lay.height) / 2.0 - padStroke * 0.5);
    const gain = sc.gain;

    drawEngine = (ctx, k) => {
      if (sc.baseline) {
        ctx.strokeStyle = rgbCss(th.dim);
        ctx.lineWidth = SS;
        ctx.beginPath();
        ctx.moveTo(margin, cy);
        ctx.lineTo(w - margin, cy);
        ctx.stroke();
      }
      const c0 = Math.floor((k / fps) * sr);
      let startIdx = 0;
      if (sc.trigger) {
        for (let i = 1; i < Lw && c0 + i < samples.length; i++) {
          if (samples[c0 + i - 1] < 0 && samples[c0 + i] >= 0) {
            startIdx = i;
            break;
          }
        }
      }
      const drawPath = () => {
        ctx.beginPath();
        for (let j = 0; j < Lw; j++) {
          const sIdx = c0 + startIdx + j;
          const val = sIdx < samples.length ? samples[sIdx] : 0;
          const py = cy - clamp((val / ref) * gain, -1.0, 1.0) * amp;
          if (j === 0) ctx.moveTo(xs[j], py);
          else ctx.lineTo(xs[j], py);
        }
        ctx.stroke();
      };
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (sc.glow) {
        ctx.strokeStyle = rgbCss(th.glow);
        ctx.lineWidth = glow;
        drawPath();
      }
      ctx.strokeStyle = rgbCss(th.main);
      ctx.lineWidth = core;
      drawPath();
      if (sc.core) {
        ctx.strokeStyle = rgbCss(th.accent);
        ctx.lineWidth = Math.max(1, core / 3.5);
        drawPath();
      }
    };
  }

  const drawOverlay = (ctx: AnyCanvasContext, k: number) => {
    const pb = cfg.progress_bar;
    const tx = cfg.text;
    const barH = Math.max(SS, Math.floor(h * pb.height));
    const barY = pb.position === 'bottom' ? h - barH : 0;
    if (pb.enabled) {
      ctx.fillStyle = rgbCss(th.dim);
      ctx.fillRect(0, barY, w, barH);
      ctx.fillStyle = rgbCss(th.prog);
      ctx.fillRect(0, barY, Math.floor((w * (k + 1)) / nframes), barH);
    }
    if (tx.enabled) {
      const totalStr = fmtTime(dur);
      const curStr = fmtTime(k / fps);
      const label = String(tx.content)
        .replace(/\{name\}/g, name)
        .replace(/\{time\}/g, curStr)
        .replace(/\{total\}/g, totalStr);
      const fontPx = Math.max(10, Math.floor(h * tx.size));
      ctx.font = `600 ${fontPx}px "Vazirmatn", "Noto Naskh Arabic", "Noto Sans", "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = rgbCss(th.text);
      const padx = Math.floor(w * Math.max(0.02, lay.margin));
      const topSafe = textPadY + pbTop;
      const botSafe = h - textPadY - pbBot;
      const pos = tx.position || 'top-left';
      const offX = w * clamp(tx.offset_x ?? 0, -0.5, 0.5);
      const offY = h * clamp(tx.offset_y ?? 0, -0.5, 0.5);

      const autoAlign: CanvasTextAlign =
        pos === 'left' || pos.endsWith('-left')
          ? 'left'
          : pos === 'right' || pos.endsWith('-right')
          ? 'right'
          : 'center';
      ctx.textAlign = tx.align && tx.align !== 'auto' ? tx.align : autoAlign;

      let px = w / 2;
      let py = h / 2;

      if (pos === 'custom') {
        ctx.textBaseline = 'middle';
        px = w * clamp(tx.x ?? 0.5, 0, 1) + offX;
        py = h * clamp(tx.y ?? 0.14, 0, 1) + offY;
        const padEdgeY = fontPx * 0.55;
        py = clamp(py, padEdgeY + (pb.enabled && pb.position === 'top' ? barH : 0), h - padEdgeY - (pb.enabled && pb.position === 'bottom' ? barH : 0));
        px = clamp(px, SS * 4, w - SS * 4);
      } else {
        if (pos === 'left' || pos.endsWith('-left')) px = padx;
        else if (pos === 'right' || pos.endsWith('-right')) px = w - padx;
        else px = w / 2;

        if (pos === 'top' || pos.startsWith('top-')) {
          ctx.textBaseline = 'top';
          py = topSafe;
        } else if (pos === 'bottom' || pos.startsWith('bottom-')) {
          ctx.textBaseline = 'bottom';
          py = botSafe;
        } else {
          ctx.textBaseline = 'middle';
          py = h / 2;
        }
        px = clamp(px + offX, SS * 2, w - SS * 2);
        py = clamp(py + offY, SS * 2, h - SS * 2);
      }
      ctx.fillText(label, px, py);
    }
  };

  return {
    W,
    H,
    w,
    h,
    SS,
    fps,
    nframes,
    dur,
    name,
    style,
    transparent,
    th,
    cfg,
    drawFrame: (ctx, k) => {
      paintBackground(ctx, w, h, th, transparent);
      drawEngine(ctx, k);
      drawOverlay(ctx, k);
    },
  };
}

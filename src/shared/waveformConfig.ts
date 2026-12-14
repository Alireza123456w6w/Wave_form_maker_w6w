export type RGB = [number, number, number];

export interface ThemeDef {
  bg: RGB;
  main: RGB;
  accent: RGB;
}

export interface CustomThemeHex {
  bg: string;
  main: string;
  accent: string;
}

export const STYLES = [
  'fence',
  'neon',
  'rounded',
  'formation',
  'pills',
  'led',
  'dots',
  'rainbow',
  'radial',
  'siri',
  'area',
  'bars',
  'scroll',
  'scope',
] as const;

export type StyleName = (typeof STYLES)[number];

export type EngineName = 'fence' | 'radial' | 'siri' | 'area' | 'bars' | 'scroll' | 'scope';

export const ENGINE: Record<StyleName, EngineName> = {
  fence: 'fence',
  neon: 'fence',
  rounded: 'fence',
  formation: 'fence',
  pills: 'fence',
  led: 'fence',
  dots: 'fence',
  rainbow: 'fence',
  radial: 'radial',
  siri: 'siri',
  area: 'area',
  bars: 'bars',
  scroll: 'scroll',
  scope: 'scope',
};

export const COLOR_MODES = ['solid', 'gradient', 'freq', 'rainbow'] as const;
export type ColorMode = (typeof COLOR_MODES)[number];

export const TEXT_POSITIONS = [
  'top-left',
  'top',
  'top-right',
  'left',
  'center',
  'right',
  'bottom-left',
  'bottom',
  'bottom-right',
  'custom',
] as const;
export type TextPosition = (typeof TEXT_POSITIONS)[number];
export type TextAlignMode = 'auto' | 'left' | 'center' | 'right';

export type PrecisionTierName = 'auto' | 'fast' | 'high' | 'ultra';

export interface TierSpec {
  sr: number;
  winN: number;
  osf: number;
  bassN: number;
  xover: number;
}

export const TIERS: Record<'fast' | 'medium' | 'high' | 'ultra', TierSpec> = {
  fast: { sr: 16000, winN: 1024, osf: 1, bassN: 0, xover: 0 },
  medium: { sr: 24000, winN: 1024, osf: 2, bassN: 0, xover: 0 },
  high: { sr: 32000, winN: 2048, osf: 2, bassN: 4096, xover: 250 },
  ultra: { sr: 44100, winN: 2048, osf: 2, bassN: 8192, xover: 300 },
};

export const THEMES: Record<string, ThemeDef> = {
  // neutral
  white: { bg: [0, 0, 0], main: [255, 255, 255], accent: [120, 200, 255] },
  mono: { bg: [10, 10, 12], main: [235, 235, 240], accent: [255, 60, 70] },
  gray: { bg: [16, 16, 16], main: [160, 160, 160], accent: [255, 255, 255] },
  steel: { bg: [12, 14, 18], main: [170, 185, 200], accent: [255, 255, 255] },
  midnight: { bg: [2, 2, 14], main: [110, 120, 200], accent: [230, 230, 255] },
  sand: { bg: [24, 18, 10], main: [240, 200, 140], accent: [255, 240, 210] },
  light: { bg: [245, 245, 248], main: [30, 30, 40], accent: [255, 60, 110] },
  paper: { bg: [250, 246, 238], main: [60, 50, 40], accent: [200, 60, 40] },
  // cool
  ice: { bg: [5, 13, 36], main: [0, 200, 255], accent: [255, 255, 255] },
  sky: { bg: [10, 20, 40], main: [120, 200, 255], accent: [255, 255, 255] },
  ocean: { bg: [2, 12, 24], main: [0, 170, 255], accent: [0, 255, 200] },
  aqua: { bg: [0, 16, 18], main: [0, 230, 210], accent: [180, 255, 250] },
  royal: { bg: [4, 6, 28], main: [80, 110, 255], accent: [200, 210, 255] },
  // green
  mint: { bg: [6, 20, 16], main: [110, 255, 190], accent: [230, 255, 240] },
  emerald: { bg: [0, 16, 10], main: [20, 200, 120], accent: [170, 255, 210] },
  forest: { bg: [6, 16, 8], main: [80, 200, 90], accent: [200, 255, 120] },
  toxic: { bg: [3, 16, 10], main: [60, 255, 130], accent: [210, 255, 60] },
  acid: { bg: [10, 14, 0], main: [190, 255, 0], accent: [255, 255, 100] },
  matrix: { bg: [0, 10, 0], main: [0, 255, 70], accent: [190, 255, 200] },
  // warm
  sunset: { bg: [28, 8, 24], main: [255, 140, 50], accent: [255, 60, 110] },
  lava: { bg: [20, 4, 0], main: [255, 80, 0], accent: [255, 210, 0] },
  fire: { bg: [16, 0, 0], main: [255, 40, 0], accent: [255, 230, 80] },
  gold: { bg: [14, 10, 4], main: [255, 190, 50], accent: [255, 245, 200] },
  copper: { bg: [20, 10, 6], main: [220, 130, 70], accent: [255, 220, 170] },
  crimson: { bg: [16, 6, 8], main: [255, 45, 75], accent: [255, 205, 200] },
  blood: { bg: [10, 0, 0], main: [200, 0, 20], accent: [255, 120, 120] },
  // pink / purple
  rose: { bg: [24, 4, 14], main: [255, 90, 150], accent: [255, 200, 220] },
  candy: { bg: [20, 10, 30], main: [255, 120, 220], accent: [120, 255, 240] },
  lavender: { bg: [14, 10, 28], main: [190, 160, 255], accent: [255, 210, 255] },
  ultraviolet: { bg: [10, 6, 34], main: [170, 90, 255], accent: [255, 80, 200] },
  // neon / retro
  neon: { bg: [18, 10, 42], main: [255, 62, 201], accent: [0, 229, 255] },
  cyber: { bg: [6, 0, 20], main: [0, 255, 200], accent: [255, 0, 160] },
  retro: { bg: [24, 10, 40], main: [255, 60, 160], accent: [255, 220, 0] },
  vapor: { bg: [30, 10, 50], main: [255, 120, 200], accent: [110, 200, 255] },
};

export const THEME_CATEGORIES: Record<string, string[]> = {
  'خنثی و کلاسیک': ['white', 'mono', 'gray', 'steel', 'midnight', 'sand', 'light', 'paper'],
  'سرد و اقیانوسی': ['ice', 'sky', 'ocean', 'aqua', 'royal'],
  'سبز و ماتریکس': ['mint', 'emerald', 'forest', 'toxic', 'acid', 'matrix'],
  'گرم و آتشین': ['sunset', 'lava', 'fire', 'gold', 'copper', 'crimson', 'blood'],
  'صورتی، بنفش و نئون': ['rose', 'candy', 'lavender', 'ultraviolet', 'neon', 'cyber', 'retro', 'vapor'],
};

export const THEME_FA: Record<string, string> = {
  white: 'سفید کلاسیک (مثل مرجع)',
  mono: 'سفید روی مشکی با تاکید قرمز',
  gray: 'خاکستری',
  steel: 'فولادی',
  midnight: 'نیمه‌شب',
  sand: 'شنی',
  light: 'زمینه روشن، میله تیره',
  paper: 'کاغذی',
  ice: 'یخی',
  sky: 'آسمانی',
  ocean: 'اقیانوس',
  aqua: 'فیروزه‌ای',
  royal: 'آبی سلطنتی',
  mint: 'نعنایی',
  emerald: 'زمردی',
  forest: 'جنگلی',
  toxic: 'سبز سمی',
  acid: 'لیمویی تند',
  matrix: 'ماتریکس',
  sunset: 'غروب',
  lava: 'گدازه',
  fire: 'آتش',
  gold: 'طلایی',
  copper: 'مسی',
  crimson: 'قرمز یاقوتی',
  blood: 'خونی',
  rose: 'رز',
  candy: 'آبنباتی',
  lavender: 'اسطوخودوس',
  ultraviolet: 'فرابنفش',
  neon: 'نئون',
  cyber: 'سایبر',
  retro: 'رترو',
  vapor: 'ویپورویو',
};

export const STYLE_FA: Record<StyleName, string> = {
  fence: 'نرده‌ای کلاسیک: میله‌های نازک (بم چپ، زیر راست) - مثل مرجع',
  neon: 'میله‌های درشت گرد با گرادیان و نشانگر قله',
  rounded: 'میله‌های گرد ساده',
  formation: 'میله‌های گرد که از وسط به بالا و پایین می‌روند',
  pills: 'چند قرص بزرگ',
  led: 'بلوک‌های LED مثل ولوم ضبط',
  dots: 'نقطه‌چین (ماتریس نقطه‌ای)',
  rainbow: 'میله‌های رنگین‌کمانی',
  radial: 'میله‌های دور دایره (اندازه‌ی مربعی بده)',
  siri: 'خطوط جاری و رنگی مثل سیری',
  area: 'منحنی نرم و پر شده',
  bars: 'کل موج صدا با خط پخش متحرک',
  scroll: 'میله‌هایی که از کنار یک خط رد می‌شوند',
  scope: 'اسیلوسکوپ (شکل واقعی موج)',
};

export interface FenceVis {
  count: number;
  width: number;
  rounded: boolean;
  mirror: boolean;
  segments: number;
  segment_gap: number;
  dots: boolean;
  show_unlit: boolean;
  color_mode: ColorMode;
  baseline: boolean;
  caps: boolean;
  cap_height: number;
  cap_hold: number;
  cap_fall: number;
  min_height: number;
}

export interface RadialVis {
  count: number;
  inner: number;
  length: number;
  width: number;
  rounded: boolean;
  mirror: boolean;
  spin: number;
  color_mode: ColorMode;
  ring: boolean;
  min_height: number;
}

export interface SiriVis {
  layers: number;
  amplitude: number;
  thickness: number;
  speed: number;
  waves: number;
  sharpness: number;
  color_mode: 'solid' | 'gradient';
}

export interface AreaVis {
  count: number;
  mirror: boolean;
  fill: boolean;
  outline: boolean;
  outline_width: number;
  color_mode: ColorMode;
  baseline: boolean;
}

export interface BarsVis {
  count: number;
  width: number;
  rounded: boolean;
  mirror: boolean;
  min_height: number;
  gamma: number;
  gain: number;
  gradient: boolean;
  show_unplayed: boolean;
  playhead: boolean;
  playhead_width: number;
}

export interface ScrollVis {
  bars_visible: number;
  bars_per_second: number;
  width: number;
  rounded: boolean;
  mirror: boolean;
  min_height: number;
  gamma: number;
  gain: number;
  gradient: boolean;
  show_unplayed: boolean;
  now_position: number;
  playhead: boolean;
  playhead_width: number;
}

export interface ScopeVis {
  window_ms: number;
  line_width: number;
  glow: boolean;
  glow_size: number;
  core: boolean;
  baseline: boolean;
  trigger: boolean;
  gain: number;
}

export interface AnalysisConfig {
  scale: 'linear' | 'log';
  min_freq: number;
  max_freq: number;
  tilt: number;
  floor_db: number;
  gain: number;
  attack_ms: number;
  release_ms: number;
  fft_size: number | null;
  precision: PrecisionTierName;
  balance: number;
  dynamics: number;
  punch: number;
  smooth_bands: number;
}

export interface WaveformConfig {
  style: StyleName;
  styles: StyleName[];
  theme: string;
  themes: string[];
  format: 'gif' | 'mov' | 'both';
  transparent: boolean | 'both';
  size: string;
  fps: number;
  seconds: number;
  start: number;
  loop: number;
  smooth: number;
  colors: {
    bg: string | null;
    bg2: string | null;
    main: string | null;
    accent: string | null;
    dim: string | null;
    glow: string | null;
    text: string | null;
  };
  custom_themes: Record<string, CustomThemeHex>;
  layout: {
    margin: number;
    height: number;
  };
  analysis: { [K in keyof AnalysisConfig]: AnalysisConfig[K] | null };
  fence: { [K in keyof FenceVis]: FenceVis[K] | null };
  radial: { [K in keyof RadialVis]: RadialVis[K] | null };
  siri: { [K in keyof SiriVis]: SiriVis[K] | null };
  area: { [K in keyof AreaVis]: AreaVis[K] | null };
  bars: BarsVis;
  scroll: ScrollVis;
  scope: ScopeVis;
  mov: {
    codec: 'qtrle' | 'prores' | 'png';
    audio: boolean | 'solid';
    repeat: number;
  };
  progress_bar: {
    enabled: boolean;
    position: 'bottom' | 'top';
    height: number;
    color: string | null;
  };
  text: {
    enabled: boolean;
    content: string;
    position: TextPosition;
    size: number;
    color: string | null;
    x: number;
    y: number;
    align: TextAlignMode;
    offset_x: number;
    offset_y: number;
  };
  output: {
    name: string;
  };
}

export const VIS_DEFAULTS = {
  fence: {
    count: 110,
    width: 0.7,
    rounded: false,
    mirror: false,
    segments: 0,
    segment_gap: 0.25,
    dots: false,
    show_unlit: true,
    color_mode: 'solid',
    baseline: false,
    caps: false,
    cap_height: 0.025,
    cap_hold: 0.12,
    cap_fall: 0.7,
    min_height: 0.012,
  } as FenceVis,
  radial: {
    count: 72,
    inner: 0.3,
    length: 0.62,
    width: 0.6,
    rounded: true,
    mirror: true,
    spin: 0.0,
    color_mode: 'gradient',
    ring: true,
    min_height: 0.03,
  } as RadialVis,
  siri: {
    layers: 4,
    amplitude: 0.85,
    thickness: 0.0,
    speed: 1.0,
    waves: 2.0,
    sharpness: 1.5,
    color_mode: 'gradient',
  } as SiriVis,
  area: {
    count: 64,
    mirror: false,
    fill: true,
    outline: true,
    outline_width: 2.5,
    color_mode: 'gradient',
    baseline: false,
  } as AreaVis,
};

export const AN_DEFAULTS: AnalysisConfig = {
  scale: 'log',
  min_freq: 40,
  max_freq: 7000,
  tilt: 3.0,
  floor_db: -50,
  gain: 1.0,
  attack_ms: 40,
  release_ms: 160,
  fft_size: null,
  precision: 'auto',
  balance: 0.0,
  dynamics: 0.4,
  punch: 0.3,
  smooth_bands: 0.15,
};

export const PRESETS: Partial<Record<StyleName, { vis?: Partial<FenceVis>; an?: Partial<AnalysisConfig> }>> = {
  fence: {
    an: {
      scale: 'linear',
      min_freq: 0,
      max_freq: 6000,
      tilt: 0.0,
      floor_db: -60,
      attack_ms: 30,
      release_ms: 130,
    },
  },
  neon: {
    vis: { count: 32, width: 0.7, rounded: true, color_mode: 'gradient', baseline: true, caps: true },
  },
  rounded: {
    vis: { count: 48, width: 0.6, rounded: true },
  },
  formation: {
    vis: { count: 40, width: 0.55, rounded: true, mirror: true, min_height: 0.04, color_mode: 'gradient' },
  },
  pills: {
    vis: { count: 20, width: 0.7, rounded: true, mirror: true, min_height: 0.1 },
    an: { floor_db: -45 },
  },
  led: {
    vis: { count: 28, width: 0.78, segments: 14, segment_gap: 0.28, color_mode: 'gradient', caps: true },
  },
  dots: {
    vis: { count: 26, width: 0.9, segments: 7, segment_gap: 0.2, dots: true, rounded: true, mirror: true },
  },
  rainbow: {
    vis: { count: 64, width: 0.6, rounded: true, color_mode: 'rainbow' },
  },
};

export function createDefaultConfig(): WaveformConfig {
  return {
    style: 'fence',
    styles: ['fence'],
    theme: 'white',
    themes: ['white'],
    format: 'both',
    transparent: 'both',
    size: '720x180',
    fps: 25,
    seconds: 0,
    start: 0,
    loop: 0,
    smooth: 2,
    colors: { bg: null, bg2: null, main: null, accent: null, dim: null, glow: null, text: null },
    custom_themes: {
      'my-theme': { bg: '#101820', main: '#fee715', accent: '#ffffff' },
    },
    layout: { margin: 0.03, height: 0.88 },
    analysis: {
      scale: null,
      min_freq: null,
      max_freq: null,
      tilt: null,
      floor_db: null,
      gain: null,
      attack_ms: null,
      release_ms: null,
      fft_size: null,
      precision: null,
      balance: null,
      dynamics: null,
      punch: null,
      smooth_bands: null,
    },
    fence: {
      count: null,
      width: null,
      rounded: null,
      mirror: null,
      segments: null,
      segment_gap: null,
      dots: null,
      show_unlit: null,
      color_mode: null,
      baseline: null,
      caps: null,
      cap_height: null,
      cap_hold: null,
      cap_fall: null,
      min_height: null,
    },
    radial: {
      count: null,
      inner: null,
      length: null,
      width: null,
      rounded: null,
      mirror: null,
      spin: null,
      color_mode: null,
      ring: null,
      min_height: null,
    },
    siri: {
      layers: null,
      amplitude: null,
      thickness: null,
      speed: null,
      waves: null,
      sharpness: null,
      color_mode: null,
    },
    area: {
      count: null,
      mirror: null,
      fill: null,
      outline: null,
      outline_width: null,
      color_mode: null,
      baseline: null,
    },
    bars: {
      count: 0,
      width: 0.62,
      rounded: true,
      mirror: true,
      min_height: 0.03,
      gamma: 0.8,
      gain: 1.0,
      gradient: false,
      show_unplayed: true,
      playhead: true,
      playhead_width: 2,
    },
    scroll: {
      bars_visible: 60,
      bars_per_second: 15,
      width: 0.62,
      rounded: true,
      mirror: true,
      min_height: 0.03,
      gamma: 0.8,
      gain: 1.0,
      gradient: false,
      show_unplayed: true,
      now_position: 0.5,
      playhead: true,
      playhead_width: 2,
    },
    scope: {
      window_ms: 45,
      line_width: 0,
      glow: true,
      glow_size: 3.2,
      core: true,
      baseline: true,
      trigger: true,
      gain: 1.0,
    },
    mov: { codec: 'qtrle', audio: 'solid', repeat: 1 },
    progress_bar: { enabled: false, position: 'bottom', height: 0.025, color: null },
    text: {
      enabled: false,
      content: '{name}  {time} / {total}',
      position: 'top-left',
      size: 0.11,
      color: null,
      x: 0.5,
      y: 0.14,
      align: 'auto',
      offset_x: 0,
      offset_y: 0,
    },
    output: { name: '{name}_{style}' },
  };
}

export function clamp(v: number, lo = 0, hi = 1): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  const f = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

export function rgbCss(c: RGB, alpha = 1): string {
  return alpha >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

export function rgbToHex(c: RGB): string {
  return (
    '#' +
    c
      .map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function parseColor(v: string | RGB | null | undefined): RGB | null {
  if (!v) return null;
  if (Array.isArray(v)) {
    return [clamp(Math.round(v[0]), 0, 255), clamp(Math.round(v[1]), 0, 255), clamp(Math.round(v[2]), 0, 255)];
  }
  const s = v.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(s)) {
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return [
      parseInt(s[0] + s[0], 16),
      parseInt(s[1] + s[1], 16),
      parseInt(s[2] + s[2], 16),
    ];
  }
  return null;
}

export function normalizeHexColor(v: string | RGB | null | undefined, fallback = '#ffffff'): string {
  const rgb = parseColor(v);
  if (rgb) return rgbToHex(rgb);
  const fb = parseColor(fallback);
  return fb ? rgbToHex(fb) : '#ffffff';
}

export function hueColor(t: number): RGB {
  const h = clamp(t) * 0.83 * 6;
  const i = Math.floor(h);
  const f = h - i;
  const q = 1 - f;
  let r = 0;
  let g = 0;
  let b = 0;
  switch (i % 6) {
    case 0:
      r = 1;
      g = f;
      break;
    case 1:
      r = q;
      g = 1;
      break;
    case 2:
      g = 1;
      b = f;
      break;
    case 3:
      g = q;
      b = 1;
      break;
    case 4:
      r = f;
      b = 1;
      break;
    case 5:
      r = 1;
      b = q;
      break;
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  if (s >= 3600) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function parseSize(s: string): [number, number] {
  const m = /^(\d{2,4})\s*[xX*×]\s*(\d{2,4})$/.exec(String(s).trim());
  if (!m) return [720, 180];
  let w = Math.max(120, Math.min(1920, parseInt(m[1], 10)));
  let h = Math.max(60, Math.min(1920, parseInt(m[2], 10)));
  w -= w % 2;
  h -= h % 2;
  return [w, h];
}

export function getTierSpec(precision: PrecisionTierName, durationSec?: number): TierSpec {
  if (precision === 'ultra') return TIERS.ultra;
  if (precision === 'fast') return TIERS.fast;
  if (precision === 'high') return TIERS.high;
  if (durationSec !== undefined && durationSec > 60) return TIERS.fast;
  if (durationSec !== undefined && durationSec > 20) return TIERS.medium;
  return TIERS.high;
}

export interface EffectiveStyleParams {
  vis: Record<string, any>;
  an: AnalysisConfig;
}

export function styleParams(cfg: WaveformConfig, style: StyleName): EffectiveStyleParams {
  const eng = ENGINE[style];
  if (eng === 'bars' || eng === 'scroll' || eng === 'scope') {
    return { vis: { ...cfg[eng] }, an: { ...AN_DEFAULTS } };
  }
  const vis: Record<string, any> = { ...VIS_DEFAULTS[eng] };
  const an: AnalysisConfig = { ...AN_DEFAULTS };
  const pre = PRESETS[style];
  if (pre?.vis) Object.assign(vis, pre.vis);
  if (pre?.an) Object.assign(an, pre.an);

  const userVis = cfg[eng] as Record<string, any>;
  for (const k of Object.keys(vis)) {
    if (userVis[k] !== null && userVis[k] !== undefined) {
      vis[k] = userVis[k];
    }
  }
  for (const k of Object.keys(an) as (keyof AnalysisConfig)[]) {
    const val = cfg.analysis[k];
    if (val !== null && val !== undefined) {
      (an as any)[k] = val;
    }
  }
  return { vis, an };
}

export interface ResolvedTheme {
  bg: RGB;
  bg2: RGB | null;
  main: RGB;
  accent: RGB;
  dim: RGB;
  glow: RGB;
  text: RGB;
  prog: RGB;
}

export function resolveTheme(cfg: WaveformConfig, themeName: string): ResolvedTheme {
  let base: ThemeDef = THEMES.white;
  if (themeName in THEMES) {
    base = THEMES[themeName];
  } else if (cfg.custom_themes && cfg.custom_themes[themeName]) {
    const ct = cfg.custom_themes[themeName];
    base = {
      bg: parseColor(ct.bg) || [0, 0, 0],
      main: parseColor(ct.main) || [255, 255, 255],
      accent: parseColor(ct.accent) || [120, 200, 255],
    };
  }
  const uBg = parseColor(cfg.colors.bg);
  const uBg2 = parseColor(cfg.colors.bg2);
  const uMain = parseColor(cfg.colors.main);
  const uAccent = parseColor(cfg.colors.accent);
  const uDim = parseColor(cfg.colors.dim);
  const uGlow = parseColor(cfg.colors.glow);
  const uText = parseColor(cfg.colors.text);
  const uProg = parseColor(cfg.progress_bar.color);
  const uTextOverride = parseColor(cfg.text.color);

  const bg = uBg || base.bg;
  const main = uMain || base.main;
  let accent = uAccent || base.accent;
  if (uMain && !uAccent) {
    accent = mix(uMain, [255, 255, 255], 0.6);
  }
  return {
    bg,
    bg2: uBg2,
    main,
    accent,
    dim: uDim || mix(bg, main, 0.3),
    glow: uGlow || mix(bg, main, 0.35),
    text: uTextOverride || uText || main,
    prog: uProg || accent,
  };
}

export function cleanStem(name: string): string {
  const base = name.replace(/\.[^/.]+$/, '');
  return base.replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50) || 'audio';
}

export function buildExportConfigJson(cfg: WaveformConfig) {
  return {
    config_version: 5,
    style: cfg.styles.length > 1 ? cfg.styles : cfg.style,
    theme: cfg.themes.length > 1 ? cfg.themes : cfg.theme,
    format: cfg.format,
    guide: true,
    transparent: cfg.transparent,
    size: cfg.size,
    fps: cfg.fps,
    seconds: cfg.seconds,
    start: cfg.start,
    loop: cfg.loop,
    smooth: cfg.smooth,
    max_frames: 20000,
    colors: cfg.colors,
    custom_themes: cfg.custom_themes,
    layout: cfg.layout,
    analysis: cfg.analysis,
    fence: cfg.fence,
    radial: cfg.radial,
    siri: cfg.siri,
    area: cfg.area,
    bars: cfg.bars,
    scroll: cfg.scroll,
    scope: cfg.scope,
    mov: cfg.mov,
    progress_bar: cfg.progress_bar,
    text: { ...cfg.text, font: null },
    output: { name: cfg.output.name, skip_existing: false },
  };
}

export function generateCliCommand(cfg: WaveformConfig, filename = 'song.mp3'): string {
  const parts: string[] = ['python waveform_gif.py'];
  if (filename) parts.push(`"${filename}"`);
  const styleArg = cfg.styles.length > 1 ? cfg.styles.join(',') : cfg.style;
  if (styleArg !== 'fence') parts.push(`--style ${styleArg}`);
  const themeArg = cfg.themes.length > 1 ? cfg.themes.join(',') : cfg.theme;
  if (themeArg !== 'white') parts.push(`--theme ${themeArg}`);
  if (cfg.format !== 'both') parts.push(`--format ${cfg.format}`);
  if (cfg.transparent === true) parts.push('--transparent');
  if (cfg.transparent === false) parts.push('--solid');
  if (cfg.size !== '720x180') parts.push(`--size ${cfg.size}`);
  if (cfg.fps !== 25) parts.push(`--fps ${cfg.fps}`);
  if (cfg.seconds > 0) parts.push(`--seconds ${cfg.seconds}`);
  if (cfg.start > 0) parts.push(`--start ${cfg.start}`);
  if (cfg.colors.main) parts.push(`--color ${cfg.colors.main.replace('#', '')}`);
  if (cfg.colors.accent) parts.push(`--accent ${cfg.colors.accent.replace('#', '')}`);
  if (cfg.colors.bg) parts.push(`--bg ${cfg.colors.bg.replace('#', '')}`);

  const defaults = createDefaultConfig();
  const diffSet = (prefix: string, obj: Record<string, any>, defObj: Record<string, any>) => {
    for (const [k, v] of Object.entries(obj)) {
      if (v !== defObj[k] && v !== null && v !== undefined) {
        parts.push(`--set ${prefix}.${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`);
      }
    }
  };
  diffSet('analysis', cfg.analysis, defaults.analysis);
  const eng = ENGINE[cfg.style];
  if (eng === 'fence' || eng === 'radial' || eng === 'siri' || eng === 'area') {
    diffSet(eng, cfg[eng], defaults[eng]);
  } else {
    diffSet(eng, cfg[eng], defaults[eng]);
  }
  if (cfg.mov.codec !== 'qtrle') parts.push(`--set mov.codec=${cfg.mov.codec}`);
  if (cfg.mov.audio !== 'solid') parts.push(`--set mov.audio=${cfg.mov.audio}`);
  if (cfg.mov.repeat !== 1) parts.push(`--set mov.repeat=${cfg.mov.repeat}`);
  if (cfg.progress_bar.enabled) parts.push('--set progress_bar.enabled=true');
  if (cfg.text.enabled) parts.push('--set text.enabled=true');

  return parts.join(' ');
}

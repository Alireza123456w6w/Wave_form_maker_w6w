import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileAudio,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Upload,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  ENGINE,
  STYLES,
  STYLE_FA,
  StyleName,
  THEMES,
  THEME_FA,
  WaveformConfig,
  clamp,
  fmtTime,
  parseSize,
  rgbToHex,
  styleParams,
} from '../shared/waveformConfig.ts';
import { Lang, STYLE_EN, THEME_EN, UI_TEXT } from '../shared/i18n.ts';
import { PrecomputedDsp, buildDspCacheKey } from '../shared/waveformDsp.ts';
import { createRenderContext } from '../shared/waveformRenderer.ts';
import { computeDspParallel } from '../utils/parallelDsp.ts';
import { assetUrl } from '../utils/audioClient.ts';

type StageBackdrop = 'solid' | 'transparent' | 'white';

const persistentDspCache = new Map<string, PrecomputedDsp>();
let cachedMediaKey: string | null = null;

export function clearPersistentDspCache() {
  persistentDspCache.clear();
  cachedMediaKey = null;
}

interface LivePreviewStageProps {
  lang: Lang;
  mediaKey: string;
  samples: Int16Array;
  sampleRate: number;
  audioUrl: string;
  mediaName: string;
  isDemo: boolean;
  totalDuration: number;
  config: WaveformConfig;
  onChangeConfig: (updater: (prev: WaveformConfig) => WaveformConfig) => void;
  onUploadFile: (file: File) => void;
  isUploading: boolean;
  uploadProgress: number;
  uploadError: string | null;
  onResetToDemo: () => void;
  onGoToExport: () => void;
}

export const LivePreviewStage: React.FC<LivePreviewStageProps> = ({
  lang,
  mediaKey,
  samples,
  sampleRate,
  audioUrl,
  mediaName,
  isDemo,
  totalDuration,
  config,
  onChangeConfig,
  onUploadFile,
  isUploading,
  uploadProgress,
  uploadError,
  onResetToDemo,
  onGoToExport,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const dspCacheRef = useRef<Map<string, PrecomputedDsp>>(persistentDspCache);
  const cancelDspRef = useRef<(() => void) | null>(null);
  const reqIdRef = useRef<number>(0);
  const preTurboRef = useRef<{
    precision: WaveformConfig['analysis']['precision'];
    smooth: number;
    fps: number;
  } | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [cacheVersion, setCacheVersion] = useState(0);
  const [buildingKey, setBuildingKey] = useState<string | null>(null);
  const [buildProgress, setBuildProgress] = useState(0);
  const [dspError, setDspError] = useState<string | null>(null);
  const [backdrop, setBackdrop] = useState<StageBackdrop>(
    config.transparent === true ? 'transparent' : 'solid'
  );

  const t = UI_TEXT[lang].stage;

  useEffect(() => {
    if (config.transparent === true) setBackdrop('transparent');
    else if (config.transparent === false) setBackdrop('solid');
  }, [config.transparent]);

  // Clear persistent DSP cache only when switching to a different audio/video source
  if (cachedMediaKey !== mediaKey) {
    cachedMediaKey = mediaKey;
    dspCacheRef.current.clear();
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    setIsPlaying(false);
    setCurrentFrame(0);
    setDspError(null);
  }, [mediaKey]);

  // Cleanup active DSP workers on unmount
  useEffect(() => {
    return () => {
      cancelDspRef.current?.();
      cancelDspRef.current = null;
    };
  }, []);

  const [W, H] = useMemo(() => parseSize(config.size), [config.size]);
  const displayName = useMemo(() => mediaName.replace(/\.[^/.]+$/, ''), [mediaName]);
  const activeTheme = useMemo(() => {
    if (config.theme === 'random') return 'neon';
    return config.theme;
  }, [config.theme]);

  const fps = clamp(config.fps, 2, 60);
  const expectedNframes = Math.max(2, Math.floor((samples.length / sampleRate) * fps));
  const expectedDur = expectedNframes / fps;

  const cacheKey = useMemo(
    () => buildDspCacheKey(mediaKey, config.style, config, W),
    [mediaKey, config.style, config, W]
  );

  const cachedDsp = useMemo(() => {
    return dspCacheRef.current.get(cacheKey) || null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, cacheVersion]);

  const isBuilding = cachedDsp === null && buildingKey === cacheKey;

  // Build missing waveform DSP in parallel Web Workers, keeping finished styles cached in memory
  useEffect(() => {
    if (cachedDsp) {
      setBuildingKey((prev) => (prev === cacheKey ? null : prev));
      setBuildProgress(100);
      return;
    }

    setDspError(null);
    setBuildProgress(0);
    setBuildingKey(cacheKey);
    const requestId = ++reqIdRef.current;

    cancelDspRef.current?.();
    cancelDspRef.current = null;

    let cancelled = false;
    let cancelPool: (() => void) | null = null;

    computeDspParallel(
      samples,
      sampleRate,
      config.style,
      config,
      W,
      cacheKey,
      requestId,
      (pct) => {
        if (!cancelled && reqIdRef.current === requestId) {
          setBuildProgress(Math.max(0, Math.min(99, Math.round(pct))));
        }
      },
      (fn) => {
        cancelPool = fn;
        cancelDspRef.current = fn;
      }
    )
      .then((result) => {
        dspCacheRef.current.set(cacheKey, result);
        if (!cancelled && reqIdRef.current === requestId) {
          setBuildProgress(100);
          setBuildingKey(null);
          setCacheVersion((v) => v + 1);
        }
      })
      .catch((err: any) => {
        if (err?.message === 'cancelled') return;
        if (!cancelled && reqIdRef.current === requestId) {
          setBuildingKey(null);
          setDspError(err?.message || 'DSP error');
        }
      });

    return () => {
      cancelled = true;
      cancelPool?.();
    };
  }, [cacheKey, cachedDsp, samples, sampleRate, config, W]);

  // Only assemble renderCtx once cachedDsp is ready (takes <1ms, zero main-thread freeze)
  const renderCtx = useMemo(() => {
    if (!cachedDsp) return null;
    const isTr = backdrop !== 'solid';
    return createRenderContext(
      samples,
      sampleRate,
      config.style,
      config,
      activeTheme,
      displayName,
      isTr,
      undefined,
      cachedDsp
    );
  }, [cachedDsp, samples, sampleRate, config, activeTheme, displayName, backdrop]);

  useEffect(() => {
    if (renderCtx && currentFrame >= renderCtx.nframes) {
      setCurrentFrame(Math.max(0, renderCtx.nframes - 1));
    }
  }, [renderCtx, currentFrame]);

  const drawFrameAt = (k: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !renderCtx) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const clampedK = Math.max(0, Math.min(renderCtx.nframes - 1, k));

    if (renderCtx.SS > 1) {
      if (!offscreenRef.current) {
        offscreenRef.current = document.createElement('canvas');
      }
      const off = offscreenRef.current;
      if (off.width !== renderCtx.w || off.height !== renderCtx.h) {
        off.width = renderCtx.w;
        off.height = renderCtx.h;
      }
      const offCtx = off.getContext('2d');
      if (!offCtx) return;
      renderCtx.drawFrame(offCtx, clampedK);
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(off, 0, 0, W, H);
    } else {
      renderCtx.drawFrame(ctx, clampedK);
    }
  };

  useEffect(() => {
    if (renderCtx) {
      drawFrameAt(currentFrame);
    } else if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, W, H);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderCtx, currentFrame, W, H]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !renderCtx) return;

    let rafId = 0;
    const startSec = Math.max(0, config.start || 0);
    const clipDur = renderCtx.dur;

    const loop = () => {
      if (!audio.paused && !audio.ended) {
        let rel = audio.currentTime - startSec;
        if (rel < 0) {
          if (audio.readyState >= 1) audio.currentTime = startSec;
          rel = 0;
        }
        if (rel >= clipDur) {
          if (audio.readyState >= 1) audio.currentTime = startSec;
          rel = 0;
        }
        const k = Math.min(renderCtx.nframes - 1, Math.floor(rel * renderCtx.fps));
        setCurrentFrame(k);
        drawFrameAt(k);
        rafId = requestAnimationFrame(loop);
      }
    };

    if (isPlaying) {
      rafId = requestAnimationFrame(loop);
    }
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, renderCtx, config.start]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      const startSec = Math.max(0, config.start || 0);
      const dur = renderCtx?.dur ?? expectedDur;
      if (audio.readyState >= 1 && (audio.currentTime < startSec || audio.currentTime >= startSec + dur)) {
        audio.currentTime = startSec;
      }
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleScrub = (k: number) => {
    setCurrentFrame(k);
    drawFrameAt(k);
    const audio = audioRef.current;
    if (audio && audio.readyState >= 1) {
      const startSec = Math.max(0, config.start || 0);
      audio.currentTime = startSec + k / (renderCtx?.fps ?? fps);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  const themeKeys = Object.keys(THEMES);
  const { vis: effVis } = styleParams(config, config.style);
  const activeEngine = ENGINE[config.style];
  const nframesDisplay = renderCtx?.nframes ?? expectedNframes;
  const durDisplay = renderCtx?.dur ?? expectedDur;
  const fpsDisplay = renderCtx?.fps ?? fps;

  return (
    <div className="flex flex-col gap-5">
      <audio
        ref={audioRef}
        src={audioUrl}
        muted={isMuted}
        loop
        onLoadedMetadata={() => {
          const audio = audioRef.current;
          if (audio) {
            const startSec = Math.max(0, config.start || 0);
            if (startSec > 0 && startSec < audio.duration) {
              audio.currentTime = startSec;
            }
          }
        }}
        onEnded={() => setIsPlaying(false)}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
        onError={() => setIsPlaying(false)}
      />

      {/* Upload & Source Media Bar */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border px-4 py-3 transition-colors ${
          dragOver
            ? 'border-sky-500 bg-sky-500/10'
            : 'border-slate-800 bg-[#121722]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800/80 text-sky-400">
            <FileAudio className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-100 truncate">
              <span className="truncate">{isDemo ? t.demoTitle : mediaName}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400 tabular-nums font-mono">
              <span>{fmtTime(totalDuration)}</span>
              <span aria-hidden="true">·</span>
              <span>{W}×{H}</span>
              <span aria-hidden="true">·</span>
              <span>{config.fps} fps</span>
              <span aria-hidden="true">·</span>
              <span>
                {nframesDisplay} {t.framesLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {!isDemo && (
            <button
              type="button"
              onClick={onResetToDemo}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/60 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t.resetDemo}</span>
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.wma,.amr,.aiff,.aif,.mka,.mp4,.mov,.m4v,.mkv,.webm,.avi,.3gp,.flv,.ts,.mpg,.mpeg,.wmv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{isUploading ? t.uploading : t.uploadBtn}</span>
          </button>
          {(() => {
            const isTurbo =
              config.analysis.precision === 'fast' && config.smooth === 1 && config.fps <= 18;
            return (
              <button
                type="button"
                title={t.turboHint}
                onClick={() => {
                  if (!isTurbo) {
                    preTurboRef.current = {
                      precision: config.analysis.precision,
                      smooth: config.smooth,
                      fps: config.fps,
                    };
                    onChangeConfig((p) => ({
                      ...p,
                      analysis: { ...p.analysis, precision: 'fast' },
                      smooth: 1,
                      fps: Math.min(p.fps, 18),
                    }));
                  } else {
                    const saved = preTurboRef.current;
                    preTurboRef.current = null;
                    onChangeConfig((p) => ({
                      ...p,
                      analysis: { ...p.analysis, precision: saved ? saved.precision : null },
                      smooth: saved ? saved.smooth : 2,
                      fps: saved ? saved.fps : 25,
                    }));
                  }
                }}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isTurbo
                    ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                <span>{t.turboLabel}</span>
              </button>
            );
          })()}
          <button
            type="button"
            onClick={onGoToExport}
            className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t.goToExport}</span>
          </button>
        </div>
      </div>

      {(uploadError || dspError) && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
          {uploadError || dspError}
        </div>
      )}

      {isUploading && (
        <div className="rounded-xl border border-slate-800 bg-[#121722] px-4 py-3 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 text-slate-200 font-medium">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
              <span>{t.uploading}</span>
            </span>
            <span className="font-mono tabular-nums text-sky-300">
              {t.progressText(uploadProgress)}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-500 transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Main Live Canvas Viewport */}
      <div className="rounded-xl border border-slate-800 bg-[#121722] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-2.5">
          <div className="flex items-center gap-2.5 text-xs text-slate-300 min-w-0">
            <span className="font-semibold text-white font-mono">{config.style}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-400 truncate max-w-md">
              {lang === 'fa' ? STYLE_FA[config.style] : STYLE_EN[config.style]}
            </span>
            {cachedDsp ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 shrink-0">
                <Check className="h-3 w-3" />
                <span>{t.cachedLabel}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-sky-400 shrink-0 font-mono tabular-nums">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>
                  {t.buildingWaveform} ({buildProgress}%)
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-900/90 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => setBackdrop('solid')}
              className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                backdrop === 'solid'
                  ? 'bg-slate-700 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.bgSolid}
            </button>
            <button
              type="button"
              onClick={() => setBackdrop('transparent')}
              className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                backdrop === 'transparent'
                  ? 'bg-slate-700 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.bgTransparent}
            </button>
            <button
              type="button"
              onClick={() => setBackdrop('white')}
              className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                backdrop === 'white'
                  ? 'bg-slate-700 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.bgWhite}
            </button>
          </div>
        </div>

        <div
          className={`relative flex items-center justify-center p-6 min-h-[260px] transition-colors ${
            backdrop === 'transparent'
              ? 'checkerboard-bg'
              : backdrop === 'white'
              ? 'bg-white'
              : 'bg-[#080a0f]'
          }`}
        >
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            className={`block rounded shadow-2xl border border-white/5 transition-opacity ${
              isBuilding || !renderCtx ? 'opacity-20' : 'opacity-100'
            }`}
            style={{
              aspectRatio: `${W} / ${H}`,
              width: `min(100%, ${Math.round((380 * W) / Math.max(1, H))}px)`,
              height: 'auto',
            }}
          />

          {(isBuilding || !renderCtx) && !dspError && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#080a0f]/75 backdrop-blur-xs p-4">
              <div className="w-full max-w-sm flex flex-col items-center gap-3 rounded-xl border border-slate-700 bg-[#121722] px-6 py-5 shadow-xl text-center">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                  <span>{t.buildingWaveform}</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-500 transition-all duration-100"
                    style={{ width: `${buildProgress}%` }}
                  />
                </div>
                <div className="text-xs font-mono tabular-nums text-sky-300 font-medium">
                  {t.progressText(buildProgress)}
                </div>
                <p className="text-xs text-slate-400">{t.buildingHint}</p>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-slate-800/80 px-4 py-3 bg-[#0e131d]">
          <button
            type="button"
            disabled={!renderCtx}
            onClick={togglePlay}
            aria-label={isPlaying ? t.pause : t.play}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            aria-label={isMuted ? t.unmute : t.mute}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:text-white transition-colors"
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <div className="flex-1 flex items-center gap-3" dir="ltr">
            <span className="text-xs font-mono tabular-nums text-slate-400 w-10 text-right">
              {fmtTime(currentFrame / fpsDisplay)}
            </span>
            <input
              type="range"
              dir="ltr"
              style={{ direction: 'ltr' }}
              min={0}
              max={Math.max(1, nframesDisplay - 1)}
              value={Math.min(currentFrame, Math.max(1, nframesDisplay - 1))}
              disabled={!renderCtx}
              onChange={(e) => handleScrub(Number(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg disabled:opacity-50"
            />
            <span className="text-xs font-mono tabular-nums text-slate-400 w-10">
              {fmtTime(durDisplay)}
            </span>
          </div>
        </div>
      </div>

      {/* Quick Style, Modes & Theme Strip */}
      <div className="rounded-xl border border-slate-800 bg-[#121722] p-4 flex flex-col gap-4">
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-slate-200">{t.quickStylesTitle}</span>
            <span className="text-xs text-slate-400">
              {config.styles.length > 1
                ? t.queuedStyles(config.styles.length)
                : t.multiStyleHint}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
            {STYLES.map((st: StyleName) => {
              const active = config.style === st;
              const queued = config.styles.includes(st);
              return (
                <button
                  key={st}
                  type="button"
                  title={lang === 'fa' ? STYLE_FA[st] : STYLE_EN[st]}
                  onClick={() =>
                    onChangeConfig((prev) => {
                      const [pw, ph] = parseSize(prev.size);
                      const isWideOrTall = pw > ph * 1.25 || ph > pw * 1.25;
                      return {
                        ...prev,
                        style: st,
                        styles: [st],
                        size:
                          st === 'radial' && isWideOrTall
                            ? '500x500'
                            : st !== 'radial' && prev.size === '500x500'
                            ? '720x180'
                            : prev.size,
                      };
                    })
                  }
                  className={`flex flex-col items-center rounded-lg overflow-hidden transition-all cursor-pointer border ${
                    active
                      ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/50'
                      : queued
                      ? 'border-sky-500/40 bg-slate-800/80 hover:border-sky-400'
                      : 'border-slate-800 bg-[#0b0e14] hover:border-slate-600'
                  }`}
                >
                  <div className="w-full h-11 bg-[#080a0f] flex items-center justify-center p-1 border-b border-slate-800/70">
                    <img
                      src={assetUrl(`guide-gifs/style_${st}.gif`)}
                      alt={st}
                      referrerPolicy="no-referrer"
                      className="max-h-9 w-auto object-contain"
                    />
                  </div>
                  <span
                    className={`py-1.5 px-1 text-[11px] font-mono whitespace-nowrap ${
                      active ? 'text-sky-300 font-semibold' : 'text-slate-300'
                    }`}
                  >
                    {st}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Visual Color-Mode & Modifier GIF Strip */}
        <div className="border-t border-slate-800/80 pt-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-200">{t.modesTitle}</span>
            <span className="text-xs text-slate-400">{t.modesHint}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
            {(
              [
                {
                  id: 'solid',
                  label: 'solid',
                  gif: assetUrl('guide-gifs/mode_color_solid.gif'),
                  tr: false,
                  isActive:
                    (activeEngine === 'fence' || activeEngine === 'radial' || activeEngine === 'area' || activeEngine === 'siri') &&
                    effVis.color_mode === 'solid',
                  apply: (p: WaveformConfig) => ({
                    ...p,
                    fence: { ...p.fence, color_mode: 'solid' as const },
                    radial: { ...p.radial, color_mode: 'solid' as const },
                    area: { ...p.area, color_mode: 'solid' as const },
                    siri: { ...p.siri, color_mode: 'solid' as const },
                  }),
                },
                {
                  id: 'gradient',
                  label: 'gradient',
                  gif: assetUrl('guide-gifs/mode_color_gradient.gif'),
                  tr: false,
                  isActive:
                    (activeEngine === 'fence' || activeEngine === 'radial' || activeEngine === 'area' || activeEngine === 'siri') &&
                    effVis.color_mode === 'gradient',
                  apply: (p: WaveformConfig) => ({
                    ...p,
                    fence: { ...p.fence, color_mode: 'gradient' as const },
                    radial: { ...p.radial, color_mode: 'gradient' as const },
                    area: { ...p.area, color_mode: 'gradient' as const },
                    siri: { ...p.siri, color_mode: 'gradient' as const },
                  }),
                },
                {
                  id: 'freq',
                  label: 'freq',
                  gif: assetUrl('guide-gifs/mode_color_freq.gif'),
                  tr: false,
                  isActive:
                    (activeEngine === 'fence' || activeEngine === 'radial' || activeEngine === 'area') &&
                    effVis.color_mode === 'freq',
                  apply: (p: WaveformConfig) => ({
                    ...p,
                    fence: { ...p.fence, color_mode: 'freq' as const },
                    radial: { ...p.radial, color_mode: 'freq' as const },
                    area: { ...p.area, color_mode: 'freq' as const },
                  }),
                },
                {
                  id: 'rainbow',
                  label: 'rainbow',
                  gif: assetUrl('guide-gifs/mode_color_rainbow.gif'),
                  tr: false,
                  isActive:
                    (activeEngine === 'fence' || activeEngine === 'radial' || activeEngine === 'area') &&
                    effVis.color_mode === 'rainbow',
                  apply: (p: WaveformConfig) => ({
                    ...p,
                    fence: { ...p.fence, color_mode: 'rainbow' as const },
                    radial: { ...p.radial, color_mode: 'rainbow' as const },
                    area: { ...p.area, color_mode: 'rainbow' as const },
                  }),
                },
                {
                  id: 'mirror',
                  label: 'mirror',
                  gif: assetUrl('guide-gifs/mode_mirror_on.gif'),
                  tr: false,
                  isActive: Boolean(effVis.mirror),
                  apply: (p: WaveformConfig) => ({
                    ...p,
                    fence: { ...p.fence, mirror: !effVis.mirror },
                    radial: { ...p.radial, mirror: !effVis.mirror },
                    area: { ...p.area, mirror: !effVis.mirror },
                    bars: { ...p.bars, mirror: !p.bars.mirror },
                    scroll: { ...p.scroll, mirror: !p.scroll.mirror },
                  }),
                },
                {
                  id: 'transparent',
                  label: 'transparent',
                  gif: assetUrl('guide-gifs/mode_transparent.gif'),
                  tr: true,
                  isActive: config.transparent === true,
                  apply: (p: WaveformConfig) => ({
                    ...p,
                    transparent: p.transparent === true ? ('both' as const) : true,
                  }),
                },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeConfig(m.apply)}
                className={`flex flex-col items-center rounded-lg overflow-hidden border transition-colors cursor-pointer ${
                  m.isActive
                    ? 'border-sky-400 bg-sky-500/10'
                    : 'border-slate-800 bg-[#0b0e14] hover:border-sky-500/60'
                }`}
              >
                <div
                  className={`w-full h-10 flex items-center justify-center p-1 border-b border-slate-800/70 ${
                    m.tr ? 'checkerboard-bg' : 'bg-[#080a0f]'
                  }`}
                >
                  <img
                    src={m.gif}
                    alt={m.label}
                    referrerPolicy="no-referrer"
                    className="max-h-8 w-auto object-contain"
                  />
                </div>
                <span
                  className={`py-1 px-1 text-[11px] font-mono ${
                    m.isActive ? 'text-sky-300 font-semibold' : 'text-slate-300'
                  }`}
                >
                  {m.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-slate-800/80 pt-3">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-slate-200">{t.quickThemesTitle}</span>
            <span className="text-xs text-slate-400">
              {lang === 'fa' ? THEME_FA[activeTheme] || activeTheme : THEME_EN[activeTheme] || activeTheme}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {themeKeys.map((tName) => {
              const th = THEMES[tName];
              const active = config.theme === tName;
              const desc = lang === 'fa' ? THEME_FA[tName] : THEME_EN[tName];
              return (
                <button
                  key={tName}
                  type="button"
                  title={`${tName} — ${desc || ''}`}
                  onClick={() =>
                    onChangeConfig((prev) => ({
                      ...prev,
                      theme: tName,
                      themes: [tName],
                    }))
                  }
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition-all whitespace-nowrap cursor-pointer border ${
                    active
                      ? 'border-sky-400 bg-slate-800 text-white'
                      : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-sm border border-white/20 shrink-0"
                    style={{
                      background: `linear-gradient(135deg, ${rgbToHex(th.bg)} 35%, ${rgbToHex(th.main)} 70%, ${rgbToHex(th.accent)} 100%)`,
                    }}
                  />
                  <span>{tName}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

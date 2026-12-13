import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileArchive,
  FileVideo,
  Film,
  Image as ImageIcon,
  Loader2,
} from 'lucide-react';
import {
  STYLES,
  THEMES,
  WaveformConfig,
  cleanStem,
  parseSize,
} from '../shared/waveformConfig.ts';
import { Lang, UI_TEXT } from '../shared/i18n.ts';
import { renderInBrowserStatic } from '../utils/browserExport.ts';

interface RenderedFileInfo {
  name: string;
  url: string;
  previewUrl?: string;
  sizeBytes: number;
  format: 'gif' | 'mov';
  style: string;
  theme: string;
  transparent: boolean;
  frames: number;
  duration: number;
}

interface JobStatus {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error';
  progress: number;
  currentStep: string;
  files: RenderedFileInfo[];
  zipName?: string;
  zipUrl?: string;
  error?: string;
}

interface ExportStudioViewProps {
  lang: Lang;
  uploadId: string | null;
  isDemo: boolean;
  samples: Int16Array;
  sampleRate: number;
  mediaName: string;
  config: WaveformConfig;
  onChangeConfig: (updater: (prev: WaveformConfig) => WaveformConfig) => void;
  onBackToStudio: () => void;
}

export const ExportStudioView: React.FC<ExportStudioViewProps> = ({
  lang,
  uploadId,
  isDemo,
  samples,
  sampleRate,
  mediaName,
  config,
  onChangeConfig,
  onBackToStudio,
}) => {
  const [job, setJob] = useState<JobStatus | null>(null);
  const [staticNote, setStaticNote] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const latestJobRef = useRef<JobStatus | null>(null);
  latestJobRef.current = job;

  const t = UI_TEXT[lang].modal;
  const ti = UI_TEXT[lang].inspector;
  const BackIcon = lang === 'fa' ? ArrowRight : ArrowLeft;

  useEffect(() => {
    return () => {
      cleanupClientJobBlobs(latestJobRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!job || job.id.startsWith('browser-') || job.status === 'done' || job.status === 'error') return;
    const timer = setInterval(async () => {
      try {
        const resp = await fetch(`/api/jobs/${job.id}`);
        if (resp.ok) {
          const data: JobStatus = await resp.json();
          setJob(data);
        } else if (resp.status === 404) {
          setJob((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'error',
                  error: lang === 'fa' ? 'درخواست رندر منقضی شد یا پیدا نشد.' : 'Render job not found.',
                }
              : prev
          );
        }
      } catch {
        // ignore transient polling errors
      }
    }, 200);
    return () => clearInterval(timer);
  }, [job, lang]);

  const [W, H] = parseSize(config.size);

  const plannedFiles = useMemo(() => {
    const displayName = isDemo ? 'demo' : mediaName.replace(/\.[^/.]+$/, '');
    const stem = cleanStem(displayName);
    const styles = config.styles.length ? config.styles : [config.style];
    const themes = config.themes.length ? config.themes : [config.theme];
    const formats: Array<'gif' | 'mov'> =
      config.format === 'both' ? ['gif', 'mov'] : [config.format];
    const variants: boolean[] =
      config.transparent === 'both' ? [false, true] : [Boolean(config.transparent)];

    let pattern = config.output.name || '{name}_{style}';
    if (themes.length > 1 && !pattern.includes('{theme}')) {
      pattern += '_{theme}';
    }

    const out: Array<{ name: string; format: 'gif' | 'mov'; transparent: boolean }> = [];
    for (const st of styles) {
      for (const th of themes) {
        const core = pattern
          .replace(/\{name\}/g, stem)
          .replace(/\{style\}/g, st)
          .replace(/\{theme\}/g, th)
          .replace(/[^\w\-.]+/g, '_');
        for (const fmt of formats) {
          for (const tr of variants) {
            out.push({
              name: `${core}${tr ? '_transparent' : ''}.${fmt}`,
              format: fmt,
              transparent: tr,
            });
          }
        }
      }
    }
    return out;
  }, [isDemo, mediaName, config]);

  const totalOutputs = plannedFiles.length;

  const cleanupClientJobBlobs = (cur: JobStatus | null) => {
    if (!cur || !cur.id.startsWith('browser-')) return;
    for (const f of cur.files) {
      if (f.url.startsWith('blob:')) URL.revokeObjectURL(f.url);
      if (f.previewUrl && f.previewUrl.startsWith('blob:')) URL.revokeObjectURL(f.previewUrl);
    }
    if (cur.zipUrl && cur.zipUrl.startsWith('blob:')) URL.revokeObjectURL(cur.zipUrl);
  };

  const startRender = async () => {
    setStarting(true);
    setStartError(null);
    setStaticNote(null);
    cleanupClientJobBlobs(job);

    let useBrowserStatic = false;
    try {
      const resp = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploadId, config }),
      });
      if (resp.status === 404 || resp.status === 405 || resp.status === 501) {
        useBrowserStatic = true;
      } else {
        const text = await resp.text();
        let data: any = null;
        try {
          data = JSON.parse(text || '{}');
        } catch {
          data = null;
        }
        if (!data && resp.status >= 400) {
          useBrowserStatic = true;
        } else if (!resp.ok || !data?.jobId) {
          throw new Error(data?.error || 'Failed to start render');
        } else {
          setJob({
            id: data.jobId,
            status: 'queued',
            progress: 0,
            currentStep: t.queuing,
            files: [],
          });
        }
      }
    } catch (err: any) {
      if (err instanceof TypeError) {
        useBrowserStatic = true;
      } else {
        setStartError(err?.message || 'Error');
      }
    } finally {
      setStarting(false);
    }

    if (useBrowserStatic) {
      const browserJobId = `browser-${Date.now()}`;
      setJob({
        id: browserJobId,
        status: 'running',
        progress: 1,
        currentStep: lang === 'fa' ? 'ساخت GIF در مرورگر...' : 'Rendering GIF in browser...',
        files: [],
      });
      try {
        const res = await renderInBrowserStatic(
          samples,
          sampleRate,
          mediaName,
          config,
          isDemo,
          lang,
          (pct, step) => {
            setJob((prev) =>
              prev && prev.id === browserJobId
                ? { ...prev, progress: pct, currentStep: step }
                : prev
            );
          }
        );
        if (res.note) setStaticNote(res.note);
        setJob({
          id: browserJobId,
          status: 'done',
          progress: 100,
          currentStep: lang === 'fa' ? 'تکمیل شد' : 'Completed',
          files: res.files,
          zipName: res.zipName,
          zipUrl: res.zipUrl,
        });
      } catch (err: any) {
        setJob({
          id: browserJobId,
          status: 'error',
          progress: 0,
          currentStep: lang === 'fa' ? 'خطا' : 'Error',
          files: [],
          error: err?.message || 'Browser export failed',
        });
      }
    }
  };

  const allThemeNames = [...Object.keys(THEMES), ...Object.keys(config.custom_themes || {})];

  return (
    <div className="flex flex-col gap-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-white">{t.title}</h1>
          <p className="mt-1 text-xs text-slate-400">{t.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onBackToStudio}
          className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer"
        >
          <BackIcon className="h-3.5 w-3.5" />
          <span>{t.backToStudio}</span>
        </button>
      </div>

      {/* Main Two-Column Export Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Output Settings */}
        <div className="lg:col-span-5 min-w-0 rounded-xl border border-slate-800 bg-[#121722] p-4 sm:p-5 flex flex-col gap-5">
          <div>
            <h2 className="text-xs font-semibold text-slate-100 mb-3">{ti.exportTab.title}</h2>
            <div className="grid grid-cols-3 gap-2 text-xs">
              {(
                [
                  ['both', ti.exportTab.fmtBoth],
                  ['gif', ti.exportTab.fmtGif],
                  ['mov', ti.exportTab.fmtMov],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onChangeConfig((p) => ({ ...p, format: val }))}
                  className={`py-2 rounded-lg border font-medium transition-colors cursor-pointer ${
                    config.format === val
                      ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                      : 'border-slate-800 bg-[#0b0e14] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs mt-2.5">
              {(
                [
                  ['both', ti.exportTab.bgBoth],
                  [false, ti.exportTab.bgSolid],
                  [true, ti.exportTab.bgTrans],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={String(val)}
                  type="button"
                  onClick={() => onChangeConfig((p) => ({ ...p, transparent: val }))}
                  className={`py-2 rounded-lg border font-medium transition-colors cursor-pointer ${
                    config.transparent === val
                      ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                      : 'border-slate-800 bg-[#0b0e14] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-800 pt-4 flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">{ti.overlay.sizeTitle}</span>
              <input
                type="text"
                dir="ltr"
                value={config.size}
                onChange={(e) => onChangeConfig((p) => ({ ...p, size: e.target.value }))}
                className="w-28 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-200"
              />
            </div>
            <div className="flex flex-wrap gap-1.5" dir="ltr">
              {['720x180', '500x500', '1080x1080', '1280x360', '1920x400'].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onChangeConfig((p) => ({ ...p, size: sz }))}
                  className={`px-2 py-1 rounded text-[11px] font-mono border cursor-pointer ${
                    config.size === sz
                      ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                      : 'border-slate-800 bg-[#0b0e14] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs pt-1">
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">FPS</span>
                <input
                  type="number"
                  min={2}
                  max={60}
                  dir="ltr"
                  value={config.fps}
                  onChange={(e) =>
                    onChangeConfig((p) => ({
                      ...p,
                      fps: Math.max(2, Math.min(60, Number(e.target.value) || 24)),
                    }))
                  }
                  className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-200"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">{ti.overlay.start}</span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  dir="ltr"
                  value={config.start}
                  onChange={(e) =>
                    onChangeConfig((p) => ({ ...p, start: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-200"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">{ti.overlay.seconds}</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  dir="ltr"
                  value={config.seconds}
                  onChange={(e) =>
                    onChangeConfig((p) => ({ ...p, seconds: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-200"
                />
              </label>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-4 grid grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="text-slate-400">{ti.exportTab.movCodec}</span>
              <select
                value={config.mov.codec}
                onChange={(e) =>
                  onChangeConfig((p) => ({
                    ...p,
                    mov: { ...p.mov, codec: e.target.value as 'qtrle' | 'prores' | 'png' },
                  }))
                }
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-slate-200"
              >
                <option value="qtrle">qtrle</option>
                <option value="prores">prores 4444</option>
                <option value="png">png</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-slate-400">{ti.exportTab.movAudio}</span>
              <select
                value={String(config.mov.audio)}
                onChange={(e) => {
                  const v = e.target.value;
                  onChangeConfig((p) => ({
                    ...p,
                    mov: { ...p.mov, audio: v === 'solid' ? 'solid' : v === 'true' },
                  }));
                }}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-slate-200"
              >
                <option value="solid">{ti.exportTab.audioSolid}</option>
                <option value="true">{ti.exportTab.audioTrue}</option>
                <option value="false">{ti.exportTab.audioFalse}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-slate-400">{ti.exportTab.gifLoop}</span>
              <input
                type="number"
                min={0}
                max={65535}
                dir="ltr"
                value={config.loop}
                onChange={(e) =>
                  onChangeConfig((p) => ({ ...p, loop: Math.max(0, Number(e.target.value) || 0) }))
                }
                className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-200"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-slate-400">{ti.exportTab.movRepeat}</span>
              <input
                type="number"
                min={1}
                max={50}
                dir="ltr"
                value={config.mov.repeat}
                onChange={(e) =>
                  onChangeConfig((p) => ({
                    ...p,
                    mov: { ...p.mov, repeat: Math.max(1, Math.min(50, Number(e.target.value) || 1)) },
                  }))
                }
                className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-200"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs border-t border-slate-800 pt-4">
            <span className="text-slate-400">{ti.exportTab.outputPattern}</span>
            <input
              type="text"
              dir="ltr"
              value={config.output.name}
              onChange={(e) =>
                onChangeConfig((p) => ({ ...p, output: { ...p.output, name: e.target.value } }))
              }
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-200"
            />
          </label>

          {/* Batch Styles & Themes */}
          <div className="border-t border-slate-800 pt-4 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">{ti.exportTab.batchStyles}</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onChangeConfig((p) => ({ ...p, styles: [p.style] }))}
                  className="text-slate-400 hover:text-slate-200"
                >
                  {config.style}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeConfig((p) => ({ ...p, styles: [...STYLES] }))}
                  className="text-sky-400 hover:text-sky-300"
                >
                  {ti.exportTab.selectAllStyles}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {STYLES.map((st) => {
                const sel = config.styles.includes(st);
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() =>
                      onChangeConfig((p) => {
                        const exists = p.styles.includes(st);
                        const next = exists ? p.styles.filter((x) => x !== st) : [...p.styles, st];
                        return next.length ? { ...p, styles: next } : p;
                      })
                    }
                    className={`px-2 py-1 rounded text-[11px] font-mono border cursor-pointer ${
                      sel
                        ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-[#0b0e14] text-slate-500'
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-800 pt-4 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">{ti.exportTab.batchThemes}</span>
              <button
                type="button"
                onClick={() => onChangeConfig((p) => ({ ...p, themes: [p.theme] }))}
                className="text-slate-400 hover:text-slate-200"
              >
                {ti.exportTab.onlyCurrentTheme}
              </button>
            </div>
            <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
              {allThemeNames.map((th) => {
                const sel = config.themes.includes(th);
                return (
                  <button
                    key={th}
                    type="button"
                    onClick={() =>
                      onChangeConfig((p) => {
                        const exists = p.themes.includes(th);
                        const next = exists ? p.themes.filter((x) => x !== th) : [...p.themes, th];
                        return next.length ? { ...p, themes: next } : p;
                      })
                    }
                    className={`px-2 py-0.5 rounded text-[11px] font-mono border cursor-pointer ${
                      sel
                        ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-[#0b0e14] text-slate-500'
                    }`}
                  >
                    {th}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Output Summary, Render Trigger, Progress & Downloads */}
        <div className="lg:col-span-7 min-w-0 rounded-xl border border-slate-800 bg-[#121722] p-4 sm:p-5 flex flex-col gap-5">
          {/* Summary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-slate-800 bg-[#0b0e14] p-4 text-xs">
            <div>
              <div className="text-slate-500">{t.source}</div>
              <div className="mt-1 font-medium text-slate-200 truncate">{mediaName}</div>
            </div>
            <div>
              <div className="text-slate-500">{t.sizeFps}</div>
              <div className="mt-1 font-mono tabular-nums text-slate-200">
                {W}×{H} · {config.fps} fps
              </div>
            </div>
            <div>
              <div className="text-slate-500">{t.outputsCount}</div>
              <div className="mt-1 font-mono tabular-nums text-sky-400 font-semibold">
                {totalOutputs} {t.filesUnit}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{t.formatBg}</div>
              <div className="mt-1 font-mono text-slate-200">
                {config.format} · {String(config.transparent)}
              </div>
            </div>
          </div>

          {/* Planned Output Files Preview */}
          {!job && (
            <div className="flex flex-col gap-4">
              <div>
                <div className="text-xs font-semibold text-slate-200 mb-2">{t.plannedFiles}</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                  {plannedFiles.map((pf) => (
                    <div
                      key={pf.name}
                      dir="ltr"
                      className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0b0e14] px-3 py-2 text-xs font-mono text-slate-300"
                    >
                      {pf.format === 'gif' ? (
                        <ImageIcon className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                      ) : (
                        <Film className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      )}
                      <span className="truncate">{pf.name}</span>
                    </div>
                  ))}
                </div>
              </div>

              <p className="text-xs leading-6 text-slate-400">{t.desc}</p>

              {startError && (
                <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{startError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={starting}
                onClick={startRender}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-sky-500 py-3 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <FileVideo className="h-4 w-4" />
                <span>{starting ? t.sending : t.startBtn(totalOutputs)}</span>
              </button>
            </div>
          )}

          {/* Active / Finished Render Job */}
          {job && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 text-slate-200">
                    {job.status === 'done' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : job.status === 'error' ? (
                      <AlertCircle className="h-4 w-4 text-red-400" />
                    ) : (
                      <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                    )}
                    <span>{job.currentStep}</span>
                  </span>
                  <span className="font-mono tabular-nums text-sky-300 font-medium">
                    {t.progressText(job.progress)}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      job.status === 'error'
                        ? 'bg-red-500'
                        : job.status === 'done'
                        ? 'bg-emerald-500'
                        : 'bg-sky-500'
                    }`}
                    style={{ width: `${job.progress}%` }}
                  />
                </div>
              </div>

              {job.error && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
                  {job.error}
                </div>
              )}

              {job.files.length > 0 && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">{t.readyFiles}</span>
                    {job.zipUrl && (
                      <a
                        href={job.zipUrl}
                        download={job.zipName}
                        className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors"
                      >
                        <FileArchive className="h-3.5 w-3.5" />
                        <span>{t.dlAllZip}</span>
                      </a>
                    )}
                  </div>

                  <div className="flex flex-col gap-3">
                    {job.files.map((f) => {
                      const mb = (f.sizeBytes / 1048576).toFixed(2);
                      return (
                        <div
                          key={f.name}
                          className="rounded-lg border border-slate-800 bg-[#0b0e14] p-3.5 flex flex-col gap-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="font-mono text-xs font-medium text-white truncate" dir="ltr">
                                {f.name}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                                <span>{mb} MB</span>
                                <span aria-hidden="true">·</span>
                                <span>{f.frames} frames</span>
                                <span aria-hidden="true">·</span>
                                <span>{f.duration.toFixed(1)}s</span>
                                <span aria-hidden="true">·</span>
                                <span>{f.transparent ? 'transparent' : 'solid'}</span>
                              </div>
                            </div>
                            <a
                              href={f.url}
                              download={f.name}
                              className="flex items-center gap-1.5 rounded-lg bg-slate-800 border border-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 transition-colors shrink-0"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>{t.dlFile}</span>
                            </a>
                          </div>

                          {f.format === 'gif' && (
                            <div
                              className={`rounded border border-slate-800/80 p-2 flex justify-center ${
                                f.transparent ? 'checkerboard-bg' : 'bg-black'
                              }`}
                            >
                              <img
                                src={f.url}
                                alt={f.name}
                                referrerPolicy="no-referrer"
                                className="max-h-32 w-auto object-contain"
                              />
                            </div>
                          )}

                          {f.format === 'mov' && (
                            <div
                              className={`rounded border border-slate-800/80 p-2 flex flex-col items-center gap-2 ${
                                f.transparent ? 'checkerboard-bg' : 'bg-black'
                              }`}
                            >
                              {f.previewUrl ? (
                                <>
                                  <img
                                    src={f.previewUrl}
                                    alt={f.name}
                                    referrerPolicy="no-referrer"
                                    className="max-h-32 w-auto object-contain rounded"
                                  />
                                  <span className="text-[11px] text-slate-300 bg-slate-900/90 px-2 py-0.5 rounded">
                                    QuickTime MOV ({f.transparent ? 'RGBA Alpha' : 'RGB + PCM Audio'})
                                  </span>
                                </>
                              ) : !f.transparent ? (
                                <video
                                  src={f.url}
                                  controls
                                  loop
                                  playsInline
                                  className="max-h-40 w-auto rounded"
                                />
                              ) : (
                                <span className="text-[11px] text-slate-300 bg-slate-900/90 px-2 py-1 rounded">
                                  Alpha MOV ({f.frames} frames · {f.duration.toFixed(1)}s)
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {staticNote && (
                <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-xs leading-6 text-sky-200">
                  {staticNote}
                </div>
              )}

              {(job.status === 'done' || job.status === 'error') && (
                <button
                  type="button"
                  onClick={() => {
                    cleanupClientJobBlobs(job);
                    setStaticNote(null);
                    setJob(null);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-900 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
                >
                  {t.renderAgain}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

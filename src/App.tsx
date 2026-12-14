import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Globe, RotateCcw } from 'lucide-react';
import {
  StyleName,
  WaveformConfig,
  createDefaultConfig,
  parseSize,
} from './shared/waveformConfig.ts';
import { Lang, UI_TEXT } from './shared/i18n.ts';
import { demoSamples } from './shared/waveformDsp.ts';
import {
  decodeMediaFileInBrowser,
  fetchWavAsInt16,
  int16ToWavBlobUrl,
  sliceSamples,
} from './utils/audioClient.ts';
import { LivePreviewStage, clearPersistentDspCache } from './components/LivePreviewStage.tsx';
import { InspectorPanel } from './components/InspectorPanel.tsx';
import { StylesGuideView } from './components/StylesGuideView.tsx';
import { ThemesGuideView } from './components/ThemesGuideView.tsx';
import { DocsAndGithubView } from './components/DocsAndGithubView.tsx';
import { ExportStudioView } from './components/ExportStudioView.tsx';

type AppPage = 'studio' | 'styles' | 'themes' | 'docs' | 'export';

const STORAGE_KEY = 'waveform_studio_config_v5';
const LANG_KEY = 'waveform_studio_lang';

function loadSavedLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return v === 'en' ? 'en' : 'fa';
  } catch {
    return 'fa';
  }
}

function loadSavedConfig(): WaveformConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultConfig();
    const parsed = JSON.parse(raw);
    const def = createDefaultConfig();
    return {
      ...def,
      ...parsed,
      colors: { ...def.colors, ...(parsed.colors || {}) },
      layout: { ...def.layout, ...(parsed.layout || {}) },
      analysis: { ...def.analysis, ...(parsed.analysis || {}) },
      fence: { ...def.fence, ...(parsed.fence || {}) },
      radial: { ...def.radial, ...(parsed.radial || {}) },
      siri: { ...def.siri, ...(parsed.siri || {}) },
      area: { ...def.area, ...(parsed.area || {}) },
      bars: { ...def.bars, ...(parsed.bars || {}) },
      scroll: { ...def.scroll, ...(parsed.scroll || {}) },
      scope: { ...def.scope, ...(parsed.scope || {}) },
      mov: { ...def.mov, ...(parsed.mov || {}) },
      progress_bar: { ...def.progress_bar, ...(parsed.progress_bar || {}) },
      text: { ...def.text, ...(parsed.text || {}) },
      output: { ...def.output, ...(parsed.output || {}) },
    };
  } catch {
    return createDefaultConfig();
  }
}

export default function App() {
  const [lang, setLang] = useState<Lang>(loadSavedLang);
  const [page, setPage] = useState<AppPage>('studio');
  const [config, setConfig] = useState<WaveformConfig>(loadSavedConfig);

  const t = UI_TEXT[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    document.title =
      lang === 'fa'
        ? 'Waveform GIF Studio — استودیو ساخت ویوفرم متحرک'
        : 'Waveform GIF Studio — Animated Audio Visualizer';
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  // Built-in 4s demo track at 32kHz
  const demoTrack = useMemo(() => {
    const samples = demoSamples(32000, 4.0);
    const audioUrl = int16ToWavBlobUrl(samples, 32000);
    return { samples, sampleRate: 32000, duration: 4.0, audioUrl };
  }, []);

  const [uploadId, setUploadId] = useState<string | null>(null);
  const [isDemo, setIsDemo] = useState<boolean>(true);
  const [mediaName, setMediaName] = useState<string>('demo_track.wav');
  const [fullSamples, setFullSamples] = useState<Int16Array>(demoTrack.samples);
  const [sampleRate, setSampleRate] = useState<number>(demoTrack.sampleRate);
  const [totalDuration, setTotalDuration] = useState<number>(demoTrack.duration);
  const [audioUrl, setAudioUrl] = useState<string>(demoTrack.audioUrl);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [resetEpoch, setResetEpoch] = useState(0);
  const [resetConfirming, setResetConfirming] = useState(false);
  const [resetClearedDone, setResetClearedDone] = useState(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore storage quota errors
    }
  }, [config]);

  const activeSamples = useMemo(
    () => sliceSamples(fullSamples, sampleRate, config.start || 0, config.seconds || 0),
    [fullSamples, sampleRate, config.start, config.seconds]
  );

  const handleUploadFile = async (file: File) => {
    setIsUploading(true);
    setUploadProgress(1);
    setUploadError(null);
    const prevAudioUrl = audioUrl;
    const revokeOldBlob = () => {
      if (prevAudioUrl && prevAudioUrl.startsWith('blob:') && prevAudioUrl !== demoTrack.audioUrl) {
        URL.revokeObjectURL(prevAudioUrl);
      }
    };

    try {
      const probeRes = await new Promise<{ mode: 'server'; data: any } | { mode: 'static' }>(
        (resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', '/api/probe');
          xhr.timeout = 0;
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && ev.total > 0) {
              const pct = Math.max(1, Math.min(80, Math.round((ev.loaded / ev.total) * 80)));
              setUploadProgress(pct);
            }
          };
          xhr.upload.onload = () => {
            setUploadProgress((p) => Math.max(p, 82));
          };
          xhr.onload = () => {
            // Static hosts (e.g. GitHub Pages) return 404/405/HTML for /api/*
            if (xhr.status === 404 || xhr.status === 405 || xhr.status === 501) {
              resolve({ mode: 'static' });
              return;
            }
            let parsed: any = null;
            try {
              parsed = JSON.parse(xhr.responseText || '{}');
            } catch {
              parsed = null;
            }
            if (xhr.status >= 200 && xhr.status < 300 && parsed?.audioUrl) {
              resolve({ mode: 'server', data: parsed });
            } else if (!parsed && xhr.status >= 400) {
              resolve({ mode: 'static' });
            } else {
              reject(
                new Error(
                  parsed?.error ||
                    (lang === 'fa' ? 'خطا در آپلود یا پردازش فایل' : 'Failed to upload or process media file')
                )
              );
            }
          };
          xhr.onerror = () => {
            resolve({ mode: 'static' });
          };
          const form = new FormData();
          form.append('media', file);
          xhr.send(form);
        }
      );

      if (probeRes.mode === 'server') {
        const data = probeRes.data;
        setUploadProgress(92);
        const decoded = await fetchWavAsInt16(data.audioUrl);
        setUploadProgress(100);
        revokeOldBlob();
        setUploadId(data.uploadId);
        setIsDemo(false);
        setMediaName(data.filename);
        setFullSamples(decoded.samples);
        setSampleRate(decoded.sampleRate);
        setTotalDuration(decoded.duration || data.duration || decoded.samples.length / decoded.sampleRate);
        setAudioUrl(data.audioUrl);
        setConfig((prev) => ({ ...prev, start: 0 }));
      } else {
        const decoded = await decodeMediaFileInBrowser(file, (pct) => setUploadProgress(pct), lang);
        revokeOldBlob();
        setUploadId(null);
        setIsDemo(false);
        setMediaName(file.name);
        setFullSamples(decoded.samples);
        setSampleRate(decoded.sampleRate);
        setTotalDuration(decoded.duration || decoded.samples.length / decoded.sampleRate);
        setAudioUrl(decoded.audioUrl);
        setConfig((prev) => ({ ...prev, start: 0 }));
      }
    } catch (err: any) {
      setUploadError(
        err?.message ||
          (lang === 'fa'
            ? 'خطا در پردازش فایل صوتی یا ویدیویی'
            : 'Failed to decode audio or video file')
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleResetToDemo = () => {
    if (audioUrl && audioUrl.startsWith('blob:') && audioUrl !== demoTrack.audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    setUploadId(null);
    setIsDemo(true);
    setMediaName('demo_track.wav');
    setFullSamples(demoTrack.samples);
    setSampleRate(demoTrack.sampleRate);
    setTotalDuration(demoTrack.duration);
    setAudioUrl(demoTrack.audioUrl);
    setUploadError(null);
    setConfig((prev) => ({ ...prev, start: 0, seconds: 0 }));
  };

  const handleFullResetAll = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    clearPersistentDspCache();
    if (audioUrl && audioUrl.startsWith('blob:') && audioUrl !== demoTrack.audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    setUploadId(null);
    setIsDemo(true);
    setMediaName('demo_track.wav');
    setFullSamples(demoTrack.samples);
    setSampleRate(demoTrack.sampleRate);
    setTotalDuration(demoTrack.duration);
    setAudioUrl(demoTrack.audioUrl);
    setIsUploading(false);
    setUploadProgress(0);
    setUploadError(null);
    setConfig(createDefaultConfig());
    setResetEpoch((e) => e + 1);
    setResetConfirming(false);
    setResetClearedDone(true);
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = setTimeout(() => setResetClearedDone(false), 2600);
  };

  const onClickToolbarReset = () => {
    if (!resetConfirming) {
      setResetConfirming(true);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => setResetConfirming(false), 4000);
      return;
    }
    handleFullResetAll();
  };

  const handleSelectStyleFromGuide = (style: StyleName) => {
    setConfig((prev) => {
      const [pw, ph] = parseSize(prev.size);
      const isWideOrTall = pw > ph * 1.25 || ph > pw * 1.25;
      return {
        ...prev,
        style,
        styles: [style],
        size:
          style === 'radial' && isWideOrTall
            ? '500x500'
            : style !== 'radial' && prev.size === '500x500'
            ? '720x180'
            : prev.size,
      };
    });
    setPage('studio');
  };

  const handleSelectThemeFromGuide = (themeName: string) => {
    setConfig((prev) => ({
      ...prev,
      theme: themeName,
      themes: [themeName],
    }));
    setPage('studio');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0E14] text-slate-100">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0B0E14]/95 backdrop-blur">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setPage('studio')}
            className="text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Waveform Studio
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav className="flex items-center gap-5 sm:gap-7 overflow-x-auto text-xs sm:text-sm font-medium">
            {(
              [
                ['studio', t.nav.studio],
                ['styles', t.nav.styles],
                ['themes', t.nav.themes],
                ['docs', t.nav.docs],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPage(id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                  page === id
                    ? 'border-sky-400 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action jumping directly to Export */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setPage('export')}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                page === 'export'
                  ? 'bg-sky-400 text-slate-950 ring-2 ring-sky-300/60'
                  : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
              }`}
            >
              {t.nav.exportBtn}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 min-w-0 max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-5 flex flex-col gap-5 overflow-x-hidden">
        {/* Workspace Language Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            {lang === 'fa'
              ? 'استودیو ساخت ویوفرم و اکولایزر متحرک · نسخه ۳.۲'
              : 'Animated Waveform & Spectrum GIF/MOV Studio · v3.2'}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClickToolbarReset}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                resetClearedDone
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : resetConfirming
                  ? 'border-red-500/70 bg-red-500/15 text-red-200'
                  : 'border-slate-800 bg-[#121722] text-slate-300 hover:border-slate-600 hover:text-white'
              }`}
            >
              {resetClearedDone ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              <span>
                {resetClearedDone
                  ? t.inspector.resetAllDone
                  : resetConfirming
                  ? t.inspector.resetAllConfirm
                  : t.inspector.resetAll}
              </span>
            </button>

            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#121722] p-1 shrink-0">
              <Globe className="h-3.5 w-3.5 text-slate-400 mx-1.5" />
              <button
                type="button"
                onClick={() => setLang('fa')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  lang === 'fa'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                فارسی
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  lang === 'en'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                English
              </button>
            </div>
          </div>
        </div>

        {page === 'studio' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 min-w-0">
              <LivePreviewStage
                key={`stage-${resetEpoch}`}
                lang={lang}
                mediaKey={uploadId || (isDemo ? 'demo' : `${mediaName}:${totalDuration.toFixed(2)}`)}
                samples={activeSamples}
                sampleRate={sampleRate}
                audioUrl={audioUrl}
                mediaName={mediaName}
                isDemo={isDemo}
                totalDuration={totalDuration}
                config={config}
                onChangeConfig={setConfig}
                onUploadFile={handleUploadFile}
                isUploading={isUploading}
                uploadProgress={uploadProgress}
                uploadError={uploadError}
                onResetToDemo={handleResetToDemo}
                onGoToExport={() => setPage('export')}
              />
            </div>
            <div className="lg:col-span-4 min-w-0">
              <InspectorPanel
                key={`insp-${resetEpoch}`}
                lang={lang}
                config={config}
                mediaName={mediaName}
                onChange={setConfig}
                onResetAll={handleFullResetAll}
                onOpenExport={() => setPage('export')}
              />
            </div>
          </div>
        )}

        {page === 'styles' && (
          <StylesGuideView
            lang={lang}
            activeStyle={config.style}
            onSelectStyle={handleSelectStyleFromGuide}
            onApplyMode={(updater) => {
              setConfig(updater);
              setPage('studio');
            }}
          />
        )}

        {page === 'themes' && (
          <ThemesGuideView
            lang={lang}
            samples={demoTrack.samples}
            sampleRate={demoTrack.sampleRate}
            config={config}
            onSelectTheme={handleSelectThemeFromGuide}
          />
        )}

        {page === 'docs' && <DocsAndGithubView lang={lang} config={config} />}

        {page === 'export' && (
          <ExportStudioView
            key={`export-${resetEpoch}`}
            lang={lang}
            uploadId={uploadId}
            isDemo={isDemo}
            samples={activeSamples}
            sampleRate={sampleRate}
            mediaName={mediaName}
            config={config}
            onChangeConfig={setConfig}
            onBackToStudio={() => setPage('studio')}
          />
        )}
      </main>

      <footer className="border-t border-slate-800/80 bg-[#0B0E14] py-4 px-4 sm:px-6">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span>{lang === 'fa' ? 'ساخته‌شده توسط' : 'Created by'}</span>
            <strong className="font-mono text-white">W6W</strong>
            <span aria-hidden="true">·</span>
            <a
              href="https://offers-pishnahadat.vercel.app"
              target="_blank"
              rel="noopener noreferrer"
              dir="ltr"
              className="text-sky-400 hover:text-sky-300 transition-colors"
            >
              offers-pishnahadat.vercel.app
            </a>
          </div>
          <a
            href="https://github.com/Alireza123456w6w/Wave_form_maker_w6w"
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className="font-mono text-slate-400 hover:text-slate-200 transition-colors"
          >
            github.com/Alireza123456w6w/Wave_form_maker_w6w
          </a>
        </div>
      </footer>
    </div>
  );
}

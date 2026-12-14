import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, FolderArchive, Globe, Terminal } from 'lucide-react';
import { WaveformConfig, buildExportConfigJson } from '../shared/waveformConfig.ts';
import { Lang, UI_TEXT } from '../shared/i18n.ts';
import { assetUrl } from '../utils/audioClient.ts';

const GITHUB_REPO_URL = 'https://github.com/Alireza123456w6w/Wave_form_maker_w6w';
const GITHUB_PAGES_URL = 'https://alireza123456w6w.github.io/Wave_form_maker_w6w/';
const GITHUB_MAIN_ZIP_URL = 'https://github.com/Alireza123456w6w/Wave_form_maker_w6w/archive/refs/heads/main.zip';
const CREATOR_SITE_URL = 'https://offers-pishnahadat.vercel.app';

interface DocsAndGithubViewProps {
  lang: Lang;
  config: WaveformConfig;
}

export const DocsAndGithubView: React.FC<DocsAndGithubViewProps> = ({ lang, config }) => {
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [copiedGit, setCopiedGit] = useState(false);
  const [copiedServer, setCopiedServer] = useState(false);
  const t = UI_TEXT[lang].docs;

  const handleDownloadGithubZip = async () => {
    setDownloadingZip(true);
    try {
      const resp = await fetch('/api/github-bundle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.includes('zip')) {
        const a = document.createElement('a');
        a.href = GITHUB_MAIN_ZIP_URL;
        a.download = 'Wave_form_maker_w6w-main.zip';
        a.click();
        return;
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'waveform-gif-studio-github.zip';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      const a = document.createElement('a');
      a.href = GITHUB_MAIN_ZIP_URL;
      a.download = 'Wave_form_maker_w6w-main.zip';
      a.click();
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDownloadConfig = () => {
    const blob = new Blob([JSON.stringify(buildExportConfigJson(config), null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'config.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const gitCommands = `git clone ${GITHUB_REPO_URL}.git
cd Wave_form_maker_w6w
npm install --legacy-peer-deps
npm run build
# Live GitHub Pages: ${GITHUB_PAGES_URL}`;

  const localServerCommands = `git clone ${GITHUB_REPO_URL}.git
cd Wave_form_maker_w6w
npm install --legacy-peer-deps
# Make sure FFmpeg is installed (apt/brew/winget install ffmpeg)
npm run dev
# Opens http://localhost:3000 with full multi-core FFmpeg speed`;

  const copyGit = async () => {
    await navigator.clipboard.writeText(gitCommands);
    setCopiedGit(true);
    setTimeout(() => setCopiedGit(false), 1800);
  };

  const copyServer = async () => {
    await navigator.clipboard.writeText(localServerCommands);
    setCopiedServer(true);
    setTimeout(() => setCopiedServer(false), 1800);
  };

  return (
    <section className="w-full min-w-0 flex flex-col gap-6 sm:gap-8 max-w-5xl mx-auto">
      <div className="border-b border-slate-800 pb-5 min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold text-white break-words" style={{ textWrap: 'balance' }}>
          {t.title}
        </h1>
        <p className="mt-1.5 text-xs sm:text-sm text-slate-400 leading-6 break-words">{t.subtitle}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300">
          <span>
            {lang === 'fa' ? 'سازنده:' : 'Created by:'}{' '}
            <strong className="font-mono text-white">W6W</strong>
          </span>
          <a
            href={CREATOR_SITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 underline underline-offset-4 break-all"
          >
            <span>offers-pishnahadat.vercel.app</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
        </div>
      </div>

      {/* GitHub Project Kit & Links Card */}
      <div className="w-full min-w-0 rounded-xl border border-slate-800 bg-[#121722] p-4 sm:p-6 flex flex-col gap-5 overflow-hidden">
        <div className="flex flex-col gap-4 min-w-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white break-words">{t.kitTitle}</h2>
            <p className="mt-1 text-xs leading-6 text-slate-400 break-words">{t.kitDesc}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-2.5 w-full min-w-0">
            <a
              href={GITHUB_PAGES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 transition-colors"
            >
              <Globe className="h-3.5 w-3.5 shrink-0" />
              <span>GitHub Pages Live</span>
            </a>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              <span>GitHub Repo</span>
            </a>
            <a
              href={assetUrl('waveform_gif.py')}
              download="waveform_gif.py"
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>{t.dlPy}</span>
            </a>
            <button
              type="button"
              onClick={handleDownloadConfig}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>{t.dlJson}</span>
            </button>
            <button
              type="button"
              disabled={downloadingZip}
              onClick={handleDownloadGithubZip}
              className="sm:col-span-2 lg:col-span-1 flex items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <FolderArchive className="h-3.5 w-3.5 shrink-0" />
              <span>{downloadingZip ? t.packing : t.dlZip}</span>
            </button>
          </div>
        </div>

        <div className="min-w-0 rounded-lg border border-slate-800 bg-[#0b0e14] p-3.5 sm:p-4 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-xs text-slate-300 min-w-0">
              <Terminal className="h-3.5 w-3.5 text-sky-400 shrink-0" />
              <span className="truncate">{t.gitTitle}</span>
            </div>
            <button
              type="button"
              onClick={copyGit}
              className="flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 cursor-pointer shrink-0"
            >
              {copiedGit ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedGit ? t.copied : t.copyGit}</span>
            </button>
          </div>
          <pre dir="ltr" className="w-full max-w-full text-xs font-mono text-slate-300 overflow-x-auto leading-6">
            {gitCommands}
          </pre>
        </div>

        <div className="min-w-0 rounded-lg border border-sky-500/30 bg-[#0b0e14] p-3.5 sm:p-4 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-300 min-w-0">
              <Terminal className="h-3.5 w-3.5 text-sky-400 shrink-0" />
              <span className="truncate">{t.localServerTitle}</span>
            </div>
            <button
              type="button"
              onClick={copyServer}
              className="flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 cursor-pointer shrink-0"
            >
              {copiedServer ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedServer ? t.copied : t.copyGit}</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-400 mb-2 leading-5">{t.localServerDesc}</p>
          <pre dir="ltr" className="w-full max-w-full text-xs font-mono text-slate-300 overflow-x-auto leading-6">
            {localServerCommands}
          </pre>
        </div>
      </div>

      {/* Guide Sections */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6 min-w-0">
        <div className="min-w-0 rounded-xl border border-slate-800 bg-[#121722] p-4 sm:p-5 flex flex-col gap-3 overflow-hidden">
          <h3 className="text-sm font-semibold text-white">{t.sec1Title}</h3>
          <p className="text-xs leading-6 text-slate-400">{t.sec1Intro}</p>
          <ul className="flex flex-col gap-2 text-xs text-slate-300 leading-6">
            {t.sec1Items.map(([code, desc]) => (
              <li key={code} className="break-words">
                <span className="font-mono text-sky-300 break-all" dir="ltr">
                  {code}
                </span>{' '}
                — {desc}
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0 rounded-xl border border-slate-800 bg-[#121722] p-4 sm:p-5 flex flex-col gap-3 overflow-hidden">
          <h3 className="text-sm font-semibold text-white">{t.sec2Title}</h3>
          <ul className="flex flex-col gap-2 text-xs text-slate-300 leading-6">
            {t.sec2Items.map(([code, desc]) => (
              <li key={code} className="break-words">
                <span className="font-mono text-sky-300">{code}</span> — {desc}
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0 rounded-xl border border-slate-800 bg-[#121722] p-4 sm:p-5 flex flex-col gap-3 overflow-hidden">
          <h3 className="text-sm font-semibold text-white">{t.sec3Title}</h3>
          <ul className="flex flex-col gap-2 text-xs text-slate-300 leading-6">
            {t.sec3Items.map(([code, desc]) => (
              <li key={code} className="break-words">
                <span className="font-mono text-sky-300">{code}</span> — {desc}
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0 rounded-xl border border-slate-800 bg-[#121722] p-4 sm:p-5 flex flex-col gap-3 overflow-hidden">
          <h3 className="text-sm font-semibold text-white">{t.sec4Title}</h3>
          <ul className="flex flex-col gap-2 text-xs text-slate-300 leading-6">
            <li className="break-words">{t.sec4Note1}</li>
            <li className="break-words">{t.sec4Note2}</li>
          </ul>
          <pre
            dir="ltr"
            className="w-full max-w-full rounded-lg border border-slate-800 bg-[#0b0e14] p-3 text-xs font-mono text-slate-300 overflow-x-auto leading-6"
          >
{`pkg install python python-pillow python-numpy ffmpeg
termux-setup-storage
python waveform_gif.py --style radial --size 500x500 --theme cyber
python waveform_gif.py --set analysis.precision=ultra --set analysis.punch=0.6`}
          </pre>
        </div>
      </div>
    </section>
  );
};

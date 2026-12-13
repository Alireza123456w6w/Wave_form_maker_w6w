import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, FolderArchive, Globe, Terminal } from 'lucide-react';
import { WaveformConfig, buildExportConfigJson } from '../shared/waveformConfig.ts';
import { Lang, UI_TEXT } from '../shared/i18n.ts';
import { assetUrl } from '../utils/audioClient.ts';

const GITHUB_REPO_URL = 'https://github.com/Alireza123456w6w/Wave_form_maker_w6w';
const GITHUB_PAGES_URL = 'https://alireza123456w6w.github.io/Wave_form_maker_w6w/';
const GITHUB_MAIN_ZIP_URL = 'https://github.com/Alireza123456w6w/Wave_form_maker_w6w/archive/refs/heads/main.zip';

interface DocsAndGithubViewProps {
  lang: Lang;
  config: WaveformConfig;
}

export const DocsAndGithubView: React.FC<DocsAndGithubViewProps> = ({ lang, config }) => {
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [copiedGit, setCopiedGit] = useState(false);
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
        // Fallback when hosted statically on GitHub Pages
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
npm install
npm run build
# Live GitHub Pages: ${GITHUB_PAGES_URL}`;

  const copyGit = async () => {
    await navigator.clipboard.writeText(gitCommands);
    setCopiedGit(true);
    setTimeout(() => setCopiedGit(false), 1800);
  };

  return (
    <section className="flex flex-col gap-8 max-w-5xl mx-auto">
      <div className="border-b border-slate-800 pb-5">
        <h1 className="text-2xl font-bold text-white" style={{ textWrap: 'balance' }}>
          {t.title}
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">{t.subtitle}</p>
      </div>

      {/* Live GitHub Pages & Repo Links + Kit */}
      <div className="rounded-xl border border-slate-800 bg-[#121722] p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-base font-semibold text-white">{t.kitTitle}</h2>
            <p className="mt-1 text-xs leading-6 text-slate-400">{t.kitDesc}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={GITHUB_PAGES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 transition-colors"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>GitHub Pages Live</span>
            </a>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>GitHub Repo</span>
            </a>
            <a
              href={assetUrl('waveform_gif.py')}
              download="waveform_gif.py"
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.dlPy}</span>
            </a>
            <button
              type="button"
              onClick={handleDownloadConfig}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.dlJson}</span>
            </button>
            <button
              type="button"
              disabled={downloadingZip}
              onClick={handleDownloadGithubZip}
              className="flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <FolderArchive className="h-3.5 w-3.5" />
              <span>{downloadingZip ? t.packing : t.dlZip}</span>
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0b0e14] p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Terminal className="h-3.5 w-3.5 text-sky-400" />
              <span>{t.gitTitle}</span>
            </div>
            <button
              type="button"
              onClick={copyGit}
              className="flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
            >
              {copiedGit ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedGit ? t.copied : t.copyGit}</span>
            </button>
          </div>
          <pre dir="ltr" className="text-xs font-mono text-slate-300 overflow-x-auto leading-6">
            {gitCommands}
          </pre>
        </div>
      </div>

      {/* Guide Sections */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800 bg-[#121722] p-5 flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-white">{t.sec1Title}</h3>
          <p className="text-xs leading-6 text-slate-400">{t.sec1Intro}</p>
          <ul className="flex flex-col gap-2 text-xs text-slate-300 leading-6">
            {t.sec1Items.map(([code, desc]) => (
              <li key={code}>
                <span className="font-mono text-sky-300" dir="ltr">
                  {code}
                </span>{' '}
                — {desc}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121722] p-5 flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-white">{t.sec2Title}</h3>
          <ul className="flex flex-col gap-2 text-xs text-slate-300 leading-6">
            {t.sec2Items.map(([code, desc]) => (
              <li key={code}>
                <span className="font-mono text-sky-300">{code}</span> — {desc}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121722] p-5 flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-white">{t.sec3Title}</h3>
          <ul className="flex flex-col gap-2 text-xs text-slate-300 leading-6">
            {t.sec3Items.map(([code, desc]) => (
              <li key={code}>
                <span className="font-mono text-sky-300">{code}</span> — {desc}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121722] p-5 flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-white">{t.sec4Title}</h3>
          <ul className="flex flex-col gap-2 text-xs text-slate-300 leading-6">
            <li>{t.sec4Note1}</li>
            <li>{t.sec4Note2}</li>
          </ul>
          <pre dir="ltr" className="rounded-lg border border-slate-800 bg-[#0b0e14] p-3 text-xs font-mono text-slate-300 overflow-x-auto">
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

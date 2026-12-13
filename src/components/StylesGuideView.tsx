import React from 'react';
import { Download } from 'lucide-react';
import {
  ENGINE,
  STYLES,
  STYLE_FA,
  StyleName,
  WaveformConfig,
  createDefaultConfig,
  styleParams,
} from '../shared/waveformConfig.ts';
import { Lang, STYLE_EN, UI_TEXT } from '../shared/i18n.ts';
import { assetUrl } from '../utils/audioClient.ts';

interface StylesGuideViewProps {
  lang: Lang;
  activeStyle: StyleName;
  onSelectStyle: (style: StyleName) => void;
  onApplyMode: (updater: (prev: WaveformConfig) => WaveformConfig) => void;
}

export const StylesGuideView: React.FC<StylesGuideViewProps> = ({
  lang,
  activeStyle,
  onSelectStyle,
  onApplyMode,
}) => {
  const defaultCfg = createDefaultConfig();
  const t = UI_TEXT[lang].stylesGuide;

  const modeCards = [
    {
      id: 'solid' as const,
      code: 'color_mode = "solid"',
      gif: assetUrl('guide-gifs/mode_color_solid.gif'),
      isTransparent: false,
      apply: (p: WaveformConfig) => ({
        ...p,
        fence: { ...p.fence, color_mode: 'solid' as const },
        area: { ...p.area, color_mode: 'solid' as const },
        radial: { ...p.radial, color_mode: 'solid' as const },
      }),
    },
    {
      id: 'gradient' as const,
      code: 'color_mode = "gradient"',
      gif: assetUrl('guide-gifs/mode_color_gradient.gif'),
      isTransparent: false,
      apply: (p: WaveformConfig) => ({
        ...p,
        fence: { ...p.fence, color_mode: 'gradient' as const },
        area: { ...p.area, color_mode: 'gradient' as const },
        radial: { ...p.radial, color_mode: 'gradient' as const },
      }),
    },
    {
      id: 'freq' as const,
      code: 'color_mode = "freq"',
      gif: assetUrl('guide-gifs/mode_color_freq.gif'),
      isTransparent: false,
      apply: (p: WaveformConfig) => ({
        ...p,
        fence: { ...p.fence, color_mode: 'freq' as const },
        area: { ...p.area, color_mode: 'freq' as const },
        radial: { ...p.radial, color_mode: 'freq' as const },
      }),
    },
    {
      id: 'rainbow' as const,
      code: 'color_mode = "rainbow"',
      gif: assetUrl('guide-gifs/mode_color_rainbow.gif'),
      isTransparent: false,
      apply: (p: WaveformConfig) => ({
        ...p,
        fence: { ...p.fence, color_mode: 'rainbow' as const },
        area: { ...p.area, color_mode: 'rainbow' as const },
        radial: { ...p.radial, color_mode: 'rainbow' as const },
      }),
    },
    {
      id: 'mirror' as const,
      code: 'mirror = true',
      gif: assetUrl('guide-gifs/mode_mirror_on.gif'),
      isTransparent: false,
      apply: (p: WaveformConfig) => ({
        ...p,
        fence: { ...p.fence, mirror: true },
        area: { ...p.area, mirror: true },
        bars: { ...p.bars, mirror: true },
        scroll: { ...p.scroll, mirror: true },
      }),
    },
    {
      id: 'caps' as const,
      code: 'caps = true · baseline = true',
      gif: assetUrl('guide-gifs/mode_caps_on.gif'),
      isTransparent: false,
      apply: (p: WaveformConfig) => ({
        ...p,
        fence: { ...p.fence, caps: true, baseline: true },
      }),
    },
    {
      id: 'transparent' as const,
      code: 'transparent = true',
      gif: assetUrl('guide-gifs/mode_transparent.gif'),
      isTransparent: true,
      apply: (p: WaveformConfig) => ({ ...p, transparent: true }),
    },
    {
      id: 'overlays' as const,
      code: 'progress_bar · text',
      gif: assetUrl('guide-gifs/mode_overlays.gif'),
      isTransparent: false,
      apply: (p: WaveformConfig) => ({
        ...p,
        progress_bar: { ...p.progress_bar, enabled: true },
        text: { ...p.text, enabled: true },
      }),
    },
  ];

  return (
    <section className="flex flex-col gap-10">
      <div className="border-b border-slate-800 pb-5">
        <h1 className="text-2xl font-bold text-white" style={{ textWrap: 'balance' }}>
          {t.title}
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">{t.subtitle}</p>
      </div>

      {/* Section 1: All 14 Styles */}
      <div className="flex flex-col gap-4">
        <h2 className="text-base font-semibold text-white">{t.sec1Title}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {STYLES.map((style) => {
            const isCurrent = activeStyle === style;
            const { vis, an } = styleParams(defaultCfg, style);
            const isRadial = style === 'radial';
            const eng = ENGINE[style];
            const gifUrl = assetUrl(`guide-gifs/style_${style}.gif`);

            return (
              <div
                key={style}
                className={`flex flex-col rounded-xl border transition-colors overflow-hidden bg-[#121722] ${
                  isCurrent ? 'border-sky-500' : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="bg-[#080a0f] flex items-center justify-center p-4 min-h-[136px] border-b border-slate-800/70">
                  <img
                    src={gifUrl}
                    alt={`${style} preview`}
                    referrerPolicy="no-referrer"
                    className={`rounded ${isRadial ? 'h-28 w-28 object-contain' : 'w-full h-auto max-h-28 object-contain'}`}
                  />
                </div>

                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/60">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-white">{style}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-xs text-slate-400 font-mono">{eng}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={gifUrl}
                      download={`${style}.gif`}
                      title={`${style}.gif`}
                      className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-400 hover:text-white transition-colors"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onSelectStyle(style)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        isCurrent
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'bg-slate-800 text-slate-200 hover:bg-sky-500 hover:text-slate-950'
                      }`}
                    >
                      {isCurrent ? t.activeStyle : t.pickStyle}
                    </button>
                  </div>
                </div>

                <div className="p-4 flex flex-col gap-2.5 flex-1 justify-between">
                  <p className="text-xs leading-6 text-slate-300">
                    {lang === 'fa' ? STYLE_FA[style] : STYLE_EN[style]}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-mono tabular-nums pt-2 border-t border-slate-800/60">
                    {'count' in vis && <span>{vis.count === 0 ? 'auto' : vis.count} bars</span>}
                    {'layers' in vis && <span>{vis.layers} layers</span>}
                    {'color_mode' in vis && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{vis.color_mode}</span>
                      </>
                    )}
                    {(eng === 'fence' || eng === 'radial' || eng === 'area') && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {an.scale} {an.min_freq}–{an.max_freq}Hz
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 2: Visual Modes */}
      <div className="flex flex-col gap-4 border-t border-slate-800 pt-8">
        <div>
          <h2 className="text-base font-semibold text-white">{t.sec2Title}</h2>
          <p className="mt-1 text-xs text-slate-400">{t.sec2Sub}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {modeCards.map((mode) => {
            const copy = t.modes[mode.id];
            return (
              <div
                key={mode.id}
                className="flex flex-col rounded-xl border border-slate-800 bg-[#121722] overflow-hidden hover:border-slate-700 transition-colors"
              >
                <div
                  className={`p-3 flex items-center justify-center min-h-[116px] border-b border-slate-800/70 ${
                    mode.isTransparent ? 'checkerboard-bg' : 'bg-[#080a0f]'
                  }`}
                >
                  <img
                    src={mode.gif}
                    alt={copy.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-auto max-h-24 object-contain rounded"
                  />
                </div>

                <div className="p-4 flex flex-col gap-2.5 flex-1 justify-between">
                  <div>
                    <div className="text-xs font-semibold text-white">{copy.title}</div>
                    <div className="mt-1 text-[11px] font-mono text-sky-400" dir="ltr">
                      {mode.code}
                    </div>
                    <p className="mt-2 text-xs leading-5 text-slate-400">{copy.desc}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onApplyMode(mode.apply)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800/80 py-1.5 text-xs font-medium text-slate-200 hover:bg-sky-500 hover:text-slate-950 hover:border-sky-500 transition-colors cursor-pointer"
                  >
                    {t.applyMode}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

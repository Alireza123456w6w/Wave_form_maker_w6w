import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  THEMES,
  THEME_CATEGORIES,
  THEME_FA,
  WaveformConfig,
  rgbToHex,
} from '../shared/waveformConfig.ts';
import { Lang, THEME_CATEGORY_EN, THEME_EN, UI_TEXT } from '../shared/i18n.ts';
import { MiniCanvasPreview } from './MiniCanvasPreview.tsx';

interface ThemesGuideViewProps {
  lang: Lang;
  samples: Int16Array;
  sampleRate: number;
  config: WaveformConfig;
  onSelectTheme: (themeName: string) => void;
}

export const ThemesGuideView: React.FC<ThemesGuideViewProps> = ({
  lang,
  samples,
  sampleRate,
  config,
  onSelectTheme,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('ALL');
  const [hovered, setHovered] = useState<string | null>(null);
  const t = UI_TEXT[lang].themesGuide;

  const categories = ['ALL', ...Object.keys(THEME_CATEGORIES)];

  const filteredThemes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list =
      category === 'ALL' ? Object.keys(THEMES) : THEME_CATEGORIES[category] || [];
    if (!q) return list;
    return list.filter(
      (name) =>
        name.toLowerCase().includes(q) ||
        (THEME_FA[name] || '').toLowerCase().includes(q) ||
        (THEME_EN[name] || '').toLowerCase().includes(q)
    );
  }, [query, category]);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-white" style={{ textWrap: 'balance' }}>
            {t.title}
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">{t.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className={`h-4 w-4 text-slate-500 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                lang === 'fa' ? 'right-3' : 'left-3'
              }`}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className={`rounded-lg border border-slate-800 bg-[#121722] py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none w-60 ${
                lang === 'fa' ? 'pr-9 pl-3' : 'pl-9 pr-3'
              }`}
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {categories.map((cat) => {
          const label =
            cat === 'ALL'
              ? t.allCat
              : lang === 'fa'
              ? cat
              : THEME_CATEGORY_EN[cat] || cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                category === cat
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'bg-[#121722] border border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredThemes.map((name) => {
          const th = THEMES[name];
          const isCurrent = config.theme === name;
          const bgHex = rgbToHex(th.bg);
          const mainHex = rgbToHex(th.main);
          const accentHex = rgbToHex(th.accent);

          return (
            <div
              key={name}
              onMouseEnter={() => setHovered(name)}
              onMouseLeave={() => setHovered(null)}
              className={`rounded-xl border bg-[#121722] overflow-hidden transition-colors ${
                isCurrent ? 'border-sky-500' : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800/80">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-sm font-semibold text-white">{name}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-xs text-slate-400 truncate">
                    {lang === 'fa' ? THEME_FA[name] : THEME_EN[name]}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTheme(name)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'bg-slate-800 text-slate-200 hover:bg-sky-500 hover:text-slate-950'
                  }`}
                >
                  {isCurrent ? t.activeTheme : t.pickTheme}
                </button>
              </div>

              <div className="bg-[#090c12] p-3">
                <MiniCanvasPreview
                  samples={samples}
                  sampleRate={sampleRate}
                  style="neon"
                  theme={name}
                  width={360}
                  height={110}
                  animate={hovered === name}
                  className="rounded"
                />
              </div>

              <div
                className="px-4 py-2.5 flex items-center justify-between text-[11px] font-mono text-slate-400 border-t border-slate-800/70"
                dir="ltr"
              >
                <div className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-sm border border-white/20" style={{ backgroundColor: bgHex }} />
                  <span>{bgHex}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-sm border border-white/20" style={{ backgroundColor: mainHex }} />
                  <span>{mainHex}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-sm border border-white/20" style={{ backgroundColor: accentHex }} />
                  <span>{accentHex}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredThemes.length === 0 && (
        <div className="rounded-xl border border-slate-800 bg-[#121722] p-8 text-center text-sm text-slate-400">
          {t.empty}
        </div>
      )}
    </section>
  );
};

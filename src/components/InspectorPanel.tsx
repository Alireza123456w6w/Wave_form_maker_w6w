import React, { useState } from 'react';
import { Check, Copy, Download, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  COLOR_MODES,
  ENGINE,
  STYLES,
  StyleName,
  THEMES,
  THEME_FA,
  WaveformConfig,
  buildExportConfigJson,
  clamp,
  createDefaultConfig,
  generateCliCommand,
  normalizeHexColor,
  parseColor,
  resolveTheme,
  rgbToHex,
  styleParams,
} from '../shared/waveformConfig.ts';
import { Lang, THEME_EN, UI_TEXT } from '../shared/i18n.ts';

type InspectorTab = 'style' | 'analysis' | 'overlay' | 'export';

interface InspectorPanelProps {
  lang: Lang;
  config: WaveformConfig;
  mediaName: string;
  onChange: (updater: (prev: WaveformConfig) => WaveformConfig) => void;
  onResetAll: () => void;
  onOpenExport?: () => void;
}

const SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  isDefault?: boolean;
  resetTip?: string;
  onChange: (v: number) => void;
  onReset?: () => void;
}> = ({ label, value, min, max, step, unit = '', isDefault, resetTip, onChange, onReset }) => (
  <div className="flex flex-col gap-1.5">
    <div className="flex items-center justify-between text-xs">
      <span className="text-slate-300">{label}</span>
      <div className="flex items-center gap-2">
        <span className="font-mono tabular-nums text-sky-300">
          {Number.isInteger(step) ? value : Number(value.toFixed(3))}
          {unit ? ` ${unit}` : ''}
        </span>
        {onReset && !isDefault && (
          <button
            type="button"
            title={resetTip}
            onClick={onReset}
            className="text-slate-500 hover:text-slate-200 transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      dir="ltr"
      className="w-full h-1.5 bg-slate-800 rounded-lg accent-sky-500 cursor-pointer"
    />
  </div>
);

const ToggleRow: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ label, hint, checked, onChange }) => (
  <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none">
    <div>
      <div className="text-xs text-slate-200">{label}</div>
      {hint && <div className="text-[11px] text-slate-500">{hint}</div>}
    </div>
    <button
      type="button"
      dir="ltr"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors flex items-center ${
        checked ? 'bg-sky-500' : 'bg-slate-700'
      }`}
    >
      <span
        className={`block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-1'
        }`}
      />
    </button>
  </label>
);

const ColorField: React.FC<{
  label: string;
  value: string | null;
  fallbackHex: string;
  placeholder: string;
  onChange: (val: string | null) => void;
}> = ({ label, value, fallbackHex, placeholder, onChange }) => {
  const pickerHex = normalizeHexColor(value, fallbackHex);
  const hasCustom = Boolean(value && parseColor(value));
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="text-slate-300">{label}</span>
      <div className="flex items-center gap-1.5" dir="ltr">
        <label
          title={pickerHex}
          className="relative h-6 w-8 cursor-pointer rounded border border-slate-600 overflow-hidden shrink-0 shadow-inner"
          style={{ backgroundColor: pickerHex }}
        >
          <input
            type="color"
            value={pickerHex}
            onInput={(e) => onChange((e.target as HTMLInputElement).value)}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
          />
        </label>
        <input
          type="text"
          value={value || ''}
          placeholder={hasCustom ? pickerHex : `${placeholder} (${fallbackHex})`}
          onChange={(e) => {
            const v = e.target.value.trim();
            if (v === '') {
              onChange(null);
            } else {
              onChange(v.startsWith('#') || /^[0-9a-fA-F]{3,6}$/.test(v) ? (v.startsWith('#') ? v : `#${v}`) : v);
            }
          }}
          className="w-24 rounded border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] font-mono text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-slate-500 hover:text-slate-200"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  lang,
  config,
  mediaName,
  onChange,
  onResetAll,
  onOpenExport,
}) => {
  const [tab, setTab] = useState<InspectorTab>('style');
  const [copiedCli, setCopiedCli] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const [newThemeName, setNewThemeName] = useState('');
  const [newThemeBg, setNewThemeBg] = useState('#101820');
  const [newThemeMain, setNewThemeMain] = useState('#fee715');
  const [newThemeAccent, setNewThemeAccent] = useState('#ffffff');

  const t = UI_TEXT[lang].inspector;
  const eng = ENGINE[config.style];
  const { vis: effVis, an: effAn } = styleParams(config, config.style);
  const activeThemeName = config.theme === 'random' ? 'neon' : config.theme;
  const resolvedTheme = resolveTheme(config, activeThemeName);

  const setNullableVis = (section: 'fence' | 'radial' | 'siri' | 'area', key: string, val: any) => {
    onChange((prev) => ({
      ...prev,
      [section]: { ...prev[section], [key]: val },
    }));
  };

  const setDirectVis = (section: 'bars' | 'scroll' | 'scope', key: string, val: any) => {
    onChange((prev) => ({
      ...prev,
      [section]: { ...prev[section], [key]: val },
    }));
  };

  const setAn = (key: keyof WaveformConfig['analysis'], val: any) => {
    onChange((prev) => ({
      ...prev,
      analysis: { ...prev.analysis, [key]: val },
    }));
  };

  const toggleMultiStyle = (st: StyleName) => {
    onChange((prev) => {
      const exists = prev.styles.includes(st);
      const next = exists ? prev.styles.filter((x) => x !== st) : [...prev.styles, st];
      if (!next.length) return prev;
      return { ...prev, styles: next };
    });
  };

  const toggleMultiTheme = (th: string) => {
    onChange((prev) => {
      const exists = prev.themes.includes(th);
      const next = exists ? prev.themes.filter((x) => x !== th) : [...prev.themes, th];
      if (!next.length) return prev;
      return { ...prev, themes: next };
    });
  };

  const addCustomTheme = () => {
    const clean = newThemeName.trim().replace(/[^\w-]/g, '-');
    if (!clean || clean === 'all' || clean === 'random') return;
    onChange((prev) => ({
      ...prev,
      custom_themes: {
        ...prev.custom_themes,
        [clean]: { bg: newThemeBg, main: newThemeMain, accent: newThemeAccent },
      },
      theme: clean,
      themes: [clean],
    }));
    setNewThemeName('');
  };

  const cliText = generateCliCommand(config, mediaName);
  const configJsonText = JSON.stringify(buildExportConfigJson(config), null, 2);

  const copyText = async (text: string, which: 'cli' | 'json') => {
    await navigator.clipboard.writeText(text);
    if (which === 'cli') {
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1800);
    } else {
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    }
  };

  const downloadConfigJson = () => {
    const blob = new Blob([configJsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'config.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const allThemeNames = [...Object.keys(THEMES), ...Object.keys(config.custom_themes || {})];

  return (
    <aside className="flex flex-col rounded-xl border border-slate-800 bg-[#121722] overflow-hidden h-full">
      <div className="grid grid-cols-4 border-b border-slate-800 bg-[#0e131d] p-1 gap-1">
        {(
          [
            ['style', t.tabs.style],
            ['analysis', t.tabs.analysis],
            ['overlay', t.tabs.overlay],
            ['export', t.tabs.export],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`py-2 px-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              tab === id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-5 max-h-[780px]">
        {tab === 'style' && (
          <>
            <div className="flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-100">
                  {t.styleSettings} <span className="font-mono text-sky-400">{config.style}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    const def = createDefaultConfig();
                    onChange((prev) => ({ ...prev, [eng]: (def as any)[eng] }));
                  }}
                  className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{t.defaultBtn}</span>
                </button>
              </div>

              {eng === 'fence' && (
                <div className="flex flex-col gap-3">
                  <SliderRow
                    label={t.fence.count}
                    value={effVis.count}
                    min={4}
                    max={200}
                    step={1}
                    isDefault={config.fence.count === null}
                    resetTip={t.resetStyleTip}
                    onChange={(v) => setNullableVis('fence', 'count', v)}
                    onReset={() => setNullableVis('fence', 'count', null)}
                  />
                  <SliderRow
                    label={t.fence.width}
                    value={effVis.width}
                    min={0.05}
                    max={1}
                    step={0.05}
                    isDefault={config.fence.width === null}
                    resetTip={t.resetStyleTip}
                    onChange={(v) => setNullableVis('fence', 'width', v)}
                    onReset={() => setNullableVis('fence', 'width', null)}
                  />
                  <SliderRow
                    label={t.fence.segments}
                    value={effVis.segments}
                    min={0}
                    max={40}
                    step={1}
                    isDefault={config.fence.segments === null}
                    resetTip={t.resetStyleTip}
                    onChange={(v) => setNullableVis('fence', 'segments', v)}
                    onReset={() => setNullableVis('fence', 'segments', null)}
                  />
                  {effVis.segments > 0 && (
                    <SliderRow
                      label={t.fence.segmentGap}
                      value={effVis.segment_gap}
                      min={0}
                      max={0.8}
                      step={0.05}
                      isDefault={config.fence.segment_gap === null}
                      resetTip={t.resetStyleTip}
                      onChange={(v) => setNullableVis('fence', 'segment_gap', v)}
                      onReset={() => setNullableVis('fence', 'segment_gap', null)}
                    />
                  )}
                  <SliderRow
                    label={t.fence.minHeight}
                    value={effVis.min_height}
                    min={0}
                    max={0.25}
                    step={0.005}
                    isDefault={config.fence.min_height === null}
                    resetTip={t.resetStyleTip}
                    onChange={(v) => setNullableVis('fence', 'min_height', v)}
                    onReset={() => setNullableVis('fence', 'min_height', null)}
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{t.colorMode}</span>
                    <select
                      value={effVis.color_mode}
                      onChange={(e) => setNullableVis('fence', 'color_mode', e.target.value)}
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-mono text-slate-200"
                    >
                      {COLOR_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <ToggleRow
                    label={t.fence.rounded}
                    checked={effVis.rounded}
                    onChange={(v) => setNullableVis('fence', 'rounded', v)}
                  />
                  <ToggleRow
                    label={t.fence.mirror}
                    checked={effVis.mirror}
                    onChange={(v) => setNullableVis('fence', 'mirror', v)}
                  />
                  <ToggleRow
                    label={t.fence.dots}
                    checked={effVis.dots}
                    onChange={(v) => setNullableVis('fence', 'dots', v)}
                  />
                  <ToggleRow
                    label={t.fence.showUnlit}
                    checked={effVis.show_unlit}
                    onChange={(v) => setNullableVis('fence', 'show_unlit', v)}
                  />
                  <ToggleRow
                    label={t.fence.baseline}
                    checked={effVis.baseline}
                    onChange={(v) => setNullableVis('fence', 'baseline', v)}
                  />
                  <ToggleRow
                    label={t.fence.caps}
                    checked={effVis.caps}
                    onChange={(v) => setNullableVis('fence', 'caps', v)}
                  />
                  {effVis.caps && (
                    <div className="flex flex-col gap-2.5 pt-1 border-t border-slate-800/70">
                      <SliderRow
                        label={t.fence.capHeight}
                        value={effVis.cap_height}
                        min={0.005}
                        max={0.1}
                        step={0.005}
                        onChange={(v) => setNullableVis('fence', 'cap_height', v)}
                      />
                      <SliderRow
                        label={t.fence.capHold}
                        value={effVis.cap_hold}
                        min={0}
                        max={2}
                        step={0.05}
                        unit="s"
                        onChange={(v) => setNullableVis('fence', 'cap_hold', v)}
                      />
                      <SliderRow
                        label={t.fence.capFall}
                        value={effVis.cap_fall}
                        min={0.1}
                        max={4}
                        step={0.1}
                        onChange={(v) => setNullableVis('fence', 'cap_fall', v)}
                      />
                    </div>
                  )}
                </div>
              )}

              {eng === 'radial' && (
                <div className="flex flex-col gap-3">
                  <SliderRow
                    label={t.radial.count}
                    value={effVis.count}
                    min={8}
                    max={240}
                    step={2}
                    onChange={(v) => setNullableVis('radial', 'count', v)}
                  />
                  <SliderRow
                    label={t.radial.inner}
                    value={effVis.inner}
                    min={0.05}
                    max={0.85}
                    step={0.05}
                    onChange={(v) => setNullableVis('radial', 'inner', v)}
                  />
                  <SliderRow
                    label={t.radial.length}
                    value={effVis.length}
                    min={0.1}
                    max={0.95}
                    step={0.05}
                    onChange={(v) => setNullableVis('radial', 'length', v)}
                  />
                  <SliderRow
                    label={t.radial.width}
                    value={effVis.width}
                    min={0.05}
                    max={1}
                    step={0.05}
                    onChange={(v) => setNullableVis('radial', 'width', v)}
                  />
                  <SliderRow
                    label={t.radial.spin}
                    value={effVis.spin}
                    min={-180}
                    max={180}
                    step={5}
                    unit="°/s"
                    onChange={(v) => setNullableVis('radial', 'spin', v)}
                  />
                  <SliderRow
                    label={t.radial.minHeight}
                    value={effVis.min_height}
                    min={0}
                    max={0.3}
                    step={0.01}
                    onChange={(v) => setNullableVis('radial', 'min_height', v)}
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{t.colorMode}</span>
                    <select
                      value={effVis.color_mode}
                      onChange={(e) => setNullableVis('radial', 'color_mode', e.target.value)}
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-mono text-slate-200"
                    >
                      {COLOR_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <ToggleRow
                    label={t.radial.rounded}
                    checked={effVis.rounded}
                    onChange={(v) => setNullableVis('radial', 'rounded', v)}
                  />
                  <ToggleRow
                    label={t.radial.mirror}
                    checked={effVis.mirror}
                    onChange={(v) => setNullableVis('radial', 'mirror', v)}
                  />
                  <ToggleRow
                    label={t.radial.ring}
                    checked={effVis.ring}
                    onChange={(v) => setNullableVis('radial', 'ring', v)}
                  />
                </div>
              )}

              {eng === 'siri' && (
                <div className="flex flex-col gap-3">
                  <SliderRow
                    label={t.siri.layers}
                    value={effVis.layers}
                    min={1}
                    max={8}
                    step={1}
                    onChange={(v) => setNullableVis('siri', 'layers', v)}
                  />
                  <SliderRow
                    label={t.siri.amplitude}
                    value={effVis.amplitude}
                    min={0.1}
                    max={1}
                    step={0.05}
                    onChange={(v) => setNullableVis('siri', 'amplitude', v)}
                  />
                  <SliderRow
                    label={t.siri.thickness}
                    value={effVis.thickness}
                    min={0}
                    max={20}
                    step={0.5}
                    unit="px"
                    onChange={(v) => setNullableVis('siri', 'thickness', v)}
                  />
                  <SliderRow
                    label={t.siri.speed}
                    value={effVis.speed}
                    min={0}
                    max={5}
                    step={0.1}
                    onChange={(v) => setNullableVis('siri', 'speed', v)}
                  />
                  <SliderRow
                    label={t.siri.waves}
                    value={effVis.waves}
                    min={0.5}
                    max={8}
                    step={0.5}
                    onChange={(v) => setNullableVis('siri', 'waves', v)}
                  />
                  <SliderRow
                    label={t.siri.sharpness}
                    value={effVis.sharpness}
                    min={0.5}
                    max={6}
                    step={0.25}
                    onChange={(v) => setNullableVis('siri', 'sharpness', v)}
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{t.colorMode}</span>
                    <select
                      value={effVis.color_mode}
                      onChange={(e) => setNullableVis('siri', 'color_mode', e.target.value)}
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-mono text-slate-200"
                    >
                      <option value="gradient">gradient</option>
                      <option value="solid">solid</option>
                    </select>
                  </div>
                </div>
              )}

              {eng === 'area' && (
                <div className="flex flex-col gap-3">
                  <SliderRow
                    label={t.area.count}
                    value={effVis.count}
                    min={8}
                    max={200}
                    step={2}
                    onChange={(v) => setNullableVis('area', 'count', v)}
                  />
                  <SliderRow
                    label={t.area.outlineWidth}
                    value={effVis.outline_width}
                    min={0}
                    max={12}
                    step={0.5}
                    unit="px"
                    onChange={(v) => setNullableVis('area', 'outline_width', v)}
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{t.colorMode}</span>
                    <select
                      value={effVis.color_mode}
                      onChange={(e) => setNullableVis('area', 'color_mode', e.target.value)}
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-mono text-slate-200"
                    >
                      {COLOR_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <ToggleRow
                    label={t.area.mirror}
                    checked={effVis.mirror}
                    onChange={(v) => setNullableVis('area', 'mirror', v)}
                  />
                  <ToggleRow
                    label={t.area.fill}
                    checked={effVis.fill}
                    onChange={(v) => setNullableVis('area', 'fill', v)}
                  />
                  <ToggleRow
                    label={t.area.outline}
                    checked={effVis.outline}
                    onChange={(v) => setNullableVis('area', 'outline', v)}
                  />
                  <ToggleRow
                    label={t.area.baseline}
                    checked={effVis.baseline}
                    onChange={(v) => setNullableVis('area', 'baseline', v)}
                  />
                </div>
              )}

              {eng === 'bars' && (
                <div className="flex flex-col gap-3">
                  <SliderRow
                    label={t.bars.count}
                    value={config.bars.count}
                    min={0}
                    max={250}
                    step={1}
                    onChange={(v) => setDirectVis('bars', 'count', v)}
                  />
                  <SliderRow
                    label={t.bars.width}
                    value={config.bars.width}
                    min={0.1}
                    max={1}
                    step={0.05}
                    onChange={(v) => setDirectVis('bars', 'width', v)}
                  />
                  <SliderRow
                    label={t.bars.minHeight}
                    value={config.bars.min_height}
                    min={0}
                    max={0.25}
                    step={0.005}
                    onChange={(v) => setDirectVis('bars', 'min_height', v)}
                  />
                  <SliderRow
                    label={t.bars.gamma}
                    value={config.bars.gamma}
                    min={0.2}
                    max={2.5}
                    step={0.05}
                    onChange={(v) => setDirectVis('bars', 'gamma', v)}
                  />
                  <SliderRow
                    label={t.bars.gain}
                    value={config.bars.gain}
                    min={0.2}
                    max={4}
                    step={0.1}
                    onChange={(v) => setDirectVis('bars', 'gain', v)}
                  />
                  <SliderRow
                    label={t.bars.playheadWidth}
                    value={config.bars.playhead_width}
                    min={0}
                    max={12}
                    step={1}
                    unit="px"
                    onChange={(v) => setDirectVis('bars', 'playhead_width', v)}
                  />
                  <ToggleRow
                    label={t.bars.rounded}
                    checked={config.bars.rounded}
                    onChange={(v) => setDirectVis('bars', 'rounded', v)}
                  />
                  <ToggleRow
                    label={t.bars.mirror}
                    checked={config.bars.mirror}
                    onChange={(v) => setDirectVis('bars', 'mirror', v)}
                  />
                  <ToggleRow
                    label={t.bars.gradient}
                    checked={config.bars.gradient}
                    onChange={(v) => setDirectVis('bars', 'gradient', v)}
                  />
                  <ToggleRow
                    label={t.bars.showUnplayed}
                    checked={config.bars.show_unplayed}
                    onChange={(v) => setDirectVis('bars', 'show_unplayed', v)}
                  />
                  <ToggleRow
                    label={t.bars.playhead}
                    checked={config.bars.playhead}
                    onChange={(v) => setDirectVis('bars', 'playhead', v)}
                  />
                </div>
              )}

              {eng === 'scroll' && (
                <div className="flex flex-col gap-3">
                  <SliderRow
                    label={t.scroll.barsVisible}
                    value={config.scroll.bars_visible}
                    min={10}
                    max={200}
                    step={2}
                    onChange={(v) => setDirectVis('scroll', 'bars_visible', v)}
                  />
                  <SliderRow
                    label={t.scroll.barsPerSecond}
                    value={config.scroll.bars_per_second}
                    min={2}
                    max={50}
                    step={1}
                    onChange={(v) => setDirectVis('scroll', 'bars_per_second', v)}
                  />
                  <SliderRow
                    label={t.scroll.width}
                    value={config.scroll.width}
                    min={0.1}
                    max={1}
                    step={0.05}
                    onChange={(v) => setDirectVis('scroll', 'width', v)}
                  />
                  <SliderRow
                    label={t.scroll.nowPosition}
                    value={config.scroll.now_position}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(v) => setDirectVis('scroll', 'now_position', v)}
                  />
                  <SliderRow
                    label={t.scroll.minHeight}
                    value={config.scroll.min_height}
                    min={0}
                    max={0.25}
                    step={0.005}
                    onChange={(v) => setDirectVis('scroll', 'min_height', v)}
                  />
                  <SliderRow
                    label={t.scroll.gamma}
                    value={config.scroll.gamma}
                    min={0.2}
                    max={2.5}
                    step={0.05}
                    onChange={(v) => setDirectVis('scroll', 'gamma', v)}
                  />
                  <SliderRow
                    label={t.scroll.gain}
                    value={config.scroll.gain}
                    min={0.2}
                    max={4}
                    step={0.1}
                    onChange={(v) => setDirectVis('scroll', 'gain', v)}
                  />
                  <SliderRow
                    label={t.scroll.playheadWidth}
                    value={config.scroll.playhead_width}
                    min={0}
                    max={12}
                    step={1}
                    unit="px"
                    onChange={(v) => setDirectVis('scroll', 'playhead_width', v)}
                  />
                  <ToggleRow
                    label={t.scroll.rounded}
                    checked={config.scroll.rounded}
                    onChange={(v) => setDirectVis('scroll', 'rounded', v)}
                  />
                  <ToggleRow
                    label={t.scroll.mirror}
                    checked={config.scroll.mirror}
                    onChange={(v) => setDirectVis('scroll', 'mirror', v)}
                  />
                  <ToggleRow
                    label={t.scroll.gradient}
                    checked={config.scroll.gradient}
                    onChange={(v) => setDirectVis('scroll', 'gradient', v)}
                  />
                  <ToggleRow
                    label={t.scroll.showUnplayed}
                    checked={config.scroll.show_unplayed}
                    onChange={(v) => setDirectVis('scroll', 'show_unplayed', v)}
                  />
                  <ToggleRow
                    label={t.scroll.playhead}
                    checked={config.scroll.playhead}
                    onChange={(v) => setDirectVis('scroll', 'playhead', v)}
                  />
                </div>
              )}

              {eng === 'scope' && (
                <div className="flex flex-col gap-3">
                  <SliderRow
                    label={t.scope.windowMs}
                    value={config.scope.window_ms}
                    min={5}
                    max={250}
                    step={5}
                    unit="ms"
                    onChange={(v) => setDirectVis('scope', 'window_ms', v)}
                  />
                  <SliderRow
                    label={t.scope.lineWidth}
                    value={config.scope.line_width}
                    min={0}
                    max={20}
                    step={0.5}
                    unit="px"
                    onChange={(v) => setDirectVis('scope', 'line_width', v)}
                  />
                  <SliderRow
                    label={t.scope.glowSize}
                    value={config.scope.glow_size}
                    min={1}
                    max={8}
                    step={0.2}
                    onChange={(v) => setDirectVis('scope', 'glow_size', v)}
                  />
                  <SliderRow
                    label={t.scope.gain}
                    value={config.scope.gain}
                    min={0.2}
                    max={5}
                    step={0.1}
                    onChange={(v) => setDirectVis('scope', 'gain', v)}
                  />
                  <ToggleRow
                    label={t.scope.glow}
                    checked={config.scope.glow}
                    onChange={(v) => setDirectVis('scope', 'glow', v)}
                  />
                  <ToggleRow
                    label={t.scope.core}
                    checked={config.scope.core}
                    onChange={(v) => setDirectVis('scope', 'core', v)}
                  />
                  <ToggleRow
                    label={t.scope.baseline}
                    checked={config.scope.baseline}
                    onChange={(v) => setDirectVis('scope', 'baseline', v)}
                  />
                  <ToggleRow
                    label={t.scope.trigger}
                    checked={config.scope.trigger}
                    onChange={(v) => setDirectVis('scope', 'trigger', v)}
                  />
                </div>
              )}
            </div>

            <div className="border-t border-slate-800 pt-4 flex flex-col gap-2.5">
              <h3 className="text-xs font-semibold text-slate-100">{t.colorsTitle}</h3>
              <ColorField
                label={t.colorLabels.bg}
                value={config.colors.bg}
                fallbackHex={rgbToHex(resolvedTheme.bg)}
                placeholder={t.themePlaceholder}
                onChange={(v) => onChange((p) => ({ ...p, colors: { ...p.colors, bg: v } }))}
              />
              <ColorField
                label={t.colorLabels.bg2}
                value={config.colors.bg2}
                fallbackHex={resolvedTheme.bg2 ? rgbToHex(resolvedTheme.bg2) : rgbToHex(resolvedTheme.bg)}
                placeholder={t.themePlaceholder}
                onChange={(v) => onChange((p) => ({ ...p, colors: { ...p.colors, bg2: v } }))}
              />
              <ColorField
                label={t.colorLabels.main}
                value={config.colors.main}
                fallbackHex={rgbToHex(resolvedTheme.main)}
                placeholder={t.themePlaceholder}
                onChange={(v) => onChange((p) => ({ ...p, colors: { ...p.colors, main: v } }))}
              />
              <ColorField
                label={t.colorLabels.accent}
                value={config.colors.accent}
                fallbackHex={rgbToHex(resolvedTheme.accent)}
                placeholder={t.themePlaceholder}
                onChange={(v) => onChange((p) => ({ ...p, colors: { ...p.colors, accent: v } }))}
              />
              <ColorField
                label={t.colorLabels.dim}
                value={config.colors.dim}
                fallbackHex={rgbToHex(resolvedTheme.dim)}
                placeholder={t.themePlaceholder}
                onChange={(v) => onChange((p) => ({ ...p, colors: { ...p.colors, dim: v } }))}
              />
              <ColorField
                label={t.colorLabels.glow}
                value={config.colors.glow}
                fallbackHex={rgbToHex(resolvedTheme.glow)}
                placeholder={t.themePlaceholder}
                onChange={(v) => onChange((p) => ({ ...p, colors: { ...p.colors, glow: v } }))}
              />
              <ColorField
                label={t.colorLabels.text}
                value={config.colors.text}
                fallbackHex={rgbToHex(resolvedTheme.text)}
                placeholder={t.themePlaceholder}
                onChange={(v) => onChange((p) => ({ ...p, colors: { ...p.colors, text: v } }))}
              />
            </div>

            <div className="border-t border-slate-800 pt-4 flex flex-col gap-2.5">
              <h3 className="text-xs font-semibold text-slate-100">{t.customThemesTitle}</h3>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newThemeName}
                  onChange={(e) => setNewThemeName(e.target.value)}
                  placeholder={t.customThemePlaceholder}
                  dir="ltr"
                  className="flex-1 rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-200 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addCustomTheme}
                  className="flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1.5 text-xs text-sky-300 hover:bg-slate-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.addBtn}</span>
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-400" dir="ltr">
                {(
                  [
                    ['bg', newThemeBg, setNewThemeBg],
                    ['main', newThemeMain, setNewThemeMain],
                    ['accent', newThemeAccent, setNewThemeAccent],
                  ] as const
                ).map(([lbl, hex, setter]) => (
                  <label
                    key={lbl}
                    className="flex items-center justify-between rounded border border-slate-800 bg-slate-900 px-2 py-1.5 cursor-pointer"
                  >
                    <span>{lbl}</span>
                    <span
                      className="relative h-4 w-6 rounded border border-slate-600 overflow-hidden shrink-0"
                      style={{ backgroundColor: hex }}
                    >
                      <input
                        type="color"
                        value={hex}
                        onInput={(e) => setter((e.target as HTMLInputElement).value)}
                        onChange={(e) => setter(e.target.value)}
                        className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                      />
                    </span>
                  </label>
                ))}
              </div>
              {Object.keys(config.custom_themes || {}).length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {Object.entries(config.custom_themes).map(([name, val]) => (
                    <div
                      key={name}
                      className="flex items-center gap-1.5 rounded border border-slate-800 bg-slate-900 px-2 py-1 text-xs font-mono"
                    >
                      <button
                        type="button"
                        onClick={() => onChange((p) => ({ ...p, theme: name, themes: [name] }))}
                        className="flex items-center gap-1.5 text-slate-200 hover:text-sky-300"
                      >
                        <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: val.main }} />
                        <span>{name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChange((p) => {
                            const copy = { ...p.custom_themes };
                            delete copy[name];
                            return {
                              ...p,
                              custom_themes: copy,
                              theme: p.theme === name ? 'white' : p.theme,
                              themes: p.themes.filter((x) => x !== name).length
                                ? p.themes.filter((x) => x !== name)
                                : ['white'],
                            };
                          })
                        }
                        className="text-slate-500 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'analysis' && (
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-100">{t.analysis.title}</h3>
              <button
                type="button"
                onClick={() => {
                  const def = createDefaultConfig();
                  onChange((prev) => ({ ...prev, analysis: def.analysis, layout: def.layout }));
                }}
                className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t.analysis.reset}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex flex-col gap-1">
                <span className="text-slate-400">{t.analysis.precision}</span>
                <select
                  value={effAn.precision}
                  onChange={(e) => setAn('precision', e.target.value)}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-slate-200"
                >
                  <option value="auto">auto</option>
                  <option value="fast">fast (16kHz)</option>
                  <option value="high">high (32kHz + bass)</option>
                  <option value="ultra">ultra (44.1kHz)</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-slate-400">{t.analysis.scale}</span>
                <select
                  value={effAn.scale}
                  onChange={(e) => setAn('scale', e.target.value)}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-slate-200"
                >
                  <option value="log">{t.analysis.scaleLog}</option>
                  <option value="linear">{t.analysis.scaleLin}</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">{t.analysis.fftSize}</span>
              <select
                value={effAn.fft_size === null ? 'auto' : String(effAn.fft_size)}
                onChange={(e) =>
                  setAn('fft_size', e.target.value === 'auto' ? null : Number(e.target.value))
                }
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-200"
              >
                <option value="auto">{t.analysis.auto}</option>
                {[256, 512, 1024, 2048, 4096, 8192].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>

            <SliderRow
              label={t.analysis.minFreq}
              value={effAn.min_freq}
              min={0}
              max={2000}
              step={10}
              unit="Hz"
              onChange={(v) => setAn('min_freq', Math.min(v, effAn.max_freq - 100))}
            />
            <SliderRow
              label={t.analysis.maxFreq}
              value={effAn.max_freq}
              min={500}
              max={16000}
              step={100}
              unit="Hz"
              onChange={(v) => setAn('max_freq', Math.max(v, effAn.min_freq + 100))}
            />
            <SliderRow
              label={t.analysis.dynamics}
              value={effAn.dynamics}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => setAn('dynamics', v)}
            />
            <SliderRow
              label={t.analysis.punch}
              value={effAn.punch}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => setAn('punch', v)}
            />
            <SliderRow
              label={t.analysis.balance}
              value={effAn.balance}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => setAn('balance', v)}
            />
            <SliderRow
              label={t.analysis.smoothBands}
              value={effAn.smooth_bands}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => setAn('smooth_bands', v)}
            />
            <SliderRow
              label={t.analysis.tilt}
              value={effAn.tilt}
              min={-6}
              max={10}
              step={0.5}
              unit="dB"
              onChange={(v) => setAn('tilt', v)}
            />
            <SliderRow
              label={t.analysis.floorDb}
              value={effAn.floor_db}
              min={-90}
              max={-15}
              step={1}
              unit="dB"
              onChange={(v) => setAn('floor_db', v)}
            />
            <SliderRow
              label={t.analysis.gain}
              value={effAn.gain}
              min={0.2}
              max={4}
              step={0.05}
              onChange={(v) => setAn('gain', v)}
            />
            <SliderRow
              label={t.analysis.attackMs}
              value={effAn.attack_ms}
              min={5}
              max={300}
              step={5}
              unit="ms"
              onChange={(v) => setAn('attack_ms', v)}
            />
            <SliderRow
              label={t.analysis.releaseMs}
              value={effAn.release_ms}
              min={20}
              max={600}
              step={10}
              unit="ms"
              onChange={(v) => setAn('release_ms', v)}
            />

            <div className="border-t border-slate-800 pt-3 flex flex-col gap-3">
              <h4 className="text-xs font-semibold text-slate-200">{t.analysis.layoutTitle}</h4>
              <SliderRow
                label={t.analysis.margin}
                value={config.layout.margin}
                min={0}
                max={0.25}
                step={0.01}
                onChange={(v) => onChange((p) => ({ ...p, layout: { ...p.layout, margin: v } }))}
              />
              <SliderRow
                label={t.analysis.height}
                value={config.layout.height}
                min={0.2}
                max={1}
                step={0.02}
                onChange={(v) => onChange((p) => ({ ...p, layout: { ...p.layout, height: v } }))}
              />
            </div>
          </div>
        )}

        {tab === 'overlay' && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold text-slate-100">{t.overlay.sizeTitle}</h3>
              <div className="flex flex-wrap gap-1.5" dir="ltr">
                {['720x180', '640x240', '500x500', '1080x1080', '1280x360', '1920x400'].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onChange((p) => ({ ...p, size: sz }))}
                    className={`px-2 py-1 rounded text-[11px] font-mono border ${
                      config.size === sz
                        ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">{t.overlay.customSize}</span>
                <input
                  type="text"
                  dir="ltr"
                  value={config.size}
                  onChange={(e) => onChange((p) => ({ ...p, size: e.target.value }))}
                  className="w-28 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-200"
                />
              </div>

              <SliderRow
                label={t.overlay.fps}
                value={config.fps}
                min={5}
                max={60}
                step={1}
                onChange={(v) => onChange((p) => ({ ...p, fps: v }))}
              />
              <SliderRow
                label={t.overlay.smooth}
                value={config.smooth}
                min={1}
                max={3}
                step={1}
                onChange={(v) => onChange((p) => ({ ...p, smooth: v }))}
              />
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">{t.overlay.start}</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    dir="ltr"
                    value={config.start}
                    onChange={(e) => onChange((p) => ({ ...p, start: Math.max(0, Number(e.target.value) || 0) }))}
                    className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-200"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">{t.overlay.seconds}</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    dir="ltr"
                    value={config.seconds}
                    onChange={(e) => onChange((p) => ({ ...p, seconds: Math.max(0, Number(e.target.value) || 0) }))}
                    className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-200"
                  />
                </label>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 flex flex-col gap-3">
              <ToggleRow
                label={t.overlay.progressEnable}
                checked={config.progress_bar.enabled}
                onChange={(v) =>
                  onChange((p) => ({ ...p, progress_bar: { ...p.progress_bar, enabled: v } }))
                }
              />
              {config.progress_bar.enabled && (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{t.overlay.progressPos}</span>
                    <select
                      value={config.progress_bar.position}
                      onChange={(e) =>
                        onChange((p) => ({
                          ...p,
                          progress_bar: { ...p.progress_bar, position: e.target.value as 'top' | 'bottom' },
                        }))
                      }
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-200"
                    >
                      <option value="bottom">{t.overlay.posBottom}</option>
                      <option value="top">{t.overlay.posTop}</option>
                    </select>
                  </div>
                  <SliderRow
                    label={t.overlay.progressHeight}
                    value={config.progress_bar.height}
                    min={0.005}
                    max={0.15}
                    step={0.005}
                    onChange={(v) =>
                      onChange((p) => ({ ...p, progress_bar: { ...p.progress_bar, height: v } }))
                    }
                  />
                  <ColorField
                    label={t.overlay.progressColor}
                    value={config.progress_bar.color}
                    fallbackHex={rgbToHex(resolvedTheme.prog)}
                    placeholder={t.themePlaceholder}
                    onChange={(v) =>
                      onChange((p) => ({ ...p, progress_bar: { ...p.progress_bar, color: v } }))
                    }
                  />
                </>
              )}
            </div>

            <div className="border-t border-slate-800 pt-4 flex flex-col gap-3">
              <ToggleRow
                label={t.overlay.textEnable}
                checked={config.text.enabled}
                onChange={(v) => onChange((p) => ({ ...p, text: { ...p.text, enabled: v } }))}
              />
              {config.text.enabled && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-slate-400">{t.overlay.textContent}</span>
                    <input
                      type="text"
                      value={config.text.content}
                      onChange={(e) =>
                        onChange((p) => ({ ...p, text: { ...p.text, content: e.target.value } }))
                      }
                      dir="ltr"
                      className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-200"
                    />
                  </div>

                  {/* Interactive 3x3 Anchor Grid + Custom Frame Pad */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{t.overlay.textPos}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onChange((p) => ({
                            ...p,
                            text: {
                              ...p.text,
                              position: 'top-left',
                              x: 0.5,
                              y: 0.14,
                              align: 'auto',
                              offset_x: 0,
                              offset_y: 0,
                            },
                          }))
                        }
                        className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{t.overlay.textResetPos}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5" dir="ltr">
                      {(
                        [
                          'top-left',
                          'top',
                          'top-right',
                          'left',
                          'center',
                          'right',
                          'bottom-left',
                          'bottom',
                          'bottom-right',
                        ] as const
                      ).map((tp) => (
                        <button
                          key={tp}
                          type="button"
                          onClick={() =>
                            onChange((p) => ({
                              ...p,
                              text: { ...p.text, position: tp },
                            }))
                          }
                          className={`py-1.5 px-1 rounded border text-[11px] font-mono transition-colors cursor-pointer ${
                            config.text.position === tp
                              ? 'border-sky-500 bg-sky-500/20 text-sky-300 font-semibold'
                              : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {tp}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onChange((p) => ({
                          ...p,
                          text: { ...p.text, position: 'custom' },
                        }))
                      }
                      className={`w-full py-1.5 rounded border text-xs font-medium transition-colors cursor-pointer ${
                        config.text.position === 'custom'
                          ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                          : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {t.overlay.textPosCustom}
                    </button>

                    {/* Clickable XY Frame Locator */}
                    <div
                      dir="ltr"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const rx = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
                        const ry = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
                        onChange((p) => ({
                          ...p,
                          text: {
                            ...p.text,
                            position: 'custom',
                            x: Number(rx.toFixed(2)),
                            y: Number(ry.toFixed(2)),
                          },
                        }));
                      }}
                      title={t.overlay.textPosHint}
                      className="relative h-20 w-full rounded-lg border border-slate-700 bg-[#080b11] cursor-crosshair overflow-hidden select-none"
                    >
                      <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-slate-800" />
                      <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-slate-800" />
                      {(() => {
                        const pos = config.text.position;
                        const px =
                          pos === 'custom'
                            ? clamp(config.text.x ?? 0.5, 0, 1) * 100
                            : pos.endsWith('left')
                            ? 10
                            : pos.endsWith('right')
                            ? 90
                            : 50;
                        const py =
                          pos === 'custom'
                            ? clamp(config.text.y ?? 0.14, 0, 1) * 100
                            : pos.startsWith('top')
                            ? 16
                            : pos.startsWith('bottom')
                            ? 84
                            : 50;
                        return (
                          <span
                            className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-400 ring-4 ring-sky-400/25 shadow"
                            style={{ left: `${px}%`, top: `${py}%` }}
                          />
                        );
                      })()}
                      <span className="absolute bottom-1 right-2 text-[10px] font-mono text-slate-500">
                        {config.text.position === 'custom'
                          ? `${Math.round((config.text.x ?? 0.5) * 100)}%, ${Math.round((config.text.y ?? 0.14) * 100)}%`
                          : config.text.position}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">{t.overlay.textPosHint}</p>

                    {config.text.position === 'custom' && (
                      <div className="flex flex-col gap-2.5 rounded-lg border border-slate-800/80 bg-[#0b0e14] p-2.5">
                        <SliderRow
                          label={t.overlay.textX}
                          value={Math.round((config.text.x ?? 0.5) * 100)}
                          min={0}
                          max={100}
                          step={1}
                          unit="%"
                          onChange={(v) =>
                            onChange((p) => ({ ...p, text: { ...p.text, x: v / 100 } }))
                          }
                        />
                        <SliderRow
                          label={t.overlay.textY}
                          value={Math.round((config.text.y ?? 0.14) * 100)}
                          min={0}
                          max={100}
                          step={1}
                          unit="%"
                          onChange={(v) =>
                            onChange((p) => ({ ...p, text: { ...p.text, y: v / 100 } }))
                          }
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs pt-0.5">
                      <span className="text-slate-300">{t.overlay.textAlign}</span>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            ['auto', t.overlay.alignAuto],
                            ['left', t.overlay.alignLeft],
                            ['center', t.overlay.alignCenter],
                            ['right', t.overlay.alignRight],
                          ] as const
                        ).map(([val, lbl]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() =>
                              onChange((p) => ({ ...p, text: { ...p.text, align: val } }))
                            }
                            className={`px-2 py-1 rounded border text-[11px] cursor-pointer ${
                              (config.text.align || 'auto') === val
                                ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <SliderRow
                      label={t.overlay.textOffsetX}
                      value={Math.round((config.text.offset_x ?? 0) * 100)}
                      min={-40}
                      max={40}
                      step={1}
                      unit="%"
                      isDefault={(config.text.offset_x ?? 0) === 0}
                      onReset={() =>
                        onChange((p) => ({ ...p, text: { ...p.text, offset_x: 0 } }))
                      }
                      onChange={(v) =>
                        onChange((p) => ({ ...p, text: { ...p.text, offset_x: v / 100 } }))
                      }
                    />
                    <SliderRow
                      label={t.overlay.textOffsetY}
                      value={Math.round((config.text.offset_y ?? 0) * 100)}
                      min={-40}
                      max={40}
                      step={1}
                      unit="%"
                      isDefault={(config.text.offset_y ?? 0) === 0}
                      onReset={() =>
                        onChange((p) => ({ ...p, text: { ...p.text, offset_y: 0 } }))
                      }
                      onChange={(v) =>
                        onChange((p) => ({ ...p, text: { ...p.text, offset_y: v / 100 } }))
                      }
                    />
                  </div>

                  <SliderRow
                    label={t.overlay.textSize}
                    value={config.text.size}
                    min={0.04}
                    max={0.35}
                    step={0.01}
                    onChange={(v) => onChange((p) => ({ ...p, text: { ...p.text, size: v } }))}
                  />
                  <ColorField
                    label={t.overlay.textColor}
                    value={config.text.color}
                    fallbackHex={rgbToHex(resolvedTheme.text)}
                    placeholder={t.themePlaceholder}
                    onChange={(v) => onChange((p) => ({ ...p, text: { ...p.text, color: v } }))}
                  />
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'export' && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold text-slate-100">{t.exportTab.title}</h3>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {(
                  [
                    ['both', t.exportTab.fmtBoth],
                    ['gif', t.exportTab.fmtGif],
                    ['mov', t.exportTab.fmtMov],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onChange((p) => ({ ...p, format: val }))}
                    className={`py-1.5 rounded-lg border font-medium transition-colors ${
                      config.format === val
                        ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {(
                  [
                    ['both', t.exportTab.bgBoth],
                    [false, t.exportTab.bgSolid],
                    [true, t.exportTab.bgTrans],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={String(val)}
                    type="button"
                    onClick={() => onChange((p) => ({ ...p, transparent: val }))}
                    className={`py-1.5 rounded-lg border font-medium transition-colors ${
                      config.transparent === val
                        ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">{t.exportTab.movCodec}</span>
                  <select
                    value={config.mov.codec}
                    onChange={(e) =>
                      onChange((p) => ({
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
                  <span className="text-slate-400">{t.exportTab.movAudio}</span>
                  <select
                    value={String(config.mov.audio)}
                    onChange={(e) => {
                      const v = e.target.value;
                      onChange((p) => ({
                        ...p,
                        mov: { ...p.mov, audio: v === 'solid' ? 'solid' : v === 'true' },
                      }));
                    }}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-slate-200"
                  >
                    <option value="solid">{t.exportTab.audioSolid}</option>
                    <option value="true">{t.exportTab.audioTrue}</option>
                    <option value="false">{t.exportTab.audioFalse}</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">{t.exportTab.gifLoop}</span>
                  <input
                    type="number"
                    min={0}
                    max={65535}
                    dir="ltr"
                    value={config.loop}
                    onChange={(e) => onChange((p) => ({ ...p, loop: Math.max(0, Number(e.target.value) || 0) }))}
                    className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-200"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">{t.exportTab.movRepeat}</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    dir="ltr"
                    value={config.mov.repeat}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        mov: { ...p.mov, repeat: Math.max(1, Math.min(50, Number(e.target.value) || 1)) },
                      }))
                    }
                    className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-200"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-400">{t.exportTab.outputPattern}</span>
                <input
                  type="text"
                  dir="ltr"
                  value={config.output.name}
                  onChange={(e) =>
                    onChange((p) => ({ ...p, output: { ...p.output, name: e.target.value } }))
                  }
                  className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-200"
                />
              </label>
            </div>

            <div className="border-t border-slate-800 pt-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">{t.exportTab.batchStyles}</span>
                <button
                  type="button"
                  onClick={() => onChange((p) => ({ ...p, styles: [...STYLES] }))}
                  className="text-sky-400 hover:text-sky-300"
                >
                  {t.exportTab.selectAllStyles}
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {STYLES.map((st) => {
                  const sel = config.styles.includes(st);
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => toggleMultiStyle(st)}
                      className={`px-2 py-1 rounded text-[11px] font-mono border ${
                        sel
                          ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                          : 'border-slate-800 bg-slate-900 text-slate-500'
                      }`}
                    >
                      {st}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-slate-800 pt-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">{t.exportTab.batchThemes}</span>
                <button
                  type="button"
                  onClick={() => onChange((p) => ({ ...p, themes: [p.theme] }))}
                  className="text-slate-400 hover:text-slate-200"
                >
                  {t.exportTab.onlyCurrentTheme}
                </button>
              </div>
              <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
                {allThemeNames.map((th) => {
                  const sel = config.themes.includes(th);
                  return (
                    <button
                      key={th}
                      type="button"
                      title={lang === 'fa' ? THEME_FA[th] || th : THEME_EN[th] || th}
                      onClick={() => toggleMultiTheme(th)}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                        sel
                          ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                          : 'border-slate-800 bg-slate-900 text-slate-500'
                      }`}
                    >
                      {th}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-slate-800 pt-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">{t.exportTab.cliTitle}</span>
                <button
                  type="button"
                  onClick={() => copyText(cliText, 'cli')}
                  className="flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300"
                >
                  {copiedCli ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedCli ? t.exportTab.copied : t.exportTab.copyCli}</span>
                </button>
              </div>
              <pre
                dir="ltr"
                className="rounded-lg border border-slate-800 bg-[#0b0e14] p-2.5 text-[11px] font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap break-all"
              >
                {cliText}
              </pre>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-semibold text-slate-200">{t.exportTab.jsonTitle}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(configJsonText, 'json')}
                    className="flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"
                  >
                    {copiedJson ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{t.exportTab.copy}</span>
                  </button>
                  <button
                    type="button"
                    onClick={downloadConfigJson}
                    className="flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300"
                  >
                    <Download className="h-3 w-3" />
                    <span>{t.exportTab.downloadJson}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-3 flex flex-col gap-2">
              {onOpenExport && (
                <button
                  type="button"
                  onClick={onOpenExport}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-sky-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{UI_TEXT[lang].nav.exportBtn}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onResetAll}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 py-2 text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.resetAll}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};

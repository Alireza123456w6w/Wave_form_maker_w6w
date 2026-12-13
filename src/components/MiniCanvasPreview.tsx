import React, { useEffect, useRef } from 'react';
import { StyleName, WaveformConfig, createDefaultConfig } from '../shared/waveformConfig.ts';
import { createRenderContext } from '../shared/waveformRenderer.ts';

interface MiniCanvasPreviewProps {
  samples: Int16Array;
  sampleRate: number;
  style: StyleName;
  theme: string;
  width?: number;
  height?: number;
  animate?: boolean;
  frameIndex?: number;
  className?: string;
}

export const MiniCanvasPreview: React.FC<MiniCanvasPreviewProps> = ({
  samples,
  sampleRate,
  style,
  theme,
  width = 360,
  height = 110,
  animate = false,
  frameIndex = 55,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !samples.length) return;

    const cfg: WaveformConfig = createDefaultConfig();
    cfg.style = style;
    cfg.styles = [style];
    cfg.theme = theme;
    cfg.themes = [theme];
    cfg.size = `${width}x${height}`;
    cfg.smooth = 1;
    cfg.fps = 24;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderCtx = createRenderContext(samples, sampleRate, style, cfg, theme, 'demo', false);
    const k0 = Math.min(frameIndex, renderCtx.nframes - 1);
    renderCtx.drawFrame(ctx, k0);

    if (!animate) return;

    let rafId = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - t0) / 1000;
      const k = Math.floor(elapsed * renderCtx.fps) % renderCtx.nframes;
      renderCtx.drawFrame(ctx, k);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [samples, sampleRate, style, theme, width, height, animate, frameIndex]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={`block w-full h-auto ${className}`}
    />
  );
};

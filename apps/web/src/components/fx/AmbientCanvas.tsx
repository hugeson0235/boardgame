import { useEffect, useRef, type RefObject } from 'react';
import type { BrassState } from '@boardgame/game-brass-birmingham';
import { boardMatrix, projectPoint, REDUCED_MOTION } from '../../lib/fxTypes';
import { useUiStore, type Theme } from '../../store/uiStore';
import { BOXES, type Box } from '../board/geometry';

export interface AmbientCanvasProps {
  mode: 'title' | 'board';
  theme: Theme;
  state?: BrassState;
  svgRef?: RefObject<SVGSVGElement | null>;
  enabled?: boolean;
  className?: string;
}

// Reuse a few soft-edged sprites instead of blurring or rebuilding gradients per city per frame.
function sprite(color: string, core: number) {
  const image = document.createElement('canvas');
  image.width = image.height = 128;
  const ctx = image.getContext('2d')!;
  const fill = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  fill.addColorStop(0, color);
  fill.addColorStop(core, color);
  fill.addColorStop(core + (1 - core) * 0.3, color + '45');
  fill.addColorStop(1, color + '00');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 128, 128);
  return image;
}

/** Smoke drifts slowly enough for a low rate. The title has nothing else moving, so it gets a little more. */
const FPS = { title: 24, board: 20 };
const pulse = (phase: number) => Math.sin(Math.PI * phase);

export function AmbientCanvas({ mode, theme, state, svgRef, enabled, className = '' }: AmbientCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cities = useRef<Box[]>([]);
  const preference = useUiStore((ui) => (ui as { ambientFxEnabled?: boolean }).ambientFxEnabled);
  const active = enabled ?? preference ?? true;

  useEffect(() => {
    const occupied = new Set(state?.boardTiles.map((tile) => tile.locationId));
    cities.current = Array.from(occupied, (location) => BOXES[location]);
  }, [state?.boardTiles]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx || !active) return;
    const reduced = window.matchMedia(REDUCED_MOTION);
    const night = theme === 'night';
    const title = mode === 'title';
    const mote = sprite(night ? '#ffce76' : '#ffe7a5', night ? 0.16 : 0.35);
    const smoke = sprite(title ? '#0e1119' : '#49505b', 0.04);
    const fire = sprite('#ff9d39', 0.02);
    const count = title ? (night ? 28 : 18) : 12;
    let width = 0;
    let height = 0;
    let left = 0;
    let top = 0;
    let frame = 0;
    let timer = 0;
    let matrix: DOMMatrix | null = null;
    let matrixKey = '';

    const paint = (image: HTMLCanvasElement, x: number, y: number, radius: number, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.drawImage(image, x - radius, y - radius, radius * 2, radius * 2);
    };

    /** Asking for the matrix makes the browser finish its layout, so ask only after the camera has moved. */
    function currentMatrix() {
      const svg = svgRef?.current;
      if (!svg) return null;
      const key = `${svg.getAttribute('viewBox')}|${svg.style.transform}|${width}x${height}`;
      if (key !== matrixKey || !matrix) matrix = boardMatrix(svg);
      matrixKey = key;
      return matrix;
    }

    function drawCities(time: number) {
      if (!cities.current.length) return;
      const matrix = currentMatrix();
      if (!matrix) return;
      const scale = Math.min(1.45, Math.max(0.55, Math.hypot(matrix.a, matrix.b)));
      for (const box of cities.current) {
        const center = projectPoint({ x: box.cx, y: box.cy }, matrix);
        const x = center.x - left;
        const y = center.y - top - box.height * matrix.d / 2;
        if (x < -60 || y < -30 || x > width + 60 || y > height + 150) continue;
        const phase = (box.cx * 0.07 + box.cy * 0.013) % 1;
        const age = (time / 8 + phase) % 1;
        const wind = 6 * Math.sin(time * 0.55 + phase * 9) + age * 22;
        paint(smoke, x + wind * scale, y - age * 85 * scale, (12 + age * 34) * scale, 0.13 * pulse(age));
        paint(fire, x, y, 25 * scale, 0.08 + 0.02 * Math.sin(time * 3 + phase * 7));
        const rise = (time / 3.8 + phase) % 1;
        paint(mote, x + Math.sin(10 * rise + phase) * 5, y - rise * 37 * scale, 4.2 * scale, pulse(rise) * 0.48);
      }
    }

    const draw = (timestamp: number) => {
      // Between frames the page is left alone instead of being woken at every refresh.
      timer = window.setTimeout(() => { frame = requestAnimationFrame(draw); }, 1000 / FPS[mode] - 8);
      const time = timestamp / 1000;
      ctx.clearRect(0, 0, width, height);
      if (night && title) {
        for (let i = 0; i < 6; i++) {
          const age = (time / (28 + i * 2) + i / 6) % 1;
          const margin = 0.055 + (i % 3) * 0.055;
          const x = width * (i % 2 ? margin : 1 - margin) + 45 * Math.sin(time * 0.11 + i);
          const radius = Math.min(width, height) * (0.18 + 0.22 * age);
          paint(smoke, x, height * (1.06 - 0.48 * age), radius, 0.29 * pulse(age));
        }
      } else if (night) {
        drawCities(time);
      }
      // Fixed phases keep the field continuous through moves, resizes and visibility changes.
      for (let i = 0; i < count; i++) {
        const age = (time / ((night ? 29 : 68) + (i % 7) * 4) + i * 0.382) % 1;
        const x = width * ((0.13 + i * 0.694) % 1) + (title ? 24 : 13) * Math.sin(time * 0.47 + i * 7);
        const alpha = night ? (title ? 0.76 : 0.42) : (title ? 0.29 : 0.16);
        const radius = (night ? 4.1 : 2.1) + (i % 3) * (title ? 1.2 : 0.45);
        paint(mote, x, height * (1 - age), radius, alpha * pulse(age) * (0.86 + 0.14 * Math.cos(time * 2 + i)));
      }
    };

    const stop = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      ctx.clearRect(0, 0, width, height);
    };
    const sync = () => {
      stop();
      if (document.hidden || reduced.matches) return;
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      left = rect.left;
      top = rect.top;
      matrixKey = '';
      if (!width || !height) return;
      // Everything drawn here is a blur, so dense screens gain nothing from more pixels.
      canvas.width = Math.round(width);
      canvas.height = Math.round(height);
      frame = requestAnimationFrame(draw);
    };
    const observer = new ResizeObserver(sync);
    observer.observe(canvas);
    window.addEventListener('resize', sync);
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      stop();
      observer.disconnect();
      window.removeEventListener('resize', sync);
      reduced.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [active, mode, theme, svgRef]);

  return (
    <canvas ref={canvasRef} aria-hidden="true" data-testid="ambient-canvas"
      className={`pointer-events-none absolute inset-0 size-full ${className}`} />
  );
}

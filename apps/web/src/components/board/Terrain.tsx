import { memo, useEffect } from 'react';
import type { LocationId } from '@boardgame/game-brass-birmingham';
import { bakePicture, loadImage, useBakedArt } from '../../lib/bakedArt';
import { useUiStore } from '../../store/uiStore';
import { BOXES, MAP_CENTER, MAP_EXTENT, MAP_HEIGHT, MAP_WIDTH, WORLD_PAD_X, WORLD_PAD_Y } from './geometry';

/*
 * The county under the routes: the painted map, graded for the hour, with cloud closing in around it.
 * Both are composed once on a canvas, so the live board only ever moves two pictures.
 */

type Theme = 'day' | 'night';
type Rgb = readonly [number, number, number];

/** The part of the painting inside its printed border, and where that lies on the board. */
const CROP = { x: 72, y: 72, width: 1456, height: 1056 };
const PAINTING = { x: MAP_CENTER.x - 1220, y: MAP_CENTER.y - 885, width: 2440, height: 1770 };
const PIXELS = 2048;

/* ---- Noise ---- */

const LATTICE = 256;
const seeded = (n: number) => {
  const x = Math.sin(n * 78.233 + 4.1) * 43758.5453;
  return x - Math.floor(x);
};
let lattice: Float32Array | undefined;
/** Smooth noise from 0 to 1, repeatable, so that the county looks the same on every visit. */
function noise(x: number, y: number) {
  const grid = (lattice ??= Float32Array.from({ length: LATTICE * LATTICE }, (_, i) => seeded(i)));
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const s = u * u * (3 - 2 * u);
  const t = v * v * (3 - 2 * v);
  const row = (j & 255) * LATTICE;
  const below = ((j + 1) & 255) * LATTICE;
  const left = i & 255;
  const right = (i + 1) & 255;
  return (grid[row + left]! * (1 - s) + grid[row + right]! * s) * (1 - t) + (grid[below + left]! * (1 - s) + grid[below + right]! * s) * t;
}
function layered(x: number, y: number, octaves: number) {
  let sum = 0;
  let weight = 0.5;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    sum += noise(x + o * 17.3, y + o * 31.7) * weight;
    total += weight;
    weight *= 0.5;
    x *= 2.03;
    y *= 2.03;
  }
  return sum / total;
}
const step = (from: number, to: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const pause = () => new Promise<void>((done) => { window.setTimeout(done); });
/** A small canvas filled pixel by pixel, a few milliseconds at a time. Drawn large and smoothed, it turns into washes and vapor. */
async function tint(width: number, height: number, color: (x: number, y: number) => readonly [number, number, number, number]) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(width, height);
  let since = performance.now();
  for (let y = 0, at = 0; y < height; y++) {
    if (performance.now() - since > 10) {
      await pause();
      since = performance.now();
    }
    for (let x = 0; x < width; x++, at += 4) {
      const [r, g, b, a] = color(x / width, y / height);
      image.data[at] = r;
      image.data[at + 1] = g;
      image.data[at + 2] = b;
      image.data[at + 3] = a * 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

/* ---- The painted map, graded ---- */

interface Grade {
  /** Moss, heath and bare slate, laid over the painting like thin glazes. */
  glazes: readonly { color: Rgb; from: number; size: number; seed: number; opacity: number }[];
  lift: { color: string; mode: GlobalCompositeOperation };
  punch: number;
  relief: number;
  dusk: string;
}
const GRADES: Record<Theme, Grade> = {
  night: {
    lift: { color: '#8a8880', mode: 'color-dodge' },
    punch: 0.55,
    glazes: [
      { color: [62, 92, 46], from: 0.4, size: 5.2, seed: 11, opacity: 0.42 },
      { color: [104, 84, 52], from: 0.5, size: 4.1, seed: 47, opacity: 0.32 },
      { color: [24, 46, 50], from: 0.52, size: 3.3, seed: 83, opacity: 0.4 },
    ],
    relief: 0.8,
    dusk: 'rgb(6 10 14 / 0.62)',
  },
  day: {
    lift: { color: '#c3bc96', mode: 'multiply' },
    punch: 0.4,
    glazes: [
      { color: [116, 128, 76], from: 0.4, size: 5.2, seed: 11, opacity: 0.55 },
      { color: [158, 132, 84], from: 0.5, size: 4.1, seed: 47, opacity: 0.42 },
      { color: [84, 104, 78], from: 0.54, size: 3.3, seed: 83, opacity: 0.42 },
    ],
    relief: 0.5,
    dusk: 'rgb(70 62 40 / 0.4)',
  },
};
/** Furnace towns that warm the ground around them by night. */
const HUBS: [LocationId, number][] = [['birmingham', 1], ['wolverhampton', 0.8], ['coalbrookdale', 0.7], ['stoke-on-trent', 0.7], ['derby', 0.6], ['dudley', 0.6]];

async function paintCounty(context: CanvasRenderingContext2D, theme: Theme) {
  const { width, height } = context.canvas;
  const { lift, punch, glazes, relief, dusk } = GRADES[theme];
  const lay = (mode: GlobalCompositeOperation, opacity: number, draw: () => void) => {
    context.globalCompositeOperation = mode;
    context.globalAlpha = opacity;
    draw();
  };
  const cover = (style: string | CanvasGradient) => () => {
    context.fillStyle = style;
    context.fillRect(0, 0, width, height);
  };
  context.imageSmoothingQuality = 'high';
  const image = await loadImage(COUNTY[theme]);
  const painting = () => context.drawImage(image, CROP.x, CROP.y, CROP.width, CROP.height, 0, 0, width, height);
  painting();
  lay(lift.mode, 1, cover(lift.color));
  // Laid over itself, the painting gets back the contrast that the lift took from it.
  lay('overlay', punch, painting);
  const ratio = height / width;
  for (const { color, from, size, seed, opacity } of glazes) {
    const wash = await tint(256, 186, (x, y) => [...color, step(from, from + 0.24, layered(x * size + seed, y * size * ratio + seed, 4)) * opacity]);
    lay('source-over', 1, () => context.drawImage(wash, 0, 0, width, height));
  }
  // Low light from the upper left, over hills too broad to be drawn.
  const hill = (x: number, y: number) => layered(x * 9 + 5, y * 9 * ratio + 5, 5);
  const shade = await tint(512, 372, (x, y) => {
    const slope = (hill(x, y) - hill(x + 0.006, y + 0.008)) * 7;
    const tone = 128 + Math.max(-1, Math.min(1, slope)) * 120;
    return [tone, tone, tone, 1];
  });
  lay('soft-light', relief, () => context.drawImage(shade, 0, 0, width, height));
  const unit = width / PAINTING.width;
  const place = (x: number, y: number) => [(x - PAINTING.x) * unit, (y - PAINTING.y) * unit] as const;
  if (theme === 'night') {
    for (const [id, heat] of HUBS) {
      const [x, y] = place(BOXES[id].cx, BOXES[id].cy);
      const glow = context.createRadialGradient(x, y, 0, x, y, 210 * unit);
      glow.addColorStop(0, `rgb(214 134 58 / ${0.3 * heat})`);
      glow.addColorStop(0.45, `rgb(176 98 40 / ${0.12 * heat})`);
      glow.addColorStop(1, 'rgb(160 84 32 / 0)');
      lay('screen', 1, cover(glow));
    }
  }
  const [cx, cy] = place(MAP_CENTER.x, MAP_CENTER.y);
  context.setTransform(1, 0, 0, 0.86, 0, cy * 0.14);
  const edge = context.createRadialGradient(cx, cy, 480 * unit, cx, cy, 1240 * unit);
  edge.addColorStop(0, 'rgb(0 0 0 / 0)');
  edge.addColorStop(1, dusk);
  lay('source-over', 1, () => {
    context.fillStyle = edge;
    context.fillRect(-width, -height, width * 3, height * 3);
  });
  context.setTransform(1, 0, 0, 1, 0, 0);
}

const COUNTY: Record<Theme, string> = { night: '/assets/board-night.webp', day: '/assets/board-day.webp' };
const graded = new Set<Theme>();
/** Grades the painting of one theme, once. The other waits until somebody asks for it. */
function grade(theme: Theme) {
  if (graded.has(theme)) return;
  graded.add(theme);
  bakePicture({
    shown: COUNTY[theme], width: PIXELS, height: Math.round((PIXELS * PAINTING.height) / PAINTING.width), type: 'image/webp',
    paint: (context) => paintCounty(context, theme),
  });
}

/* ---- Cloud ---- */

/** Far wider than the world, so that no screen shape shows where the cloud ends. */
const SKY = { x: MAP_CENTER.x - 2680, y: MAP_CENTER.y - 2385, width: 5360, height: 4770 };
const VAPOR = { width: 512, height: 456 };
/** Banks of cloud that swirl in from every side and leave the towns in the clear. */
async function paintMist(context: CanvasRenderingContext2D) {
  const half = { x: MAP_EXTENT.width / 2, y: MAP_EXTENT.height / 2 };
  const vapor = await tint(VAPOR.width, VAPOR.height, (u, v) => {
    const x = SKY.x + u * SKY.width;
    const y = SKY.y + v * SKY.height;
    // How far outside the rounded frame of the towns this lies, in map units.
    const dx = Math.max(0, Math.abs(x - MAP_CENTER.x) - half.x + 190);
    const dy = Math.max(0, Math.abs(y - MAP_CENTER.y) - half.y + 170);
    const outside = Math.hypot(dx, dy) - 150;
    const [p, q] = [x / 430, y / 340];
    const [wx, wy] = [layered(p * 0.7 + 3, q * 0.7 + 9, 3) - 0.5, layered(p * 0.7 + 21, q * 0.7 + 2, 3) - 0.5];
    const body = layered(p + wx * 1.9, q + wy * 1.9, 5);
    const wisp = layered(p * 1.9 + wy * 2.4 + 40, q * 2.2 + wx * 2.4 + 13, 5);
    const near = step(-60, 430, outside + (body - 0.5) * 620);
    const far = step(200, 900, outside);
    const light = step(0.3, 0.72, body * 0.62 + wisp * 0.38);
    const tone = 58 + light * 142;
    return [tone * 0.965, tone, tone * 1.035, near * Math.min(1, 0.3 + light * 0.62 + far * 0.3)];
  });
  context.imageSmoothingQuality = 'high';
  context.drawImage(vapor, 0, 0, context.canvas.width, context.canvas.height);
}
const CLEAR_SKY = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%221%22 height=%221%22/%3E';
const MIST = bakePicture({ shown: CLEAR_SKY, width: 1280, height: 1140, type: 'image/webp', paint: paintMist });
// Started from the title screen, so that both are ready by the time a table opens.
grade(useUiStore.getState().theme);

export const Terrain = memo(function Terrain() {
  const theme = useUiStore((s) => s.theme);
  const source = COUNTY[theme];
  useEffect(() => grade(theme), [theme]);
  const art = useBakedArt(source);
  const mist = useBakedArt(MIST);
  return (
    <g aria-hidden>
      <defs>
        <linearGradient id="mist-x">
          <stop offset="0" stopColor="var(--world)" /><stop offset="0.16" stopColor="var(--world)" stopOpacity="0" />
          <stop offset="0.84" stopColor="var(--world)" stopOpacity="0" /><stop offset="1" stopColor="var(--world)" />
        </linearGradient>
        <linearGradient id="mist-y" x2="0" y2="1">
          <stop offset="0" stopColor="var(--world)" /><stop offset="0.12" stopColor="var(--world)" stopOpacity="0" />
          <stop offset="0.88" stopColor="var(--world)" stopOpacity="0" /><stop offset="1" stopColor="var(--world)" />
        </linearGradient>
      </defs>
      <rect x={-WORLD_PAD_X} y={-WORLD_PAD_Y} width={MAP_WIDTH + WORLD_PAD_X * 2}
        height={MAP_HEIGHT + WORLD_PAD_Y * 2} fill="var(--world)" />
      {art === source ? (
        // The painting as it is, trimmed of its printed border, until the graded one is ready.
        <svg {...PAINTING} viewBox={`${CROP.x} ${CROP.y} ${CROP.width} ${CROP.height}`} preserveAspectRatio="none">
          <image href={art} width="1600" height="1200" />
        </svg>
      ) : <image {...PAINTING} href={art} preserveAspectRatio="none" />}
      <rect {...PAINTING} fill="url(#mist-x)" />
      <rect {...PAINTING} fill="url(#mist-y)" />
      <image {...SKY} href={mist} preserveAspectRatio="none" opacity={theme === 'day' ? 0.94 : 0.8} />
    </g>
  );
});

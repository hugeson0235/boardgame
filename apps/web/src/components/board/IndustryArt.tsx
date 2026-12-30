import type { Industry } from '@boardgame/game-brass-birmingham';
import { bakeArt, useBakedArt } from '../../lib/bakedArt';

/*
 * The painted miniatures are WebP files. The brewery is modelled here in the same isometric view and
 * lit from the same side, then turned into a bitmap once at load, so that it costs one texture as well.
 */

type Vec = readonly [number, number, number];
type Rgb = readonly [number, number, number];

const seeded = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
const project = ([x, y, z]: Vec) => `${(128 + (x - y) * 0.866).toFixed(1)} ${(158 + (x + y) * 0.5 - z).toFixed(1)}`;
const outline = (points: Vec[]) => `M${points.map(project).join('L')}z`;
const face = (points: Vec[], fill: string, extra = '') => `<path d="${outline(points)}" fill="${fill}" ${extra}/>`;
const stroke = (points: Vec[], color: string, width: number, extra = '') =>
  `<path d="M${points.map(project).join('L')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;

/** Runs a surface from its shadow color through its own color to its highlight. */
function shade([dark, base, light]: readonly [Rgb, Rgb, Rgb], amount: number) {
  const k = Math.max(0, Math.min(1, amount)) * 2;
  const [from, to, t] = k < 1 ? [dark, base, k] : [base, light, k - 1];
  return `rgb(${from.map((c, i) => Math.round(c + (to[i]! - c) * t)).join(' ')})`;
}
const OAK = [[38, 17, 8], [139, 79, 34], [232, 170, 94]] as const;
const HOOP = [[12, 13, 15], [58, 61, 66], [186, 184, 176]] as const;
const LIGHT: Vec = [0.02, 0.56, 0.83];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function svgUrl(body: string, defs = '') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><defs>
<radialGradient id="ground" cx=".5" cy=".5" r=".72"><stop offset="0" stop-color="#3a444c"/><stop offset=".6" stop-color="#2c3339"/><stop offset="1" stop-color="#21272c"/></radialGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ffb84d" stop-opacity=".85"/><stop offset=".4" stop-color="#f08a24" stop-opacity=".34"/><stop offset="1" stop-color="#e06a10" stop-opacity="0"/></radialGradient>
<radialGradient id="shadow"><stop offset=".5" stop-color="#07090b"/><stop offset=".68" stop-color="#07090b" stop-opacity=".84"/><stop offset=".84" stop-color="#07090b" stop-opacity=".34"/><stop offset="1" stop-color="#07090b" stop-opacity="0"/></radialGradient>
<radialGradient id="steam"><stop offset=".2" stop-color="#a9b1b6"/><stop offset=".7" stop-color="#a9b1b6" stop-opacity=".55"/><stop offset="1" stop-color="#a9b1b6" stop-opacity="0"/></radialGradient>${defs}</defs>${body}</svg>`;
  // Twice the drawn size: the closest zoom on a dense screen shows a tile about this large.
  return bakeArt(`data:image/svg+xml,${encodeURIComponent(svg)}`, 512);
}

/** A diamond of worn flagstones. */
function flagstones(reach: number, cells: number) {
  const step = (reach * 2) / cells;
  let out = '';
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      const n = i * cells + j;
      if ((i === 0 || i === cells - 1) && (j === 0 || j === cells - 1) && seeded(n) < 0.75) continue;
      const tone = 50 + Math.round(seeded(n + 40) * 17);
      const x = -reach + i * step + 0.8;
      const y = -reach + j * step + 0.8;
      const s = step - 1.6;
      out += face([[x, y, 0], [x + s, y, 0], [x + s, y + s, 0], [x, y + s, 0]], `rgb(${tone} ${tone + 7} ${tone + 12})`, 'stroke="#191e22" stroke-width="1.3"');
      out += stroke([[x + 1, y + s - 1, 0], [x + 1, y + 1, 0], [x + s - 1, y + 1, 0]], '#75818a', 0.7, 'opacity=".5"');
    }
  }
  return out;
}

/** A coopered barrel on its side: every stave is lit by the direction it faces. */
function barrel(center: Vec, angle: number, half: number, end: number, middle: number, seed: number) {
  const axis: Vec = [Math.cos(angle), Math.sin(angle), 0];
  const across: Vec = [-Math.sin(angle), Math.cos(angle), 0];
  const radius = (t: number) => middle - (middle - end) * t * t;
  const at = (t: number, phi: number, r = radius(t)): Vec => [
    center[0] + axis[0] * half * t + across[0] * r * Math.cos(phi),
    center[1] + axis[1] * half * t + across[1] * r * Math.cos(phi),
    center[2] + r * Math.sin(phi),
  ];
  const STAVES = 24;
  const angleOf = (i: number) => (i / STAVES) * Math.PI * 2;
  const run = (from: number, to: number, count = 8) => Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
  const visible: { a: number; b: number; lit: number; n: number }[] = [];
  for (let i = 0; i < STAVES; i++) {
    const a = angleOf(i);
    const b = angleOf(i + 1);
    const mid = (a + b) / 2;
    const normal: Vec = [across[0] * Math.cos(mid), across[1] * Math.cos(mid), Math.sin(mid)];
    if (normal[0] + normal[1] + normal[2] < -0.22) continue;
    visible.push({ a, b, n: i, lit: 0.13 + Math.max(0, dot(normal, LIGHT)) * 0.82 });
  }
  let out = '';
  for (const { a, b, lit, n } of visible) {
    const color = shade(OAK, lit + (seeded(seed + n) - 0.5) * 0.14);
    out += face([...run(-1, 1).map((t) => at(t, a)), ...run(1, -1).map((t) => at(t, b))], color, 'stroke="#2a1206" stroke-width=".9"');
    // Grain runs the length of the stave.
    for (const part of [0.32, 0.66]) {
      const phi = a + (b - a) * part;
      const start = -0.95 + seeded(seed + n * 3 + part) * 0.7;
      out += stroke(run(start, start + 0.9, 4).map((t) => at(Math.min(t, 0.97), phi)), part < 0.5 ? '#3b1a08' : '#f3c27e', 0.6, 'opacity=".38"');
    }
  }
  for (const [from, to] of [[-0.98, -0.8], [-0.5, -0.34], [0.34, 0.5], [0.8, 0.98]] as const) {
    for (const { a, b, lit } of visible) {
      out += face([at(from, a, radius(from) + 1.3), at(to, a, radius(to) + 1.3), at(to, b, radius(to) + 1.3), at(from, b, radius(from) + 1.3)], shade(HOOP, lit * 0.86), 'stroke="#0d0e10" stroke-width=".35"');
    }
    out += stroke(visible.map(({ a }) => at(to, a, radius(to) + 1.3)), '#e4c48c', 0.6, 'opacity=".55"');
    const rivet = visible[Math.floor(visible.length * 0.55)];
    if (rivet) out += `<circle cx="${project(at((from + to) / 2, rivet.a, radius(from) + 2)).split(' ').join('" cy="')}" r="1.5" fill="#cfc6b2" stroke="#101113" stroke-width=".6"/>`;
  }
  // The head: chime, recess and boards.
  const ring = (r: number, t = 1) => Array.from({ length: 36 }, (_, i) => at(t, (i / 36) * Math.PI * 2, r));
  out += face(ring(end), '#a9672f', 'stroke="#241006" stroke-width="1.4"');
  out += face(ring(end * 0.86), '#3a1b0b');
  out += face(ring(end * 0.82, 0.96), '#b4733a');
  for (let i = -3; i <= 3; i++) {
    const x = (i / 4) * end * 0.82;
    const h = Math.sqrt(Math.max(0, (end * 0.8) ** 2 - x * x));
    const p = (v: number): Vec => [center[0] + axis[0] * half * 0.96 + across[0] * x, center[1] + axis[1] * half * 0.96 + across[1] * x, center[2] + v];
    out += stroke([p(-h), p(h)], '#4a2410', 1.1, 'opacity=".85"');
    out += stroke([p(-h * 0.8), p(h * 0.8)], '#eab878', 0.5, 'opacity=".5" transform="translate(1.6 .6)"');
  }
  out += face(ring(end * 0.17, 0.97), '#25282c', 'stroke="#c79a55" stroke-width="1"');
  return out;
}

function brewery() {
  const quarter = Math.PI / 2;
  return svgUrl(`<rect width="256" height="256" fill="url(#ground)"/>
<g transform="translate(20 34) scale(.86)"><ellipse cx="176" cy="196" rx="92" ry="44" fill="url(#glow)" opacity=".5"/>
${flagstones(84, 5)}
<ellipse cx="136" cy="190" rx="105" ry="43" fill="url(#shadow)" opacity=".62"/>
${barrel([-37, -4, 36], quarter, 50, 29, 37, 3)}
${barrel([37, -4, 36], quarter, 50, 29, 37, 50)}
${barrel([-2, -2, 99], quarter - 0.3, 48, 27, 35, 90)}</g>`);
}

const ART: Record<Industry, string> = {
  cotton: '/assets/industries/cotton.webp',
  manufacturer: '/assets/industries/manufacturer.webp',
  pottery: '/assets/industries/pottery.webp',
  coal: '/assets/industries/coal.webp',
  iron: '/assets/industries/iron.webp',
  brewery: brewery(),
};
const HANDSHAKE = '/assets/industries/handshake.webp';

interface ArtProps {
  x?: number;
  y?: number;
  size?: number;
  /** Defaults to `size`. A shorter picture keeps its full width and loses its top and bottom. */
  height?: number;
  opacity?: number;
}

/** A full-color miniature inside an SVG. */
export function IndustryArt({ industry, x = 0, y = 0, size = 48, height = size, opacity }: ArtProps & { industry: Industry }) {
  return <image href={useBakedArt(ART[industry])} x={x} y={y} width={size} height={height} opacity={opacity} preserveAspectRatio="xMidYMid slice" />;
}

/** The same miniature for HTML, for example on cards and player mats. */
export function IndustryThumb({ industry, size, className = '' }: { industry: Industry; size?: number; className?: string }) {
  return <img src={useBakedArt(ART[industry])} alt="" aria-hidden draggable={false} width={size} height={size} className={`object-cover ${className}`} />;
}

export function MerchantHandshakeArt({ x = 0, y = 0, size = 48, height = size, opacity }: ArtProps) {
  return <image href={HANDSHAKE} x={x} y={y} width={size} height={height} opacity={opacity} preserveAspectRatio="xMidYMid slice" />;
}

import type { Industry } from '@boardgame/game-brass-birmingham';
import { bakeArt, useBakedArt } from '../../lib/bakedArt';

/*
 * The four painted miniatures are WebP files. The iron works, the brewery and the merchants'
 * handshake are modelled here in the same isometric view and lit from the same side, then turned
 * into bitmaps once at load. A board full of them therefore costs the browser one texture each.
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

/** Courses of brick or dressed stone on an upright face running from `a` to `b`. */
function masonry(a: Vec, b: Vec, height: number, rows: number, columns: number, tone: Rgb, light: number, seed: number) {
  const on = (u: number, v: number): Vec => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + height * v];
  let out = face([on(0, 0), on(1, 0), on(1, 1), on(0, 1)], '#1d120d');
  for (let r = 0; r < rows; r++) {
    for (let c = -1; c < columns; c++) {
      const from = Math.max(0, (c + (r % 2 ? 0.5 : 0) + 0.05) / columns);
      const to = Math.min(1, (c + (r % 2 ? 0.5 : 0) + 0.95) / columns);
      if (to <= from) continue;
      const k = light * (0.8 + seeded(seed + r * 31 + c) * 0.42);
      out += face([on(from, (r + 0.08) / rows), on(to, (r + 0.08) / rows), on(to, (r + 0.92) / rows), on(from, (r + 0.92) / rows)], `rgb(${tone.map((x) => Math.min(255, Math.round(x * k))).join(' ')})`);
    }
  }
  return out;
}

function iron() {
  const brick: Rgb = [150, 84, 56];
  const stone: Rgb = [120, 116, 108];
  /** A box seen from its lit left face, darker right face and top. */
  const box = (x0: number, x1: number, y0: number, y1: number, z: number, h: number, rows: number, tone: Rgb, seed: number) =>
    masonry([x0, y1, z], [x1, y1, z], h, rows, Math.max(3, Math.round((x1 - x0) / 13)), tone, 1, seed)
    + masonry([x1, y1, z], [x1, y0, z], h, rows, Math.max(3, Math.round((y1 - y0) / 13)), tone, 0.52, seed + 500)
    + face([[x0, y0, z + h], [x1, y0, z + h], [x1, y1, z + h], [x0, y1, z + h]], '#6f6a63', 'stroke="#1b1512" stroke-width="1"');
  const wall = 30;
  const arch = (half: number, height: number, y: number): Vec[] => [
    [-26 - half, y, 6], ...Array.from({ length: 11 }, (_, i): Vec => {
      const phi = Math.PI - (i / 10) * Math.PI;
      return [-26 + Math.cos(phi) * half, y, 6 + height - half + Math.sin(phi) * half];
    }), [-26 + half, y, 6],
  ];
  /** A riveted girder: dark body, lit upper edge. */
  const girder = (a: Vec, b: Vec, width: number) => {
    const rivets = Array.from({ length: 7 }, (_, i) => {
      const u = (i + 0.5) / 7;
      return `<circle cx="${project([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]).split(' ').join('" cy="')}" r="1.1" fill="#b9b4a8"/>`;
    }).join('');
    return stroke([a, b], '#0a0c0e', width + 2.4) + stroke([a, b], '#474d54', width)
      + stroke([a, b], '#98a0a5', 1.1, `transform="translate(${-width * 0.32} ${-width * 0.32})" opacity=".8"`) + rivets;
  };
  const foot: Vec = [80, 26, 0];
  const head: Vec = [80, 26, 142];
  const tip: Vec = [18, 62, 132];
  const [hookX, hookY] = project([24, 58.5, 0]).split(' ').map(Number) as [number, number];
  return svgUrl(`<rect width="256" height="256" fill="url(#ground)"/>
<g transform="translate(20 42) scale(.84)">${flagstones(88, 6)}
<ellipse cx="150" cy="176" rx="97" ry="45" fill="url(#shadow)" opacity=".6"/>
${box(-70, 22, -56, wall, 0, 13, 2, stone, 9)}
${box(-66, 18, -52, wall, 13, 62, 9, brick, 20)}
${box(-70, 22, -56, wall + 2, 75, 9, 1, stone, 70)}
${box(-56, -18, -46, -10, 84, 64, 9, brick, 110)}
${box(-59, -15, -49, -7, 146, 8, 1, stone, 180)}
<path d="M88 14q-10-10 4-18 24-12 48 2-22-2-30 6 14 2 10 12z" fill="url(#steam)" opacity=".38"/>
${stroke([[-66, wall, 58], [18, wall, 58], [18, -52, 58]], '#0c0e10', 6)}${stroke([[-66, wall, 58], [18, wall, 58], [18, -52, 58]], '#59606a', 3.4)}
<ellipse cx="80" cy="164" rx="70" ry="52" fill="url(#glow)"/>
${face(arch(25, 46, wall), '#8d877c', 'stroke="#17120f" stroke-width="1.6"')}
${face(arch(19, 39, wall), '#5a1605')}
${face(arch(17, 36, wall), 'url(#melt)')}
${stroke(arch(18.5, 38, wall), '#ffd98a', 1.4, 'opacity=".9"')}
${face([[-36, wall, 1], [-16, wall, 1], [-13, 82, 1], [-39, 82, 1]], '#1a100b', 'stroke="#0d0907" stroke-width="2"')}
${face([[-32, wall, 2], [-20, wall, 2], [-18, 79, 2], [-34, 79, 2]], 'url(#stream)')}
${stroke([[-26, wall + 2, 3], [-26, 76, 3]], '#fff6cf', 2.4, 'opacity=".85"')}
<ellipse cx="62" cy="180" rx="52" ry="24" fill="url(#glow)" opacity=".8"/>
${girder([80, 26, 74], [40, 49, 134], 4.5)}
${girder(head, tip, 7)}
${girder(foot, head, 9)}
${face([[68, 14, 0], [92, 14, 0], [92, 38, 0], [68, 38, 0]], '#15181b', 'transform="translate(0 2)"')}
${face([[69, 15, 6], [91, 15, 6], [91, 37, 6], [69, 37, 6]], '#5b636b', 'stroke="#0b0d0f" stroke-width="1.4"')}
${girder([80, 26, 6], [80, 26, 40], 9)}
<path d="M${hookX} ${hookY - 130}V${hookY - 76}" stroke="#0a0c0e" stroke-width="4"/><path d="M${hookX} ${hookY - 130}V${hookY - 76}" stroke="#aeb3b3" stroke-width="2" stroke-dasharray="4 2.4"/>
<g transform="translate(${hookX} ${hookY - 58})"><ellipse cy="-6" rx="30" ry="24" fill="url(#glow)" opacity=".75"/>
<path d="M-17-10Q0-34 17-10" fill="none" stroke="#0b0d0f" stroke-width="4.6"/><path d="M-17-10Q0-34 17-10" fill="none" stroke="#7c858c" stroke-width="2.2"/>
<path d="M-19-10h38l-5 27q-14 7-28 0z" fill="url(#ladle)" stroke="#0a0b0c" stroke-width="1.6"/><path d="M-18-3q18 7 36 0" fill="none" stroke="#8b939a" stroke-width="1.6" opacity=".7"/>
<ellipse cy="-10" rx="19" ry="6.6" fill="#22262a" stroke="#0a0b0c" stroke-width="1.4"/><ellipse cy="-9.6" rx="15.5" ry="4.6" fill="#ff9a2a"/><ellipse cx="-3" cy="-10" rx="9" ry="2.6" fill="#fff0b0"/></g></g>`,
  `<radialGradient id="melt" cx=".5" cy=".85" r=".8"><stop offset="0" stop-color="#fffbe0"/><stop offset=".35" stop-color="#ffd35c"/><stop offset=".7" stop-color="#f7821b"/><stop offset="1" stop-color="#a52f08"/></radialGradient>
<linearGradient id="stream" x1="1" x2="0" y2="1"><stop offset="0" stop-color="#fff0a8"/><stop offset=".5" stop-color="#ffae35"/><stop offset="1" stop-color="#e2560f"/></linearGradient>
<linearGradient id="ladle"><stop offset="0" stop-color="#8a5a34"/><stop offset=".3" stop-color="#4d545b"/><stop offset="1" stop-color="#171a1d"/></linearGradient>`);
}

/** Two merchants closing a deal by lamplight. */
function handshake() {
  const finger = (d: string, width: number) =>
    `<path d="${d}" stroke="#3a1a0c" stroke-width="${width + 3}"/><path d="${d}" stroke="url(#skin)" stroke-width="${width}"/><path d="${d}" stroke="#ffe2b8" stroke-width="${width * 0.24}" opacity=".5" transform="translate(-1 ${-width * 0.27})"/>`;
  return svgUrl(`<rect width="256" height="256" fill="url(#room)"/>
<ellipse cx="128" cy="92" rx="122" ry="96" fill="url(#glow)" opacity=".62"/>
<path d="M0 66 34 48l46 58-20 80L0 214z" fill="url(#navy)" stroke="#070a0e" stroke-width="2"/>
<path d="M256 60 218 46l-44 58 22 82 60 24z" fill="url(#brown)" stroke="#0c0704" stroke-width="2"/>
<path d="M8 84 58 118M0 122l54 22M4 168l48-4" stroke="#8fa3b8" stroke-width="1.6" opacity=".22"/><path d="M250 80l-50 36M256 120l-54 24M252 168l-46-4" stroke="#e8b987" stroke-width="1.6" opacity=".22"/>
<path d="M54 82 80 96q8 38-10 84l-24 4q22-50 8-102z" fill="#f3ead6" stroke="#4a3b28" stroke-width="2"/><path d="M200 80l-25 15q-9 40 9 84l24 6q-20-50-8-105z" fill="#e6d8bd" stroke="#4a3b28" stroke-width="2"/>
<circle cx="66" cy="158" r="5" fill="#e6b955" stroke="#5e4012" stroke-width="1.6"/><circle cx="191" cy="158" r="5" fill="#e6b955" stroke="#5e4012" stroke-width="1.6"/>
<path d="M181 98q-32-12-62 4l-28 24 10 46q36 18 66 4l16-8q8-36-2-70z" fill="url(#far)" stroke="#3a1a0c" stroke-width="3"/>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">${finger('M100 172q4 14 18 12', 13)}${finger('M116 178q5 13 18 9', 13)}${finger('M132 179q6 11 17 6', 12)}</g>
<path d="M76 98q22-10 48-4 14 5 20 22l4 34q-14 24-44 26l-32-4q12-38 4-74z" fill="url(#skin)" stroke="#3a1a0c" stroke-width="3"/>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">${finger('M132 160q18 12 34 9', 14)}${finger('M136 146q20 11 38 9', 15.5)}${finger('M136 130q22 9 41 8', 16)}${finger('M130 114q24 7 43 7', 16)}${finger('M96 104q22-22 52-14', 17)}</g>
<path d="M140 87q8-2 11 3" fill="none" stroke="#ffeccb" stroke-width="3" stroke-linecap="round" opacity=".8"/>
<path d="M90 118q10 20 4 44M108 116q8 18 5 40" fill="none" stroke="#8a4a22" stroke-width="2" opacity=".4"/>
<rect width="256" height="256" fill="url(#dusk)"/>`,
  `<radialGradient id="room" cy=".4" r=".75"><stop offset="0" stop-color="#6a4a26"/><stop offset=".55" stop-color="#2e2620"/><stop offset="1" stop-color="#15171a"/></radialGradient>
<linearGradient id="navy" x2="1" y2=".4"><stop offset="0" stop-color="#121a26"/><stop offset="1" stop-color="#3d5068"/></linearGradient>
<linearGradient id="brown" x1="1" x2="0" y2=".4"><stop offset="0" stop-color="#20120a"/><stop offset="1" stop-color="#71492a"/></linearGradient>
<linearGradient id="skin" gradientUnits="userSpaceOnUse" x1="110" y1="80" x2="140" y2="186"><stop offset="0" stop-color="#fbd3a4"/><stop offset=".5" stop-color="#dd9c66"/><stop offset="1" stop-color="#9a5630"/></linearGradient>
<linearGradient id="far" x2="0" y2="1"><stop offset="0" stop-color="#e0a26c"/><stop offset="1" stop-color="#8a4b27"/></linearGradient>
<radialGradient id="dusk" cy=".42" r=".72"><stop offset=".55" stop-opacity="0"/><stop offset="1" stop-opacity=".62"/></radialGradient>`);
}

const ART: Record<Industry, string> = {
  cotton: '/assets/industries/cotton.webp',
  manufacturer: '/assets/industries/manufacturer.webp',
  pottery: '/assets/industries/pottery.webp',
  coal: '/assets/industries/coal.webp',
  iron: iron(),
  brewery: brewery(),
};
const HANDSHAKE = handshake();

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
  return <image href={useBakedArt(HANDSHAKE)} x={x} y={y} width={size} height={height} opacity={opacity} preserveAspectRatio="xMidYMid slice" />;
}

import type { Industry } from '@boardgame/game-brass-birmingham';
import { assetUrl } from '../../lib/assets';
import { bakeArt, useBakedArt } from '../../lib/bakedArt';

/*
 * The painted miniatures are WebP files. The brewery and the link tokens are modelled here, lit from
 * the same side, then turned into bitmaps once at load, so that each costs one texture as well.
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
const OAK = [[34, 15, 7], [136, 74, 31], [234, 170, 92]] as const;
const HOOP = [[9, 10, 12], [50, 53, 58], [178, 178, 172]] as const;
const STONE = [[24, 29, 33], [66, 73, 79], [128, 136, 140]] as const;
const LIGHT: Vec = [0.02, 0.56, 0.83];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const INK = '#100b08';

function svgUrl(body: string, defs = '') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><defs>
<radialGradient id="ground" cx=".5" cy=".5" r=".72"><stop offset="0" stop-color="#343c43"/><stop offset=".55" stop-color="#2d343a"/><stop offset="1" stop-color="#262c32"/></radialGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ffb84d" stop-opacity=".85"/><stop offset=".4" stop-color="#f08a24" stop-opacity=".34"/><stop offset="1" stop-color="#e06a10" stop-opacity="0"/></radialGradient>
<radialGradient id="shadow"><stop offset=".5" stop-color="#07090b"/><stop offset=".68" stop-color="#07090b" stop-opacity=".84"/><stop offset=".84" stop-color="#07090b" stop-opacity=".34"/><stop offset="1" stop-color="#07090b" stop-opacity="0"/></radialGradient>
<radialGradient id="steam"><stop offset=".2" stop-color="#a9b1b6"/><stop offset=".7" stop-color="#a9b1b6" stop-opacity=".55"/><stop offset="1" stop-color="#a9b1b6" stop-opacity="0"/></radialGradient>${defs}</defs>${body}</svg>`;
  // Twice the drawn size: the closest zoom on a dense screen shows a tile about this large.
  return bakeArt(`data:image/svg+xml,${encodeURIComponent(svg)}`, 512);
}

/** A diamond of worn cobbles: every one is chamfered toward the light, and the front edges show their thickness. */
function cobbles(reach: number, cells: number, thickness: number) {
  const step = (reach * 2) / cells;
  let out = face([[-reach, -reach, -1], [reach, -reach, -1], [reach, reach, -1], [-reach, reach, -1]], '#171b1f', 'stroke="#0b0d0f" stroke-width="3" stroke-linejoin="round"');
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      const n = i * cells + j;
      const tone = 0.3 + seeded(n + 40) * 0.26;
      const x = -reach + i * step + 0.7;
      const y = -reach + j * step + 0.7;
      const s = step - 1.4;
      const c = 1.9;
      const z = seeded(n + 90) * 1.2;
      out += face([[x, y, 0], [x + s, y, 0], [x + s, y + s, 0], [x, y + s, 0]], shade(STONE, tone * 0.5), `stroke="#0f1316" stroke-width="1"`);
      out += face([[x, y + s, 0], [x + s, y + s, 0], [x + s - c, y + s - c, z + 1], [x + c, y + s - c, z + 1]], shade(STONE, tone + 0.3));
      out += face([[x + c, y + c, z + 1], [x + s - c, y + c, z + 1], [x + s - c, y + s - c, z + 1], [x + c, y + s - c, z + 1]], shade(STONE, tone + 0.06));
    }
  }
  for (let i = 0; i < cells; i++) {
    const a = -reach + i * step + 0.5;
    const b = a + step - 1;
    const tone = 0.26 + seeded(i + 200) * 0.2;
    out += face([[a, reach, 0], [b, reach, 0], [b, reach, -thickness], [a, reach, -thickness]], shade(STONE, tone), 'stroke="#0b0d0f" stroke-width="1.2"');
    out += face([[reach, a, 0], [reach, b, 0], [reach, b, -thickness], [reach, a, -thickness]], shade(STONE, tone * 0.4), 'stroke="#0b0d0f" stroke-width="1.2"');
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
    visible.push({ a, b, n: i, lit: 0.08 + Math.max(0, dot(normal, LIGHT)) ** 1.15 * 0.9 });
  }
  const ring = (r: number, t = 1) => Array.from({ length: 36 }, (_, i) => at(t, (i / 36) * Math.PI * 2, r));
  // One dark contour around the whole barrel, as the painted miniatures have.
  const first = visible[0]!.a;
  const last = visible.at(-1)!.b;
  let out = face([...run(-1, 1).map((t) => at(t, first)), ...run(1, -1).map((t) => at(t, last))], INK, `stroke="${INK}" stroke-width="6.5" stroke-linejoin="round"`)
    + face(ring(end + 1), INK, `stroke="${INK}" stroke-width="6"`);
  for (const { a, b, lit, n } of visible) {
    const color = shade(OAK, lit + (seeded(seed + n) - 0.5) * 0.14);
    out += face([...run(-1, 1).map((t) => at(t, a)), ...run(1, -1).map((t) => at(t, b))], color, 'stroke="#241004" stroke-width="1.1"');
    // Grain runs the length of the stave.
    for (const part of [0.32, 0.66]) {
      const phi = a + (b - a) * part;
      const start = -0.95 + seeded(seed + n * 3 + part) * 0.7;
      out += stroke(run(start, start + 0.9, 4).map((t) => at(Math.min(t, 0.97), phi)), part < 0.5 ? '#3b1a08' : '#f3c27e', 0.6, 'opacity=".38"');
    }
  }
  // Lamplight runs along the crown of the barrel between the hoops.
  const crown = visible.reduce((best, stave) => (stave.lit > best.lit ? stave : best));
  for (const [from, to, width, color] of [[-0.74, -0.56, 3, '#ffd48a'], [-0.28, 0.28, 3.6, '#ffdc9a'], [0.56, 0.74, 3, '#ffd48a']] as const) {
    out += stroke(run(from, to, 5).map((t) => at(t, crown.a)), color, width, 'opacity=".5"');
    out += stroke(run(from * 0.8, to * 0.8, 5).map((t) => at(t, crown.b)), '#fff3cf', 1, 'opacity=".7"');
  }
  for (const [from, to] of [[-0.98, -0.8], [-0.5, -0.34], [0.34, 0.5], [0.8, 0.98]] as const) {
    for (const { a, b, lit } of visible) {
      out += face([at(from, a, radius(from) + 1.3), at(to, a, radius(to) + 1.3), at(to, b, radius(to) + 1.3), at(from, b, radius(from) + 1.3)], shade(HOOP, lit * 0.9), 'stroke="#0a0b0d" stroke-width=".4"');
    }
    const rim = (t: number) => visible.map(({ a }) => at(t, a, radius(t) + 1.4));
    out += stroke(rim(from), INK, 1.5) + stroke(rim(to), INK, 1.5) + stroke(rim(to - 0.025), '#d9c7a0', 0.8, 'opacity=".6"');
    for (const part of [0.22, 0.5, 0.78]) {
      const rivet = visible[Math.floor(visible.length * part)]!;
      out += `<circle cx="${project(at((from + to) / 2, rivet.a, radius(from) + 2)).split(' ').join('" cy="')}" r="1.7" fill="#d8cfb9" stroke="#0c0d0f" stroke-width=".8"/>`;
    }
  }
  // The head: chime, recess and boards.
  out += face(ring(end), '#b9743a', `stroke="${INK}" stroke-width="2.2"`);
  out += stroke(ring(end * 0.94).slice(3, 17), '#ffd592', 1.5, 'opacity=".75"');
  out += face(ring(end * 0.86), '#3a1b0b');
  out += face(ring(end * 0.82, 0.96), '#a5652f');
  for (let i = -3; i <= 3; i++) {
    const x = (i / 4) * end * 0.82;
    const h = Math.sqrt(Math.max(0, (end * 0.8) ** 2 - x * x));
    const p = (v: number): Vec => [center[0] + axis[0] * half * 0.96 + across[0] * x, center[1] + axis[1] * half * 0.96 + across[1] * x, center[2] + v];
    out += stroke([p(-h), p(h)], '#351808', 1.5, 'opacity=".9"');
    out += stroke([p(-h * 0.8), p(h * 0.8)], '#eab878', 0.5, 'opacity=".5" transform="translate(1.6 .6)"');
  }
  out += face(ring(end * 0.17, 0.97), '#25282c', 'stroke="#c79a55" stroke-width="1"');
  return out;
}

/** Three barrels on a wharf. `bare` leaves out the ground, for a tile that shows its owner's color behind them. */
function brewery(bare = false) {
  const quarter = Math.PI / 2;
  const barrels = `${barrel([-37, -4, 37], quarter, 50, 29, 37, 3)}
${barrel([37, -4, 37], quarter, 50, 29, 37, 50)}
${barrel([-2, -2, 100], quarter - 0.3, 48, 27, 35, 90)}`;
  if (bare) return svgUrl(`<g transform="translate(8 28) scale(.94)"><ellipse cx="136" cy="192" rx="112" ry="42" fill="url(#shadow)" opacity=".55"/>${barrels}</g>`);
  return svgUrl(`<rect width="256" height="256" fill="url(#ground)"/>
<g transform="translate(17 26) scale(.87)"><ellipse cx="130" cy="190" rx="140" ry="68" fill="url(#shadow)" opacity=".5"/>
${cobbles(76, 6, 11)}
<ellipse cx="166" cy="206" rx="86" ry="36" fill="url(#glow)" opacity=".42"/>
<ellipse cx="134" cy="192" rx="108" ry="42" fill="url(#shadow)" opacity=".74"/>
${barrels}</g>`);
}

const ART: Record<Industry, string> = {
  cotton: assetUrl('assets/industries/cotton.webp'),
  manufacturer: assetUrl('assets/industries/manufacturer.webp'),
  pottery: assetUrl('assets/industries/pottery.webp'),
  coal: assetUrl('assets/industries/coal.webp'),
  iron: assetUrl('assets/industries/iron.webp'),
  brewery: brewery(),
};
const BARE_BREWERY = brewery(true);
/** Each work cut out of its slate ground and lit for the piece it stands on, by tools/grade_art.py. */
const cutoutOf = (industry: Industry) => (industry === 'brewery' ? BARE_BREWERY : assetUrl(`assets/industries/cut-${industry}.webp`));

/* ---- Link tokens, seen from above with their near side showing and travelling to the right ---- */

/** Stretched to a square for baking. The token draws it back to its own proportions. */
const tokenArt = (body: string) => bakeArt(`data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="128" viewBox="0 0 320 128"><defs>
<radialGradient id="lamp"><stop offset="0" stop-color="#fffbe0"/><stop offset=".22" stop-color="#ffd668" stop-opacity=".9"/><stop offset="1" stop-color="#ff9a24" stop-opacity="0"/></radialGradient>
<radialGradient id="brass" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#fff2c0"/><stop offset=".45" stop-color="#dba746"/><stop offset="1" stop-color="#6b4413"/></radialGradient>
<linearGradient id="boiler" x2="0" y2="1"><stop offset="0" stop-color="#5c6873"/><stop offset=".2" stop-color="#e3e9ec"/><stop offset=".42" stop-color="#8d9aa5"/><stop offset=".75" stop-color="#3d4650"/><stop offset="1" stop-color="#1a1e23"/></linearGradient></defs>
<g stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`)}`, 512);

/** At the size of the overview only these read: a hull, a cabin roof, two planes of cargo and one lamp. */
const CANAL_BARGE = tokenArt(`<path d="M10 74q2 40 48 42h182q46-2 72-48z" fill="#0b0a09" opacity=".6"/>
<path d="M8 62q2 44 48 46h180q48-2 76-46z" fill="#6d3a1c" stroke="#17100a" stroke-width="5"/>
<path d="M22 86q14 13 38 13h174q34-1 56-19" fill="none" stroke="#e9bd68" stroke-width="5"/>
<path d="M8 62q0-34 44-36h184q48 3 76 36-28 24-76 26H52Q10 86 8 62z" fill="#d49a58" stroke="#17100a" stroke-width="5"/>
<path d="M24 58q4-22 32-23h178q36 2 58 22" fill="none" stroke="#ffe2ae" stroke-width="4"/>
<path d="M46 34h76v26H46z" fill="#7fb295" stroke="#17100a" stroke-width="4"/><path d="M46 60h76v22H46z" fill="#2c5f4a" stroke="#17100a" stroke-width="4"/>
<path d="M136 33h100v27H136z" fill="#efe0bd" stroke="#17100a" stroke-width="4"/><path d="M136 60h100v22H136z" fill="#a3814f" stroke="#17100a" stroke-width="4"/>
<path d="M186 33v49" stroke="#17100a" stroke-width="5"/>
<circle cx="276" cy="59" r="30" fill="url(#lamp)" opacity=".8"/><circle cx="276" cy="59" r="9" fill="#ffe9a6" stroke="#5a3a12" stroke-width="3"/>`);

const wheel = (x: number, y: number, r: number) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="#1a1714" stroke="#17100a" stroke-width="3"/><circle cx="${x}" cy="${y}" r="${r - 4}" fill="none" stroke="#c9563a" stroke-width="4"/><circle cx="${x}" cy="${y}" r="3.5" fill="#e8bb5c"/>`;
/** A long bright boiler between a dark tender and a lamp, over a few large wheels. */
const STEAM_LOCO = tokenArt(`<path d="M8 100h300l-10 15H20z" fill="#0b0a09" opacity=".6"/>
${[40, 80].map((x) => wheel(x, 95, 15)).join('')}${[146, 188, 230].map((x) => wheel(x, 92, 19)).join('')}${wheel(272, 98, 13)}
<path d="M146 95h84" stroke="#17100a" stroke-width="9"/><path d="M146 94h84" stroke="#dfe6ea" stroke-width="4.5"/>
<path d="M8 34h92v54H8z" fill="#3a434c" stroke="#17100a" stroke-width="5"/><path d="M12 38h84" stroke="#aab4ba" stroke-width="4"/>
<path d="M16 50q10-14 22-7 10-10 24-1 14-7 28 8v10H16z" fill="#15181c"/><path d="M26 48l10-5M54 45l12-3" stroke="#8b98a4" stroke-width="4"/>
<path d="M138 32h132q24 3 24 28t-24 26H138z" fill="url(#boiler)" stroke="#17100a" stroke-width="5"/>
<path d="M142 42h132" stroke="#f3f6f7" stroke-width="6"/>
<path d="M190 33v52M236 33v52" stroke="#e8bb5c" stroke-width="5"/>
<path d="M102 20h44v66h-44z" fill="#8f2f22" stroke="#17100a" stroke-width="5"/><path d="M107 26h34" stroke="#f3b08a" stroke-width="5"/><path d="M111 40h26v18h-26z" fill="#ffd98a" stroke="#4d2c0c" stroke-width="3"/>
<circle cx="213" cy="56" r="10" fill="url(#brass)" stroke="#3b250a" stroke-width="3"/>
<circle cx="258" cy="56" r="12" fill="#17191c" stroke="#e0b458" stroke-width="4"/>
<circle cx="294" cy="60" r="27" fill="url(#lamp)" opacity=".85"/><circle cx="292" cy="60" r="8" fill="#ffe9a6" stroke="#5a3a12" stroke-width="3"/>`);

const HANDSHAKE = assetUrl('assets/industries/handshake.webp');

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

/** The miniature alone, cut out of its slate ground, to stand on a player's color. */
export function IndustryCutout({ industry, x = 0, y = 0, size = 48 }: Pick<ArtProps, 'x' | 'y' | 'size'> & { industry: Industry }) {
  return <image href={useBakedArt(cutoutOf(industry))} x={x} y={y} width={size} height={size} />;
}

interface TokenArtProps { width: number; height: number }
/** Both are centered on the origin. */
export function CanalBargeArt({ width, height }: TokenArtProps) {
  return <image href={useBakedArt(CANAL_BARGE)} x={-width / 2} y={-height / 2} width={width} height={height} preserveAspectRatio="none" />;
}
export function SteamLocoArt({ width, height }: TokenArtProps) {
  return <image href={useBakedArt(STEAM_LOCO)} x={-width / 2} y={-height / 2} width={width} height={height} preserveAspectRatio="none" />;
}

/** The same miniature for HTML: painted on its slate, or `cut` out to stand on whatever lies behind it. */
export function IndustryThumb({ industry, size, cut = false, className = '' }: {
  industry: Industry; size?: number; cut?: boolean; className?: string;
}) {
  return <img src={useBakedArt(cut ? cutoutOf(industry) : ART[industry])} alt="" aria-hidden draggable={false} width={size} height={size} className={`object-cover ${className}`} />;
}

export function MerchantHandshakeArt({ x = 0, y = 0, size = 48, height = size, opacity }: ArtProps) {
  return <image href={HANDSHAKE} x={x} y={y} width={size} height={height} opacity={opacity} preserveAspectRatio="xMidYMid slice" />;
}

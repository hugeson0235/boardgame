import type { Industry } from '@boardgame/game-brass-birmingham';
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
  cotton: '/assets/industries/cotton.webp',
  manufacturer: '/assets/industries/manufacturer.webp',
  pottery: '/assets/industries/pottery.webp',
  coal: '/assets/industries/coal.webp',
  iron: '/assets/industries/iron.webp',
  brewery: brewery(),
};
const BARE_BREWERY = brewery(true);
/** Where each painting ends and its slate background begins, on a 256 grid. */
const CONTOURS: Partial<Record<Industry, string>> = {
  coal: '132 23 143 29 151 37 159 34 168 42 177 49 186 48 196 56 220 63 228 68 227 79 223 83 220 112 212 124 218 130 217 142 211 151 222 159 233 157 244 175 229 184 195 207 142 235 103 245 86 240 54 223 37 214 17 198 43 185 52 177 42 168 40 156 48 147 38 125 36 98 30 90 29 79 63 66 75 54 89 49 92 40 110 40 119 29',
  cotton: '176 30 194 30 194 82 196 105 204 109 219 126 222 153 246 171 128 238 113 233 7 173 28 161 43 145 43 90 41 79 65 54 66 49 74 44 89 52 102 51 110 62 123 68 132 61 133 56 152 57 164 70 163 86 170 92 175 87',
  iron: '97 46 114 46 115 68 117 79 134 89 134 97 140 104 160 115 165 110 150 95 153 88 179 107 195 107 197 118 188 128 233 153 232 162 124 221 22 163 22 155 66 131 74 123 74 111 83 103 81 91 96 82',
  manufacturer: '124 17 234 62 231 78 229 94 231 124 228 172 233 190 128 245 28 198 25 165 26 128 22 92 21 61',
  pottery: '107 11 117 6 127 5 140 7 147 12 145 38 148 88 166 115 177 137 181 165 185 206 180 215 163 224 140 228 114 227 90 224 74 211 73 194 77 139 86 119 98 104 105 87 108 52',
};
const CUTOUTS = Object.fromEntries(Object.entries(CONTOURS).map(([industry, contour]) => [industry, {
  clipPath: `polygon(${contour.match(/\d+ \d+/g)!.map((p) => p.split(' ').map((v) => `${(Number(v) / 2.56).toFixed(1)}%`).join(' ')).join(',')})`,
}])) as Partial<Record<Industry, { clipPath: string }>>;

/* ---- Link tokens, seen from above with their near side showing and travelling to the right ---- */

/** Loose coal: broken facets with a cold sheen. */
function coalHeap(x: number, y: number, width: number, height: number, count: number, salt: number) {
  let out = `<path d="M${x} ${y + 4}q0-4 4-4h${width - 8}q4 0 4 4v${height - 8}q0 4-4 4h${8 - width}q-4 0-4-4z" fill="#07090b"/>`;
  for (let i = 0; i < count; i++) {
    const r = 5 + seeded(salt + i) * 4;
    const cx = x + r + seeded(salt + i + 0.3) * (width - r * 2);
    const cy = y + r * 0.8 + seeded(salt + i + 0.6) * (height - r * 1.7);
    const p = (dx: number, dy: number) => `${(cx + dx * r).toFixed(1)} ${(cy + dy * r).toFixed(1)}`;
    out += `<path d="M${p(-1, 0.1)}L${p(-0.4, -0.8)}L${p(0.5, -0.75)}L${p(1, 0)}L${p(0.5, 0.75)}L${p(-0.5, 0.7)}z" fill="#1d242c" stroke="#05070a" stroke-width="1.2"/><path d="M${p(-0.4, -0.8)}L${p(0.5, -0.75)}L${p(0.1, -0.1)}L${p(-1, 0.1)}z" fill="${seeded(salt + i * 3) > 0.45 ? '#6d7f93' : '#46535f'}"/>`;
  }
  return out;
}
/** Stretched to a square for baking. The token draws it back to its own proportions. */
const tokenArt = (body: string) => bakeArt(`data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="128" viewBox="0 0 320 128"><defs>
<radialGradient id="lamp"><stop offset="0" stop-color="#fffbe0"/><stop offset=".22" stop-color="#ffd668" stop-opacity=".9"/><stop offset="1" stop-color="#ff9a24" stop-opacity="0"/></radialGradient>
<radialGradient id="brass" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#fff2c0"/><stop offset=".45" stop-color="#dba746"/><stop offset="1" stop-color="#6b4413"/></radialGradient>
<linearGradient id="boiler" x2="0" y2="1"><stop offset="0" stop-color="#1b2027"/><stop offset=".22" stop-color="#8b9aa9"/><stop offset=".36" stop-color="#4b5764"/><stop offset=".72" stop-color="#1b2027"/><stop offset="1" stop-color="#07090c"/></linearGradient>
<linearGradient id="deck" x2="0" y2="1"><stop offset="0" stop-color="#c48a49"/><stop offset="1" stop-color="#7c4d22"/></linearGradient>
<linearGradient id="roof" x2="0" y2="1"><stop offset="0" stop-color="#5f9a7a"/><stop offset=".5" stop-color="#2f6a50"/><stop offset="1" stop-color="#1c4535"/></linearGradient></defs>
<g stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`)}`, 512);

const CANAL_BARGE = tokenArt(`<path d="M10 70q0 36 44 38h186q46-2 72-46z" fill="#04080c" opacity=".7"/>
<path d="M2 58q-1 26 12 40M4 34q-3 10-2 14M300 88q14-8 18-24" fill="none" stroke="#a9d0e4" stroke-width="2.6" opacity=".7"/>
<path d="M12 58q0 40 40 44h184q48-3 74-46z" fill="#4a2411" stroke="#120904" stroke-width="3"/>
<path d="M18 80q10 15 36 16h182q38-2 60-26" fill="none" stroke="#e2b458" stroke-width="3"/>
<path d="M12 58q0-30 36-31h190q46 3 72 29-26 28-72 31H48q-36-1-36-29z" fill="url(#deck)" stroke="#120904" stroke-width="3.4"/>
<path d="M22 58q1-21 28-22h186q38 2 58 20-20 20-58 22H50q-27-1-28-20z" fill="#2a160a" stroke="#f0c98a" stroke-width="1.6" stroke-opacity=".8"/>
<path d="M246 38.5V77q28-4 46-21-18-15-46-17.5z" fill="#a36c36" stroke="#120904" stroke-width="2"/><path d="M247 47h26M247 57h43M247 67h26" stroke="#5b3516" stroke-width="1.8"/>
<path d="M44 36h88v42H44z" fill="#e9d3a0" stroke="#120904" stroke-width="2.6"/>
<path d="M44 72h88v13H44z" fill="#8c2f22" stroke="#120904" stroke-width="2.6"/>
<path d="M49 40h78v29H49z" fill="url(#roof)" stroke="#173a2c" stroke-width="1.6"/><path d="M54 44h68" stroke="#b7e0c4" stroke-width="2" opacity=".7"/>
<path d="M76 47h22v15H76z" fill="#ffe08e" stroke="#6b4413" stroke-width="2"/><path d="M87 47v15" stroke="#6b4413" stroke-width="1.6"/>
${[56, 74, 102, 120].map((x) => `<circle cx="${x}" cy="78.5" r="4.6" fill="url(#brass)" stroke="#120904" stroke-width="1.2"/><circle cx="${x}" cy="78.5" r="2.2" fill="#ffdc86"/>`).join('')}
<circle cx="112" cy="52" r="6.5" fill="#14171b" stroke="#d8a648" stroke-width="2.4"/><circle cx="60" cy="54" r="4.5" fill="url(#brass)" stroke="#3b250a" stroke-width="1.2"/>
<path d="M138 35h102v44H138z" fill="#7c4d22" stroke="#120904" stroke-width="2.6"/>${coalHeap(143, 38, 92, 38, 34, 7)}
<path d="M171 34v46M205 34v46" stroke="#120904" stroke-width="6.5"/><path d="M171 35v44M205 35v44" stroke="#c48a49" stroke-width="3.6"/>
<path d="M14 58h26" stroke="#120904" stroke-width="7"/><path d="M12 58h28" stroke="#f0d9a4" stroke-width="3.6"/><path d="M8 58h8" stroke="#b3301f" stroke-width="4.5"/>
<circle cx="282" cy="56" r="26" fill="url(#lamp)" opacity=".85"/><circle cx="282" cy="56" r="6.5" fill="url(#brass)" stroke="#3b250a" stroke-width="1.6"/><circle cx="282" cy="55.5" r="3" fill="#fffbe0"/>`);

const wheel = (x: number, y: number, r: number, spokes: number) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="#0c0f13" stroke="#050608" stroke-width="2.4"/><circle cx="${x}" cy="${y}" r="${r - 1.8}" fill="none" stroke="#b9862f" stroke-width="2.2"/>${Array.from({ length: spokes }, (_, i) => {
    const a = (i / spokes) * Math.PI;
    return `<path d="M${(x - Math.cos(a) * (r - 3)).toFixed(1)} ${(y - Math.sin(a) * (r - 3)).toFixed(1)}L${(x + Math.cos(a) * (r - 3)).toFixed(1)} ${(y + Math.sin(a) * (r - 3)).toFixed(1)}" stroke="#c9563a" stroke-width="1.9"/>`;
  }).join('')}<circle cx="${x}" cy="${y}" r="2.6" fill="url(#brass)"/>`;
const STEAM_LOCO = tokenArt(`<path d="M8 96h298l-8 16H18z" fill="#04060a" opacity=".7"/>
${[34, 62, 90].map((x) => wheel(x, 94, 11.5, 4)).join('')}${[150, 186, 222].map((x) => wheel(x, 91, 16, 5)).join('')}${[256, 280].map((x) => wheel(x, 97, 9.5, 4)).join('')}
<path d="M150 95h72" stroke="#050608" stroke-width="6"/><path d="M150 94.5h72" stroke="#cdd6de" stroke-width="3"/>
<path d="M10 30h98v56H10z" fill="#20262e" stroke="#050608" stroke-width="3"/><path d="M10 76h98v12H10z" fill="#10141a" stroke="#050608" stroke-width="2.4"/><path d="M14 82h90" stroke="#dba746" stroke-width="2.2"/><path d="M13 33h92" stroke="#7f8d9b" stroke-width="2"/>
${coalHeap(17, 37, 84, 36, 32, 31)}
<path d="M106 78h184v9H106z" fill="#8f2b1e" stroke="#050608" stroke-width="2.4"/><path d="M108 80h180" stroke="#f0a27e" stroke-width="1.4" opacity=".8"/>
<path d="M150 34h118q18 3 18 24t-18 24H150z" fill="url(#boiler)" stroke="#050608" stroke-width="3"/>
${[172, 202, 232].map((x) => `<path d="M${x} 35v46" stroke="#6b4413" stroke-width="5"/><path d="M${x} 36v44" stroke="#e8bb5c" stroke-width="2.6"/>`).join('')}
<path d="M260 34.5q5 23 0 47h8q18-4 18-23.5T268 34.5z" fill="#262d35" stroke="#050608" stroke-width="2.4"/>
<path d="M112 23h42v62h-42z" fill="#11151b" stroke="#050608" stroke-width="3"/><path d="M116 27h34v40h-34z" fill="#343e49" stroke="#dba746" stroke-width="2.2"/><path d="M120 31h26" stroke="#aebccb" stroke-width="2.2" opacity=".8"/>
<path d="M117 72h13v10h-13zM135 72h13v10h-13z" fill="#ffc861" stroke="#6b4413" stroke-width="1.6"/>
<circle cx="187" cy="54" r="13" fill="url(#brass)" stroke="#3b250a" stroke-width="2.2"/><ellipse cx="183" cy="49" rx="4.5" ry="3" fill="#fffbe0" opacity=".85"/>
<circle cx="217" cy="54" r="7.5" fill="url(#brass)" stroke="#3b250a" stroke-width="1.8"/>
<circle cx="250" cy="53" r="13.5" fill="#1a2027" stroke="#050608" stroke-width="2.4"/><circle cx="250" cy="53" r="10.5" fill="none" stroke="#dba746" stroke-width="2.8"/><circle cx="250" cy="53" r="7" fill="#020304"/>
<path d="M288 38h9v44h-9z" fill="#a5321f" stroke="#050608" stroke-width="2.4"/><path d="M298 44h8M298 75h8" stroke="#aebccb" stroke-width="7"/>
<circle cx="292" cy="59" r="26" fill="url(#lamp)" opacity=".9"/><circle cx="289" cy="59" r="7" fill="url(#brass)" stroke="#3b250a" stroke-width="1.6"/><circle cx="290" cy="59" r="3.6" fill="#fffbe0"/>`);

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

/** The miniature alone, cut out of its slate ground, to stand on a player's color. */
export function IndustryCutout({ industry, x = 0, y = 0, size = 48 }: Pick<ArtProps, 'x' | 'y' | 'size'> & { industry: Industry }) {
  return <image href={useBakedArt(industry === 'brewery' ? BARE_BREWERY : ART[industry])} x={x} y={y} width={size} height={size} style={CUTOUTS[industry]} />;
}

interface TokenArtProps { width: number; height: number }
/** Both are centered on the origin. */
export function CanalBargeArt({ width, height }: TokenArtProps) {
  return <image href={useBakedArt(CANAL_BARGE)} x={-width / 2} y={-height / 2} width={width} height={height} preserveAspectRatio="none" />;
}
export function SteamLocoArt({ width, height }: TokenArtProps) {
  return <image href={useBakedArt(STEAM_LOCO)} x={-width / 2} y={-height / 2} width={width} height={height} preserveAspectRatio="none" />;
}

/** The same miniature for HTML, for example on cards and player mats. */
export function IndustryThumb({ industry, size, className = '' }: { industry: Industry; size?: number; className?: string }) {
  return <img src={useBakedArt(ART[industry])} alt="" aria-hidden draggable={false} width={size} height={size} className={`object-cover ${className}`} />;
}

export function MerchantHandshakeArt({ x = 0, y = 0, size = 48, height = size, opacity }: ArtProps) {
  return <image href={HANDSHAKE} x={x} y={y} width={size} height={height} opacity={opacity} preserveAspectRatio="xMidYMid slice" />;
}

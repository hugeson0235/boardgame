import { memo } from 'react';
import { BUILD_LOCATIONS, MERCHANT_LOCATIONS, type LocationId } from '@boardgame/game-brass-birmingham';
import { bakeArt, useBakedArt } from '../../lib/bakedArt';
import { useUiStore } from '../../store/uiStore';
import { BOXES, LINK_SHAPES, MAP_HEIGHT, MAP_WIDTH, WORLD_PAD_X, WORLD_PAD_Y } from './geometry';

/*
 * The county between the sockets: fields, woods, rivers and a town around every name. It is composed
 * once as SVG and baked into a few bitmaps, so the live board only ever moves pictures.
 */

type Theme = 'day' | 'night';
type Vec = readonly [number, number, number];
type Tones = readonly [lit: string, dark: string];

const PAINTING = { x: -260, y: -200, width: 1600, height: 1360 };
/** The county is baked in sheets: one per idle moment never holds the page up, as a single large one would. */
const SHEETS = { columns: 3, rows: 2, pixels: 1024 };
/** Sheets reach under their neighbors, so that no seam shows between them. */
const LAP = 1.5;
/** A little larger, so that no hairline of the painting's edge escapes the mist. */
const SHROUD = { x: PAINTING.x - 4, y: PAINTING.y - 4, width: PAINTING.width + 8, height: PAINTING.height + 8 };
const svgUrl = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** Repeatable scatter, so the county looks the same on every visit. */
const seeded = (n: number) => {
  const x = Math.sin(n * 78.233 + 4.1) * 43758.5453;
  return x - Math.floor(x);
};
const at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
/** Smooth noise from 0 to 1. `size` is the breadth of a feature. */
function noise(x: number, y: number, size: number, seed: number) {
  const u = x / size;
  const v = y / size;
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const corner = (a: number, b: number) => seeded(seed + (i + a) * 57.3 + (j + b) * 131.7);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [s, t] = [ease(u - i), ease(v - j)];
  return (corner(0, 0) * (1 - s) + corner(1, 0) * s) * (1 - t) + (corner(0, 1) * (1 - s) + corner(1, 1) * s) * t;
}

const PALETTES = {
  day: {
    ground: '#a5a673', earth: '#b39a6a', lane: '#e2d2a4', laneEdge: '#8c7a4c', hedge: '#5c6c36', furrow: '#5f6433',
    fields: ['#94a35c', '#b9ae6c', '#7f9450', '#c8b97c', '#a4ad6a'], hill: '#cfcf97', hollow: '#5d6a37',
    meadow: '#6f8443', heath: '#a8814a', river: '#4f7f95', bank: '#6a6a42', sheen: '#cfe6ea',
    leaves: [['#3d5229', '#60793a', '#8fa455', '#b9c67c'], ['#4a5526', '#74803a', '#a3a552', '#cdc981'], ['#2f4a34', '#4b6e48', '#76946a', '#a9bd93']],
    pine: ['#24402f', '#3a5f42', '#6b8d63'],
    brick: ['#b2684a', '#84452f'], slate: ['#7c8a94', '#56636d'], tile: ['#b0714b', '#825034'], stone: ['#d9c8a0', '#a5936e'],
    plaster: ['#efe2c2', '#c0b08b'], lead: ['#93a19b', '#66746f'], ink: '#33251a', pane: '#3b4650', glow: null,
    shade: '#2a2612', shadeOpacity: 0.36, smoke: '#f4efe2', smokeOpacity: 0.62,
  },
  night: {
    ground: '#202a30', earth: '#3a332d', lane: '#6c665a', laneEdge: '#12171b', hedge: '#10191b', furrow: '#0f171b',
    fields: ['#25353a', '#2f3a3a', '#1d2c33', '#36403c', '#293a40'], hill: '#4b5c66', hollow: '#0c1217',
    meadow: '#14262b', heath: '#40372e', river: '#35566d', bank: '#0d1418', sheen: '#a8cbe0',
    leaves: [['#101a20', '#1f3038', '#35494f', '#566c6d'], ['#131c1e', '#26352f', '#40523f', '#64745a'], ['#10182a', '#1f2c42', '#36465d', '#5a6b80']],
    pine: ['#0c151c', '#1a2b35', '#3c5560'],
    brick: ['#7a4a3b', '#472c29'], slate: ['#51626f', '#303c47'], tile: ['#6f4c3d', '#432f2b'], stone: ['#8d897f', '#54544f'],
    plaster: ['#96907f', '#5a5750'], lead: ['#5e736f', '#394946'], ink: '#090c10', pane: '#10151a', glow: '#ffc65f',
    shade: '#04070a', shadeOpacity: 0.55, smoke: '#9aa5ad', smokeOpacity: 0.42,
  },
} as const;
type Palette = typeof PALETTES[Theme];

/* ---- Buildings, in the isometric view of the miniatures and lit from the same side ---- */

const KINDS = ['cottage', 'terrace', 'timber', 'mill', 'factory', 'church', 'minster', 'castle', 'hall', 'kilns', 'windmill', 'barn'] as const;
type Kind = typeof KINDS[number];
/** Half the width, the rise above the ground point and the drop below it. */
const EXTENT: Record<Kind, readonly [number, number, number]> = {
  cottage: [9, 13, 5], terrace: [17, 20, 9], timber: [11, 19, 6], mill: [21, 44, 10], factory: [23, 38, 11], church: [16, 45, 8],
  minster: [22, 48, 11], castle: [19, 31, 10], hall: [19, 38, 10], kilns: [16, 28, 7], windmill: [10, 31, 5], barn: [14, 18, 7],
};
const VARIANTS: Record<Kind, number> = {
  cottage: 6, terrace: 4, timber: 3, mill: 3, factory: 2, church: 3, minster: 1, castle: 2, hall: 1, kilns: 2, windmill: 1, barn: 2,
};

function building(kind: Kind, variant: number, c: Palette): string {
  let out = '';
  let turn = KINDS.indexOf(kind) * 211 + variant * 37;
  const next = () => seeded(turn++);
  const project = ([x, y, z]: Vec) => at((x - y) * 0.866, (x + y) * 0.5 - z);
  const line = (points: Vec[]) => `M${points.map(project).join('L')}`;
  const face = (points: Vec[], fill: string) => { out += `<path d="${line(points)}z" fill="${fill}"/>`; };
  const rule = (d: string, color: string, width: number, opacity = 1) => {
    out += `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" opacity="${opacity}"/>`;
  };
  /** Ground shadow, thrown away from the light. */
  const shadow = (x: number, y: number, w: number, d: number, h: number) => {
    const reach = h * 0.55;
    out += `<path d="${line([[x - 1, y + d + 1, 0], [x + w + 1, y + d + 1, 0], [x + w + 2, y - reach, 0], [x + 2, y - reach, 0]])}z" fill="${c.shade}" opacity="${c.shadeOpacity}" stroke="none"/>`;
  };
  /** Rows of windows on the left wall (at a fixed y) or the right wall (at a fixed x). */
  const panes = (side: 'left' | 'right', wall: number, from: number, to: number, z: number, height: number, columns: number, rows: number, tall = 0.52) => {
    let dark = '';
    let lit = '';
    const step = (to - from) / columns;
    const floor = height / rows;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const a = from + (column + 0.27) * step;
        const b = from + (column + 0.73) * step;
        const low = z + (row + 0.28) * floor;
        const high = low + floor * tall;
        const p = (u: number, v: number): Vec => (side === 'left' ? [u, wall, v] : [wall, u, v]);
        const d = `${line([p(a, low), p(b, low), p(b, high), p(a, high)])}z`;
        if (c.glow && next() > 0.36) lit += d;
        else dark += d;
      }
    }
    if (dark) out += `<path d="${dark}" fill="${c.pane}" stroke="none"/>`;
    if (lit) out += `<path d="${lit}" fill="${c.glow}" stroke="#ff9d2e" stroke-width=".5" stroke-opacity=".6"/>`;
  };
  const box = (x: number, y: number, w: number, d: number, z: number, h: number, [lit, dark]: Tones, top: string = lit) => {
    face([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], lit);
    face([[x + w, y + d, z], [x + w, y, z], [x + w, y, z + h], [x + w, y + d, z + h]], dark);
    face([[x, y + d, z + h], [x + w, y + d, z + h], [x + w, y, z + h], [x, y, z + h]], top);
  };
  /** Courses of slates along a slope that runs from its eave (a to b) up to its ridge (d to e). */
  const courses = (a: Vec, b: Vec, d: Vec, e: Vec) => {
    const mix = (p: Vec, q: Vec, t: number): Vec => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    rule([0.25, 0.5, 0.75].map((t) => line([mix(a, d, t), mix(b, e, t)])).join(''), c.ink, 0.35, 0.45);
    rule(line([d, e]), '#fff', 0.7, 0.35);
  };
  /** A gabled block. Along `x` its long slope faces the light, along `y` its gable does. */
  const house = (x: number, y: number, w: number, d: number, h: number, rise: number, along: 'x' | 'y', [lit, dark]: Tones, roof: Tones, z = 0) => {
    const [x1, y1, o, top] = [x + w, y + d, 0.8, z + h];
    if (along === 'x') {
      const ridge = y + d / 2;
      face([[x1, y1, z], [x1, y1, top], [x1, ridge, top + rise], [x1, y, top], [x1, y, z]], dark);
      face([[x, y1, z], [x1, y1, z], [x1, y1, top], [x, y1, top]], lit);
      const slope: [Vec, Vec, Vec, Vec] = [[x - o, y1 + o, top - o], [x1 + o, y1 + o, top - o], [x - o, ridge, top + rise], [x1 + o, ridge, top + rise]];
      face([slope[0], slope[1], slope[3], slope[2]], roof[0]);
      courses(...slope);
    } else {
      const ridge = x + w / 2;
      face([[x, y1, z], [x, y1, top], [ridge, y1, top + rise], [x1, y1, top], [x1, y1, z]], lit);
      face([[x1, y1, z], [x1, y, z], [x1, y, top], [x1, y1, top]], dark);
      const slope: [Vec, Vec, Vec, Vec] = [[x1 + o, y1 + o, top - o], [x1 + o, y - o, top - o], [ridge, y1 + o, top + rise], [ridge, y - o, top + rise]];
      face([slope[0], slope[1], slope[3], slope[2]], roof[1]);
      face([[x - o, y1 + o, top - o], [x - o + 0.9, y1 + o, top - o], [ridge, y1 + o, top + rise - 1], [ridge, y1 + o, top + rise]], roof[0]);
      courses(...slope);
    }
  };
  const smoke = (x: number, y: number, size: number) => {
    let puffs = '';
    for (let i = 0; i < 6; i++) {
      const r = size * (0.5 + i * 0.36);
      puffs += `<circle cx="${(x + i * size * 0.95 + (next() - 0.5) * size).toFixed(1)}" cy="${(y - i * size * 0.72).toFixed(1)}" r="${r.toFixed(1)}" opacity="${(1 - i * 0.14).toFixed(2)}"/>`;
    }
    out += `<g fill="url(#smoke)" stroke="none" opacity="${c.smokeOpacity}">${puffs}</g>`;
  };
  /** A round brick stack with an iron band, smoking. */
  const stack = (x: number, y: number, z: number, h: number, r: number, smoking = true) => {
    const [px, py] = [(x - y) * 0.866, (x + y) * 0.5 - z];
    const t = r * 0.68;
    out += `<path d="M${at(px - r, py)}L${at(px - t, py - h)}H${(px + 0.1).toFixed(1)}V${(py + r * 0.4).toFixed(1)}z" fill="${c.brick[0]}"/><path d="M${at(px, py + r * 0.4)}V${(py - h).toFixed(1)}H${(px + t).toFixed(1)}L${at(px + r, py)}z" fill="${c.brick[1]}"/>`;
    out += `<path d="M${at(px - t - 0.6, py - h)}h${(t * 2 + 1.2).toFixed(1)}v2.2h${(-t * 2 - 1.2).toFixed(1)}zM${at(px - r * 0.85, py - h * 0.45)}h${(r * 1.7).toFixed(1)}v1h${(-r * 1.7).toFixed(1)}z" fill="${c.stone[1]}"/><ellipse cx="${px.toFixed(1)}" cy="${(py - h).toFixed(1)}" rx="${t.toFixed(1)}" ry="${(t * 0.45).toFixed(1)}" fill="${c.ink}"/>`;
    if (smoking) smoke(px, py - h - 1.5, r * 1.15);
  };
  const pot = (x: number, y: number, z: number) => box(x, y, 1.7, 1.7, z, 4, c.brick, c.ink);
  const spire = (x: number, y: number, s: number, z: number, h: number, [lit, dark]: Tones) => {
    const tip: Vec = [x + s / 2, y + s / 2, z + h];
    face([[x - 0.4, y + s + 0.4, z], [x + s + 0.4, y + s + 0.4, z], tip], lit);
    face([[x + s + 0.4, y + s + 0.4, z], [x + s + 0.4, y - 0.4, z], tip], dark);
  };
  const battlements = (x: number, y: number, w: number, d: number, z: number, tones: Tones) => {
    const teeth = Math.max(3, Math.round(w / 2.4));
    const gap = w / (teeth - 0.4);
    for (let i = 0; i < teeth; i++) box(x + w - gap * 0.6, y + d - gap * 0.6 - i * ((d - gap * 0.6) / (teeth - 1)), gap * 0.6, gap * 0.6, z, 1.8, tones);
    for (let i = 0; i < teeth; i++) box(x + i * gap, y + d - gap * 0.6, gap * 0.6, gap * 0.6, z, 1.8, tones);
  };

  switch (kind) {
    case 'cottage': {
      const w = 7 + next() * 3;
      const d = 6 + next() * 1.6;
      const along = variant % 2 ? 'y' : 'x';
      const h = 4.6 + next() * 1.6;
      const walls = [c.plaster, c.brick, c.stone][variant % 3]!;
      const rise = (along === 'x' ? d : w) * 0.58;
      shadow(-w / 2, -d / 2, w, d, h + rise);
      pot(-w / 2 + 1, -1, h + rise * 0.3);
      house(-w / 2, -d / 2, w, d, h, rise, along, walls, variant % 3 === 2 ? c.slate : c.tile);
      panes('left', d / 2, -w / 2 + 0.6, w / 2 - 0.6, 0.6, h - 0.6, 3, 1);
      panes('right', w / 2, -d / 2 + 0.6, d / 2 - 0.6, 0.6, h - 0.6, 2, 1);
      break;
    }
    case 'terrace': {
      const homes = 4 + (variant % 2);
      const along = variant < 2 ? 'x' : 'y';
      const long = homes * 5.4;
      const [w, d] = along === 'x' ? [long, 7.5] : [7.5, long];
      shadow(-w / 2, -d / 2, w, d, 11);
      house(-w / 2, -d / 2, w, d, 7.4, 4.4, along, variant % 2 ? c.brick : c.stone, c.slate);
      panes('left', d / 2, -w / 2, w / 2, 0.4, 7, along === 'x' ? homes * 2 : 2, 2, 0.5);
      panes('right', w / 2, -d / 2, d / 2, 0.4, 7, along === 'x' ? 2 : homes * 2, 2, 0.5);
      for (let i = 0; i < homes; i++) {
        const u = -long / 2 + (i + 0.62) * 5.4;
        if (along === 'x') pot(u, -0.9, 10.4);
        else pot(-0.9, -u, 10.4);
      }
      break;
    }
    case 'timber': {
      shadow(-5, -4, 11, 8, 16);
      house(-5, -4, 11, 8, 5, 0, 'x', c.stone, c.tile);
      house(-5.6, -4.6, 6.2, 9.2, 6, 5, 'y', c.plaster, c.tile, 5);
      house(0.6, -4, 6, 8, 5, 4.6, variant % 2 ? 'x' : 'y', c.plaster, c.tile, 5);
      const beams = [-5.6, -3.5, -1.4, 0.6].map((x) => line([[x, 4.6, 5], [x, 4.6, 11]])).join('');
      rule(`${beams}${line([[-5.6, 4.6, 5.2], [0.6, 4.6, 5.2]])}${line([[-5.6, 4.6, 11], [0.6, 4.6, 11]])}${line([[-5.6, 4.6, 5], [-3.5, 4.6, 8]])}${line([[0.6, 4.6, 5], [-1.4, 4.6, 8]])}${line([[-4, 4.6, 12.4], [-1, 4.6, 12.4]])}`, c.ink, 0.8, 0.9);
      panes('left', 4, -5, 6, 0.5, 4.5, 4, 1);
      panes('left', 4.7, -4, -0.8, 7.2, 3.6, 2, 1, 0.8);
      panes('right', 6.6, -3.5, 3.5, 5.6, 4.4, 2, 1);
      pot(4, -2, 12);
      break;
    }
    case 'mill': {
      const w = 23 - variant * 2;
      const d = 11;
      const h = 17 + variant;
      shadow(-w / 2, -d / 2, w + 4, d, h + 8);
      stack(-w / 2 + 3, -d / 2 - 3, 0, h + 21, 2.7);
      house(-w / 2, -d / 2, w, d, h, 6.4, 'x', variant === 1 ? c.stone : c.brick, c.slate);
      panes('left', d / 2, -w / 2 + 0.6, w / 2 - 0.6, 0.6, h - 1, 7, 4, 0.58);
      panes('right', w / 2, -d / 2 + 0.6, d / 2 - 0.6, 0.6, h - 1, 3, 4, 0.58);
      house(w / 2 - 3, d / 2 - 7, 8, 7, 7, 4, 'x', c.brick, c.slate);
      panes('left', d / 2, w / 2 - 2.6, w / 2 + 4.6, 0.6, 6, 3, 2);
      break;
    }
    case 'factory': {
      const bay = 8;
      const d = 15;
      shadow(-12, -d / 2, 24, d, 14);
      stack(-9, -d / 2 - 3, 0, 32, 2.6);
      stack(4, -d / 2 - 3, 0, 26, 2.3);
      for (let i = 0; i < 3; i++) {
        const x = -12 + i * bay;
        house(x, -d / 2, bay, d, 8.5, 4.8, 'y', variant ? c.stone : c.brick, c.slate);
        panes('left', d / 2, x + 0.6, x + bay - 0.6, 0.6, 7.6, 3, 2);
      }
      panes('right', 12, -d / 2 + 0.6, d / 2 - 0.6, 0.6, 7.6, 6, 2);
      break;
    }
    case 'church': {
      const walls = variant === 1 ? c.brick : c.stone;
      const high = variant === 2 ? 23 : 19;
      shadow(-9, -4, 20, 8, 18);
      box(-10, -3.4, 6.8, 6.8, 0, high, walls);
      if (variant === 2) battlements(-10, -3.4, 6.8, 6.8, high, walls);
      else spire(-10, -3.4, 6.8, high, 20, variant ? c.lead : c.slate);
      panes('left', 3.4, -9, -4.4, high - 8, 6.4, 2, 1, 0.7);
      panes('right', -3.2, -2.6, 2.6, high - 8, 6.4, 2, 1, 0.7);
      house(-3.2, -4.2, 15, 8.4, 8.4, 6.4, 'x', walls, c.slate);
      panes('left', 4.2, -2.6, 11.4, 1, 7, 5, 1, 0.66);
      panes('right', 11.8, -2.4, 2.4, 2, 8, 1, 1, 0.8);
      break;
    }
    case 'minster': {
      shadow(-15, -5, 30, 10, 24);
      house(-14, -8, 9, 17, 13, 7, 'y', c.stone, c.lead);
      box(-4.5, -5, 9.5, 9.5, 0, 28, c.stone);
      battlements(-4.5, -5, 9.5, 9.5, 28, c.stone);
      for (const [x, y] of [[4, 3.5], [-5, 3.5], [4, -5.4]] as const) spire(x, y, 1.6, 29, 7, c.stone);
      panes('left', 4.5, -4, 4.4, 17, 9, 2, 1, 0.72);
      panes('right', 5, -4.4, 4, 17, 9, 2, 1, 0.72);
      house(5, -4.6, 15, 9.2, 11, 7.6, 'x', c.stone, c.lead);
      panes('left', 4.6, 5.4, 19.6, 1, 9, 6, 1, 0.74);
      panes('right', 20, -2.8, 2.8, 2, 11, 1, 1, 0.8);
      panes('left', 9, -12.4, -6.6, 2, 12, 2, 1, 0.76);
      break;
    }
    case 'castle': {
      const walls = variant ? c.brick : c.stone;
      shadow(-12, -7, 24, 14, 14);
      box(-13, -7, 6, 6, 0, 16, walls);
      battlements(-13, -7, 6, 6, 16, walls);
      box(-10, -5, 20, 12, 0, 9, walls);
      battlements(-10, -5, 20, 12, 9, walls);
      box(-13, 4, 6, 6, 0, 14, walls);
      battlements(-13, 4, 6, 6, 14, walls);
      box(6.5, 3.5, 7, 7, 0, 19, walls);
      battlements(6.5, 3.5, 7, 7, 19, walls);
      panes('left', 10.5, 7.6, 12.4, 8, 8, 2, 1, 0.5);
      panes('left', 10, -12.4, -7.6, 5, 7, 2, 1, 0.5);
      panes('left', 7, -4, 3, 0, 8, 1, 1, 0.7);
      break;
    }
    case 'hall': {
      shadow(-13, -6, 26, 13, 18);
      box(-12, -6, 24, 12, 0, 13, c.stone);
      panes('left', 6, -11.4, 11.4, 0.6, 12, 8, 2, 0.6);
      panes('right', 12, -5.4, 5.4, 0.6, 12, 4, 2, 0.6);
      house(-12, -6, 24, 12, 1, 5.6, 'x', c.stone, c.lead, 13);
      house(-4, 1, 8, 7, 13, 4, 'y', c.stone, c.lead);
      rule([-3.4, -1.2, 1.2, 3.4].map((x) => line([[x, 8, 0.6], [x, 8, 12.4]])).join(''), c.ink, 0.6, 0.65);
      box(-2.6, -2.6, 5.2, 5.2, 17, 11, c.stone);
      spire(-2.6, -2.6, 5.2, 28, 8, c.lead);
      out += `<circle cx="-2.4" cy="-23" r="1.5" fill="${c.glow ?? '#fff7de'}"/>`;
      break;
    }
    case 'kilns': {
      const kiln = (x: number, y: number, r: number, h: number) => {
        const [px, py] = [(x - y) * 0.866, (x + y) * 0.5];
        const side = (s: 1 | -1) => `M${at(px, py + r * 0.4)}L${at(px + s * r, py)}C${at(px + s * r * 1.12, py - h * 0.45)} ${at(px + s * r * 0.44, py - h * 0.56)} ${at(px + s * r * 0.36, py - h)}H${px.toFixed(1)}z`;
        out += `<path d="${side(-1)}" fill="${c.brick[0]}"/><path d="${side(1)}" fill="${c.brick[1]}"/>`;
        rule([0.2, 0.42, 0.64].map((t) => `M${at(px - r * (1 - t * 0.62), py - h * t)}q${at(r * (1 - t * 0.62), r * 0.4)} ${at(r * 2 * (1 - t * 0.62), 0)}`).join(''), c.ink, 0.45, 0.6);
        out += `<ellipse cx="${px.toFixed(1)}" cy="${(py - h).toFixed(1)}" rx="${(r * 0.38).toFixed(1)}" ry="${(r * 0.17).toFixed(1)}" fill="${c.ink}"/><path d="M${at(px - r * 0.5, py + r * 0.15)}v-3.4q1.2-1.8 2.4 0v4z" fill="${c.glow ?? c.pane}"/>`;
        smoke(px, py - h - 1, r * 0.42);
      };
      shadow(-8, -4, 17, 8, 14);
      kiln(-3, -6, 5, 21);
      house(-10, -2, 9, 7, 6, 4.4, 'y', c.brick, c.slate);
      panes('left', 5, -9.4, -1.6, 0.6, 5, 3, 1);
      kiln(6, 1, 5.6, 22 + variant * 3);
      break;
    }
    case 'windmill': {
      shadow(-3, -3, 6, 6, 18);
      out += `<path d="M-5 1-3-17H.2V3.4z" fill="${c.plaster[0]}"/><path d="M0 3.4V-17H3L5 1z" fill="${c.plaster[1]}"/><path d="M-3.8-17q0-5 3.8-5.4 3.8.4 3.8 5.4z" fill="${c.lead[0]}"/>`;
      rule('M-1.5-19-10-28M-1.5-19 7-10M-1.5-19-10-10M-1.5-19 7-28', c.ink, 0.9);
      out += `<path d="M-3-19.4-10.6-27.6l2.6-1.2 6.4 8zM.4-19l7.4-7.6L5.6-29-1.6-20.6zM0-17.6 7.6-9.4 5-8.2-1.6-16zM-3.4-19l-7.4 7.8 2.4 2 6.6-7.8z" fill="${c.plaster[0]}" fill-opacity=".85"/>`;
      break;
    }
    case 'barn': {
      shadow(-9, -5, 18, 10, 12);
      house(-9, -5, 15, 9, 6.4, 6, 'x', variant ? c.brick : c.stone, c.tile);
      panes('left', 4, -8, 5, 0, 6.4, 3, 1, 0.7);
      house(2, 0, 6, 7, 5, 4, 'y', c.stone, c.tile);
      out += `<path d="${line([[3.6, 7, 0], [6.4, 7, 0], [6.4, 7, 4], [3.6, 7, 4]])}z" fill="${c.glow ?? c.ink}"/>`;
      break;
    }
  }
  return `<g stroke="${c.ink}" stroke-width=".55" stroke-linejoin="round">${out}</g>`;
}

/* ---- Trees ---- */

const GROVES = 9;
const PINES = 3;
/** A clump of rounded crowns: a dark skirt, the body of the foliage and light from the upper left. */
function grove(variant: number, c: Palette): string {
  const [skirt, body, light, tip] = c.leaves[variant % 3]!;
  const crowns = 2 + (variant % 3);
  let out = `<ellipse cx="3" cy="4" rx="${9 + crowns * 2.4}" ry="6" fill="${c.shade}" opacity="${c.shadeOpacity}"/>`;
  const trees = Array.from({ length: crowns }, (_, i) => ({
    x: (i - (crowns - 1) / 2) * 8.4 + (seeded(variant * 11 + i) - 0.5) * 5,
    y: (seeded(variant * 17 + i) - 0.5) * 8,
    r: 5.4 + seeded(variant * 23 + i) * 2.8,
  })).sort((a, b) => a.y - b.y);
  trees.forEach(({ x, y, r }, i) => {
    const tufts = (count: number, spread: number, size: number, dx: number, dy: number, salt: number) =>
      Array.from({ length: count }, (_, k) => {
        const angle = (k / count) * Math.PI * 2 + salt + variant;
        const s = size * (0.8 + seeded(variant * 41 + i * 13 + k + salt * 7) * 0.45);
        const [px, py] = [x + dx + Math.cos(angle) * spread, y + dy + Math.sin(angle) * spread * 0.8];
        return `M${at(px - s, py)}a${s.toFixed(1)} ${s.toFixed(1)} 0 1 0 ${(s * 2).toFixed(1)} 0a${s.toFixed(1)} ${s.toFixed(1)} 0 1 0 ${(-s * 2).toFixed(1)} 0`;
      }).join('');
    out += `<path d="${tufts(7, r * 0.62, r * 0.56, 0, 0, 0)}" fill="${skirt}"/><path d="${tufts(6, r * 0.5, r * 0.46, -0.6, -r * 0.26, 1)}" fill="${body}"/>`;
    out += `<path d="${tufts(5, r * 0.42, r * 0.27, -r * 0.24, -r * 0.44, 2)}" fill="${light}"/><path d="${tufts(4, r * 0.4, r * 0.12, -r * 0.34, -r * 0.6, 3)}" fill="${tip}" opacity=".85"/>`;
  });
  return out;
}
function bush(variant: number, c: Palette): string {
  const [skirt, body, light] = c.leaves[variant]!;
  return `<ellipse cx="1.5" cy="1.6" rx="6" ry="2.4" fill="${c.shade}" opacity="${c.shadeOpacity}"/><path d="M-5 1a2.8 2.8 0 0 1 1.4-4.4 3.6 3.6 0 0 1 6.4-.6A2.9 2.9 0 0 1 4.6 1Q0 2.8-5 1z" fill="${skirt}"/><path d="M-4.2-.6a2.4 2.4 0 0 1 1.8-3 3 3 0 0 1 4.6-.2 2.2 2.2 0 0 1 1 2.6Q-.6.8-4.2-.6z" fill="${body}"/><path d="M-2.8-2.4a1.6 1.6 0 0 1 3-1.6q-1 1.6-3 1.6z" fill="${light}"/>`;
}
function pines(variant: number, c: Palette): string {
  const [skirt, body, light] = c.pine;
  let out = `<ellipse cx="3" cy="2" rx="14" ry="5" fill="${c.shade}" opacity="${c.shadeOpacity}"/>`;
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 6.4 + (seeded(variant * 7 + i) - 0.5) * 3;
    const y = [-3, 1, -2, 2][(i + variant) % 4]!;
    const h = 12 + seeded(variant * 13 + i) * 6;
    for (let tier = 0; tier < 3; tier++) {
      const base = y - tier * h * 0.26;
      const w = 4.6 - tier * 1.2;
      out += `<path d="M${at(x - w, base)}L${at(x, base - h * 0.46)}L${at(x + w, base)}q${at(-w, 1.8)} ${at(-w * 2, 0)}z" fill="${tier === 2 ? body : skirt}"/><path d="M${at(x - w * 0.8, base - 0.4)}L${at(x, base - h * 0.44)}L${at(x - w * 0.1, base)}z" fill="${tier ? light : body}"/>`;
    }
  }
  return out;
}

/* ---- The lie of the land ---- */

/** Two chief rivers and what feeds them, kept clear of the towns. */
const RIVERS: { width: number; course: [number, number][] }[] = [
  { width: 5, course: [[708, -90], [700, 20], [688, 100], [716, 172], [698, 262], [664, 326], [642, 424]] },
  { width: 5, course: [[536, 690], [530, 610], [562, 551], [662, 552], [716, 592], [796, 588], [822, 540], [814, 474], [772, 452]] },
  { width: 6, course: [[1240, 850], [1140, 880], [1050, 962], [905, 984], [765, 952], [650, 990], [545, 976]] },
  { width: 8, course: [[272, -90], [292, 20], [284, 112], [302, 214], [338, 292], [480, 288], [548, 336], [596, 402], [668, 448], [752, 456], [838, 412], [900, 334], [922, 252], [986, 206], [1064, 178], [1130, 92], [1236, 20]] },
  { width: 9, course: [[-190, 330], [-96, 366], [-14, 420], [-6, 516], [58, 548], [84, 606], [70, 676], [142, 716], [178, 776], [182, 860], [176, 930], [244, 968], [352, 962], [446, 986], [545, 976], [622, 1032], [720, 1120]] },
];
/** Catmull-Rom through the course, with small meanders of its own. */
function meander(course: [number, number][], seed: number) {
  const points: [number, number][] = [];
  for (let i = 0; i < course.length - 1; i++) {
    const p = [course[Math.max(0, i - 1)]!, course[i]!, course[i + 1]!, course[Math.min(course.length - 1, i + 2)]!];
    for (let s = 0; s < 14; s++) {
      const t = s / 14;
      const axis = (k: 0 | 1) => 0.5 * (2 * p[1]![k] + (p[2]![k] - p[0]![k]) * t
        + (2 * p[0]![k] - 5 * p[1]![k] + 4 * p[2]![k] - p[3]![k]) * t * t + (3 * p[1]![k] - p[0]![k] - 3 * p[2]![k] + p[3]![k]) * t ** 3);
      const [x, y] = [axis(0), axis(1)];
      points.push([x + (noise(x, y, 26, seed) - 0.5) * 17, y + (noise(x, y, 26, seed + 9) - 0.5) * 17]);
    }
  }
  points.push(course.at(-1)!);
  return points;
}
const trace = (points: [number, number][]) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${at(x, y)}`).join('');

/** What stands around each town, grandest first. Whatever finds no room between the routes is left out. */
const TOWNS: Partial<Record<LocationId, Kind[]>> = {
  birmingham: ['minster', 'hall', 'mill', 'factory', 'church', 'terrace', 'mill', 'terrace', 'terrace'],
  coventry: ['minster', 'church', 'mill', 'kilns', 'terrace', 'timber', 'terrace'],
  worcester: ['minster', 'mill', 'timber', 'timber', 'terrace', 'church'],
  stafford: ['castle', 'church', 'timber', 'terrace', 'timber'],
  dudley: ['castle', 'factory', 'terrace', 'mill', 'terrace'],
  wolverhampton: ['church', 'factory', 'hall', 'mill', 'terrace', 'terrace'],
  'stoke-on-trent': ['kilns', 'kilns', 'mill', 'church', 'kilns', 'terrace', 'terrace'],
  coalbrookdale: ['factory', 'mill', 'kilns', 'factory', 'terrace'],
  kidderminster: ['castle', 'mill', 'church', 'mill', 'terrace', 'terrace'],
  derby: ['mill', 'church', 'factory', 'mill', 'terrace', 'terrace', 'hall'],
  'burton-on-trent': ['church', 'factory', 'mill', 'barn', 'terrace', 'terrace'],
  tamworth: ['castle', 'mill', 'church', 'terrace', 'timber'],
  nuneaton: ['church', 'mill', 'windmill', 'terrace', 'terrace'],
  walsall: ['church', 'factory', 'hall', 'mill', 'terrace', 'terrace'],
  cannock: ['church', 'mill', 'factory', 'terrace', 'terrace'],
  redditch: ['mill', 'church', 'hall', 'terrace', 'windmill'],
  leek: ['mill', 'church', 'mill', 'terrace', 'barn'],
  belper: ['mill', 'mill', 'church', 'terrace', 'windmill'],
  stone: ['church', 'mill', 'kilns', 'terrace', 'barn'],
  uttoxeter: ['church', 'barn', 'windmill', 'timber', 'terrace'],
  'farm-north': ['barn', 'windmill', 'barn'],
  'farm-south': ['barn', 'barn', 'windmill'],
  shrewsbury: ['timber', 'church', 'castle', 'timber', 'terrace'],
  warrington: ['mill', 'factory', 'church', 'terrace', 'mill'],
  nottingham: ['castle', 'mill', 'church', 'factory', 'terrace'],
  gloucester: ['minster', 'timber', 'barn', 'terrace', 'timber'],
  oxford: ['minster', 'hall', 'church', 'timber', 'terrace'],
};
const PLACES = [...BUILD_LOCATIONS, ...MERCHANT_LOCATIONS];
/** Furnace towns that light the sky around them on the Night board. */
const HUBS: LocationId[] = ['birmingham', 'wolverhampton', 'coalbrookdale', 'stoke-on-trent', 'derby'];

const CLEAR = { left: -150, right: 1230, top: -85, bottom: 1045 };
const CELL = 4;
const COLUMNS = PAINTING.width / CELL;
const ROWS = PAINTING.height / CELL;
const ROUTE = 1;
const PLACE = 2;
const BUILT = 4;
const WATER = 8;
const TOWN = 16;

interface Sprite { x: number; y: number; id: string; scale?: number }
interface Field { x: number; y: number; d: string; tone: number; hedge: string; furrows: string }

/** Finds room for everything once. Both palettes then paint the same county. */
function survey() {
  const taken = new Uint8Array(COLUMNS * ROWS);
  const cells = (left: number, top: number, right: number, bottom: number, visit: (cell: number) => boolean | void) => {
    const from = Math.max(0, Math.floor((left - PAINTING.x) / CELL));
    const to = Math.min(COLUMNS - 1, Math.floor((right - PAINTING.x) / CELL));
    for (let row = Math.max(0, Math.floor((top - PAINTING.y) / CELL)); row <= Math.min(ROWS - 1, Math.floor((bottom - PAINTING.y) / CELL)); row++) {
      for (let column = from; column <= to; column++) if (visit(row * COLUMNS + column)) return true;
    }
    return false;
  };
  const claim = (left: number, top: number, right: number, bottom: number, use: number) => {
    cells(left, top, right, bottom, (cell) => { taken[cell]! |= use; });
  };
  const free = (left: number, top: number, right: number, bottom: number, uses: number) =>
    !cells(left, top, right, bottom, (cell) => (taken[cell]! & uses) !== 0);

  for (const { points, branch, mid } of LINK_SHAPES) {
    for (const { x, y } of points) claim(x - 8, y - 8, x + 8, y + 8, ROUTE);
    // The third arm runs straight from the middle to its farm.
    const end = branch?.split('L')[1]?.split(' ').map(Number);
    if (end) for (let t = 0; t <= 1; t += 0.02) {
      const [x, y] = [mid.x + (end[0]! - mid.x) * t, mid.y + (end[1]! - mid.y) * t];
      claim(x - 8, y - 8, x + 8, y + 8, ROUTE);
    }
  }
  for (const { id } of PLACES) {
    const { x, y, width, height } = BOXES[id];
    claim(x - 2, y - 2, x + width + 2, y + height + 2, PLACE);
    claim(x - 30, y - 34, x + width + 30, y + height + 30, TOWN);
  }
  const rivers = RIVERS.map(({ course, width }, i) => {
    const points = meander(course, 300 + i * 40);
    for (const [x, y] of points) claim(x - width / 2 - 1, y - width / 2 - 1, x + width / 2 + 1, y + width / 2 + 1, WATER);
    return { width, d: trace(points) };
  });

  const sprites: Sprite[] = [];
  const lamps: [number, number][] = [];
  let roll = 5000;
  const random = () => seeded(roll++);
  /** A building may stand behind a town's sockets, but none hides its roof there or straddles a route. */
  const settle = (kind: Kind, id: LocationId, reach: number, tries: number) => {
    const box = BOXES[id];
    const [half, rise, drop] = EXTENT[kind];
    for (let i = 0; i < tries; i++) {
      const spread = 8 + (reach * (i + 6)) / tries;
      const x = box.x - spread + random() * (box.width + spread * 2);
      const y = box.y - spread * 0.7 + random() * (box.height + spread * 1.4 + rise * 0.8);
      if (!free(x - half, y - rise, x + half, y + drop, ROUTE | WATER)) continue;
      if (!free(x - half * 0.8, y - rise * 0.9, x + half * 0.8, y - rise * 0.2, PLACE | BUILT)) continue;
      if (!free(x - half * 0.7, y - rise * 0.3, x + half * 0.7, y + drop * 0.5, BUILT)) continue;
      claim(x - half * 0.72, y - rise * 0.5, x + half * 0.72, y + drop * 0.5, BUILT);
      sprites.push({ x, y, id: `${kind}${Math.floor(random() * VARIANTS[kind])}` });
      return;
    }
  };
  for (const { id } of PLACES) for (const kind of TOWNS[id] ?? []) settle(kind, id, 46, 130);
  for (const { id } of PLACES) {
    const rural = id.startsWith('farm');
    for (let i = 0; i < (rural ? 4 : 16); i++) settle(i % 5 === 4 && !rural ? 'terrace' : 'cottage', id, rural ? 34 : 44, 30);
    const box = BOXES[id];
    for (let i = 0; i < (rural ? 2 : 6); i++) {
      const x = box.x - 26 + random() * (box.width + 52);
      const y = box.y - 24 + random() * (box.height + 52);
      if (free(x - 2, y - 8, x + 2, y + 1, ROUTE | PLACE)) lamps.push([x, y]);
    }
  }

  // Hedged fields, turned a little against the grid and bent with the land.
  const fields: Field[] = [];
  const corner = (i: number, j: number): [number, number] => {
    const seed = i * 71 + j * 193;
    const [u, v] = [i * 39 + (seeded(seed) - 0.5) * 17, j * 30 + (seeded(seed + 1) - 0.5) * 13];
    return [540 + u * 0.95 + v * 0.3 + Math.sin(v / 90) * 16, 480 - u * 0.24 + v * 0.97 + Math.sin(u / 120) * 20];
  };
  for (let i = -20; i <= 20; i++) {
    for (let j = -22; j <= 22; j++) {
      const quad = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)] as const;
      const [x, y] = [(quad[0][0] + quad[2][0]) / 2, (quad[0][1] + quad[2][1]) / 2];
      // Farther out the mist hides everything.
      if (x < CLEAR.left || x > CLEAR.right || y < CLEAR.top || y > CLEAR.bottom) continue;
      if (noise(x, y, 150, 40) < 0.36 || !free(x - 9, y - 7, x + 9, y + 7, PLACE | WATER)) continue;
      const seed = i * 17 + j * 401;
      let furrows = '';
      const edge = (a: number, b: number, t: number): [number, number] => [
        quad[a]![0] + (quad[b]![0] - quad[a]![0]) * t, quad[a]![1] + (quad[b]![1] - quad[a]![1]) * t,
      ];
      if (seeded(seed + 1) > 0.4) {
        const lines = 6 + Math.floor(seeded(seed + 2) * 4);
        for (let k = 1; k < lines; k++) {
          furrows += seeded(seed + 3) > 0.5 ? trace([edge(0, 3, k / lines), edge(1, 2, k / lines)]) : trace([edge(0, 1, k / lines), edge(3, 2, k / lines)]);
        }
      }
      fields.push({ x, y, d: `${trace([...quad])}z`, tone: Math.floor(seeded(seed) * 5), hedge: trace([quad[3], quad[0], quad[1]]), furrows });
      for (let k = 0; k < 2; k++) {
        const [hx, hy] = edge(0, seeded(seed + 9 + k) > 0.5 ? 1 : 3, seeded(seed + 5 + k));
        if (free(hx - 4, hy - 5, hx + 4, hy + 2, ROUTE | PLACE | BUILT | WATER)) {
          sprites.push({ x: hx, y: hy, id: `bush${(i + j + k + 90) % 3}`, scale: 0.8 + seeded(seed + 12 + k) * 0.5 });
        }
      }
    }
  }
  // Woods gather where the noise is high, thin out toward their edges and never enter a town.
  for (let y = CLEAR.top; y < CLEAR.bottom; y += 13) {
    for (let x = CLEAR.left; x < CLEAR.right; x += 17) {
      const seed = x * 3.1 + y * 7.7;
      const [px, py] = [x + (seeded(seed) - 0.5) * 15, y + (seeded(seed + 1) - 0.5) * 11];
      const density = noise(px, py, 92, 7) * 0.72 + noise(px, py, 31, 23) * 0.28;
      if (density + (seeded(seed + 2) - 0.5) * 0.12 < 0.57) continue;
      if (!free(px - 15, py - 12, px + 15, py + 7, ROUTE | WATER) || !free(px - 14, py - 10, px + 14, py + 6, PLACE | BUILT)) continue;
      if (!free(px, py, px, py, TOWN) && density < 0.66) continue;
      const pine = noise(px, py, 130, 61) > 0.62;
      sprites.push({ x: px, y: py, id: pine ? `pines${Math.floor(seeded(seed + 3) * PINES)}` : `grove${Math.floor(seeded(seed + 3) * GROVES)}`, scale: 0.82 + seeded(seed + 4) * 0.34 });
    }
  }
  sprites.sort((a, b) => a.y - b.y);

  // Cart tracks wander out of every town.
  const lanes = PLACES.flatMap(({ id }, town) => {
    const { cx, cy, width, height } = BOXES[id];
    return Array.from({ length: 5 }, (_, i) => {
      const angle = ((i + seeded(town * 31 + i) * 0.8) / 5) * Math.PI * 2;
      const points = Array.from({ length: 9 }, (_, k): [number, number] => {
        const bend = angle + Math.sin(k * 0.8 + town + i) * 0.2;
        const reach = k * (11 + seeded(town + i * 7) * 7);
        return [cx + Math.cos(bend) * (width * 0.36 + reach), cy + Math.sin(bend) * (height * 0.36 + reach)];
      });
      return trace(points);
    });
  }).join('');
  return { rivers, sprites, fields, lanes, lamps };
}

/** One SVG per sheet, each holding only what can be seen on it. */
function countryside(theme: Theme): string[] {
  const c: Palette = PALETTES[theme];
  const night = c.glow !== null;
  const { rivers, sprites, fields, lanes, lamps } = (land ??= survey());
  const symbols: Record<string, string> = {};
  for (const kind of KINDS) for (let i = 0; i < VARIANTS[kind]; i++) symbols[`${kind}${i}`] = building(kind, i, c);
  for (let i = 0; i < GROVES; i++) symbols[`grove${i}`] = grove(i, c);
  for (let i = 0; i < 3; i++) symbols[`bush${i}`] = bush(i, c);
  for (let i = 0; i < PINES; i++) symbols[`pines${i}`] = pines(i, c);

  const fill = (d: string, attributes: string) => `<path d="${d}" ${attributes}/>`;
  const water = rivers.map(({ d, width }) => fill(d, `stroke="${c.bank}" stroke-width="${width + 3.4}" opacity=".75"`)).join('')
    + rivers.map(({ d, width }) => fill(d, `stroke="${c.river}" stroke-width="${width}"`)).join('')
    + rivers.map(({ d, width }) => fill(d, `stroke="${c.sheen}" stroke-width="${width * 0.42}" opacity=".2"`)
      + fill(d, `stroke="${c.sheen}" stroke-width="1" stroke-dasharray="9 5 3 12" opacity=".7" transform="translate(-.8 -1)"`)).join('');
  /** Soft, tilted patches of one gradient: the swell of the hills, and pigment pooled on the paper. */
  const patches = (gradients: string[], count: number, seed: number, breadth: number, depth: number) => Array.from({ length: count }, (_, i) => {
    const [px, py] = [-180 + seeded(seed + i * 5) * 1440, -120 + seeded(seed + i * 5 + 1) * 1200];
    const [rx, ry] = [breadth * (0.5 + seeded(seed + i * 5 + 2)), depth * (0.5 + seeded(seed + i * 5 + 3))];
    return `<g transform="translate(${at(px, py)}) rotate(${(-28 + seeded(seed + i * 5 + 4) * 48).toFixed(0)})">${gradients.map((id, k) =>
      `<ellipse cy="${(k ? -0.42 : 0.24) * ry | 0}" rx="${(rx * (1 - k * 0.14)).toFixed(0)}" ry="${(ry * (1 - k * 0.26)).toFixed(0)}" fill="url(#${id})"/>`).join('')}</g>`;
  }).join('');
  const halo = (id: LocationId, gradient: string, spread: number) => {
    const { cx, cy, width, height } = BOXES[id];
    return `<ellipse cx="${cx}" cy="${cy}" rx="${width / 2 + spread}" ry="${height / 2 + spread * 0.86}" fill="url(#${gradient})"/>`;
  };
  const gradient = (id: string, stops: [number, string, number][]) =>
    `<radialGradient id="${id}">${stops.map(([offset, color, opacity]) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`).join('')}</radialGradient>`;
  const defs = gradient('hill', [[0, c.hill, 0.5], [0.6, c.hill, 0.2], [1, c.hill, 0]])
    + gradient('hollow', [[0.3, c.hollow, 0.42], [0.75, c.hollow, 0.2], [1, c.hollow, 0]])
    + gradient('meadow', [[0, c.meadow, 0.62], [0.5, c.meadow, 0.4], [1, c.meadow, 0]])
    + gradient('heath', [[0, c.heath, 0.5], [0.5, c.heath, 0.28], [1, c.heath, 0]])
    + gradient('earth', [[0.3, c.earth, 0.85], [0.7, c.earth, 0.45], [1, c.earth, 0]])
    + gradient('smoke', [[0, c.smoke, 0.85], [0.55, c.smoke, 0.45], [1, c.smoke, 0]])
    + gradient('gaslight', [[0, '#ffb347', 0.36], [0.45, '#ff9a3c', 0.14], [1, '#ff9a3c', 0]])
    + gradient('townlight', [[0.3, '#ffb64f', 0.32], [0.7, '#f0912e', 0.12], [1, '#f0912e', 0]])
    + gradient('lamp', [[0, '#fff0bd', 0.95], [0.18, '#ffcf6e', 0.6], [1, '#ff9a2e', 0]]);
  const ground = patches(['hollow', 'hill'], 46, 700, 100, 43) + patches(['meadow'], 34, 1100, 120, 66) + patches(['heath'], 26, 1400, 96, 50);
  const towns = PLACES.map(({ id }) => halo(id, 'earth', 48)).join('');
  const tracks = `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${fill(lanes, `stroke="${c.laneEdge}" stroke-width="3.4" opacity=".4"`)}${fill(lanes, `stroke="${c.lane}" stroke-width="1.7" opacity="${night ? 0.34 : 0.68}"`)}${water}</g>`;
  const firelight = night ? HUBS.map((id) => `<circle cx="${BOXES[id].cx}" cy="${BOXES[id].cy}" r="185" fill="url(#gaslight)"/>`).join('') + PLACES.map(({ id }) => halo(id, 'townlight', 56)).join('') : '';

  return sheets.map(({ x, y, width, height }) => {
    const near = (px: number, py: number, side: number, below: number, above: number) =>
      px > x - side && px < x + width + side && py > y - above && py < y + height + below;
    const plots = fields.filter((f) => near(f.x, f.y, 44, 38, 38));
    const things = sprites.filter((s) => near(s.x, s.y, 34, 54, 16));
    const used = [...new Set(things.map((s) => s.id))].map((id) => `<g id="${id}">${symbols[id]}</g>`).join('');
    // Pen strokes in the grass, which keep the open ground from looking flat.
    let strokes = '';
    for (let i = 0; i < 700; i++) {
      const [px, py] = [x + seeded(i * 3 + x) * width, y + seeded(i * 3 + 1 + y) * height];
      strokes += `M${at(px, py)}l${at(2 + seeded(i) * 3, -1.4 + seeded(i + 0.5) * 2)}`;
    }
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}"><defs>${defs}${used}</defs><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${c.ground}"/>${ground}${
      [0, 1, 2, 3, 4].map((tone) => fill(plots.filter((f) => f.tone === tone).map((f) => f.d).join(''), `fill="${c.fields[tone]}" opacity="${night ? 0.6 : 0.5}"`)).join('')
    }<g fill="none" stroke-linecap="round" stroke-linejoin="round">${fill(plots.map((f) => f.furrows).join(''), `stroke="${c.furrow}" stroke-width=".7" opacity="${night ? 0.5 : 0.26}"`)}${fill(plots.map((f) => f.hedge).join(''), `stroke="${c.hedge}" stroke-width="1.7" opacity=".62"`)}${fill(strokes, `stroke="${c.hollow}" stroke-width=".8" opacity=".34"`)}</g>${towns}${tracks}${firelight}${
      things.map((s) => `<use href="#${s.id}" transform="translate(${at(s.x, s.y)})${s.scale ? ` scale(${s.scale.toFixed(2)})` : ''}"/>`).join('')
    }${night ? lamps.filter(([px, py]) => near(px, py, 9, 17, 9)).map(([px, py]) => `<path d="M${at(px, py)}v-7" stroke="#0b0d10" stroke-width=".9"/><circle cx="${px.toFixed(1)}" cy="${(py - 7.6).toFixed(1)}" r="8" fill="url(#lamp)"/>`).join('') : ''}</svg>`);
  });
}
let land: ReturnType<typeof survey> | undefined;
const sheets = Array.from({ length: SHEETS.columns * SHEETS.rows }, (_, i) => {
  const [width, height] = [PAINTING.width / SHEETS.columns, PAINTING.height / SHEETS.rows];
  return {
    x: PAINTING.x + (i % SHEETS.columns) * width, y: PAINTING.y + Math.floor(i / SHEETS.columns) * height,
    width: width + LAP, height: height + LAP,
  };
});

/** Each palette is painted the first time it is on show. Until its bitmaps are ready the bare map stands in. */
const painted: Partial<Record<Theme, string[]>> = {};
const countrysideArt = (theme: Theme) => (painted[theme] ??= countryside(theme).map((art, i) =>
  bakeArt(svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><desc>${theme} ${i}</desc></svg>`), SHEETS.pixels, art)));
function Sheet({ art, index }: { art: string; index: number }) {
  return <image {...sheets[index]} href={useBakedArt(art)} preserveAspectRatio="none" />;
}

const MIST_PIXELS = 768;
/**
 * Banks of cloud that close in on the county from every side. Turbulence is far too slow to draw with the
 * map, so it is baked once into a small bitmap; until then the soft banks alone stand in for it.
 */
const MIST = (() => {
  const edge = '<radialGradient id="edge" cx=".5" cy=".5" r=".5"><stop offset=".27" stop-color="#000"/><stop offset=".35" stop-color="#3a3a3a"/><stop offset=".43" stop-color="#b4b4b4"/><stop offset=".52" stop-color="#fff"/><stop offset=".74" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>';
  const body = (cloud: string, defs = '') => svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${MIST_PIXELS}" height="${MIST_PIXELS}" viewBox="0 0 ${MIST_PIXELS} ${MIST_PIXELS}"><defs>${edge}${defs}<mask id="m"><rect width="${MIST_PIXELS}" height="${MIST_PIXELS}" fill="url(#edge)"/></mask></defs><g mask="url(#m)">${cloud}</g></svg>`);
  const plain = body(`<rect width="${MIST_PIXELS}" height="${MIST_PIXELS}" fill="#c3cbd1" opacity=".45"/>`);
  const tone = (name: string, rgb: string, alpha: string) =>
    `<feColorMatrix in="noise" result="${name}" values="${rgb.split(' ').map((v) => `0 0 0 0 ${v}`).join(' ')} ${alpha}"/>`;
  // One field of noise serves the shadows, the banks and their lit crests, for it is the slow part.
  const billows = body(
    `<rect width="${MIST_PIXELS}" height="${MIST_PIXELS}" fill="#a9b4bd" opacity=".34"/><rect width="${MIST_PIXELS}" height="${MIST_PIXELS}" filter="url(#cloud)"/>`,
    `<filter id="cloud" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".0115 .017" numOctaves="5" seed="11" result="noise"/>${
      tone('under', '.27 .32 .38', '0 0 1.9 0 -.75')}${tone('bank', '.77 .81 .85', '2.1 2.4 0 0 -1.85')}${tone('crest', '.95 .96 .97', '2.4 2.6 0 0 -2.6')
    }<feMerge><feMergeNode in="under"/><feMergeNode in="bank"/><feMergeNode in="crest"/></feMerge></filter>`,
  );
  return bakeArt(plain, MIST_PIXELS, billows);
})();
/** Far wider than the world, and faded out again, so that no screen shape shows where the mist ends. */
const SKY = { x: MAP_WIDTH / 2 - 2000, y: MAP_HEIGHT / 2 - 1780, width: 4000, height: 3560 };

/** The artwork includes fine printed borders. Fade to the same color as the SVG
 * viewport before reaching them, even beyond the padded world at low zoom. */
export const Terrain = memo(function Terrain() {
  const theme = useUiStore((s) => s.theme);
  const mist = useBakedArt(MIST);
  return (
    <g aria-hidden>
      <defs>
        <linearGradient id="mist-x" x2="1" y2="0">
          <stop offset="0.01" stopColor="var(--world)" />
          <stop offset="0.07" stopColor="var(--world)" stopOpacity="0.78" />
          <stop offset="0.13" stopColor="var(--world)" stopOpacity="0.32" />
          <stop offset="0.21" stopColor="var(--world)" stopOpacity="0" />
          <stop offset="0.79" stopColor="var(--world)" stopOpacity="0" />
          <stop offset="0.87" stopColor="var(--world)" stopOpacity="0.32" />
          <stop offset="0.93" stopColor="var(--world)" stopOpacity="0.78" />
          <stop offset="0.99" stopColor="var(--world)" />
        </linearGradient>
        <linearGradient id="mist-y" x2="0" y2="1">
          <stop offset="0.06" stopColor="var(--world)" />
          <stop offset="0.1" stopColor="var(--world)" stopOpacity="0.78" />
          <stop offset="0.15" stopColor="var(--world)" stopOpacity="0.32" />
          <stop offset="0.21" stopColor="var(--world)" stopOpacity="0" />
          <stop offset="0.79" stopColor="var(--world)" stopOpacity="0" />
          <stop offset="0.85" stopColor="var(--world)" stopOpacity="0.32" />
          <stop offset="0.9" stopColor="var(--world)" stopOpacity="0.78" />
          <stop offset="0.94" stopColor="var(--world)" />
        </linearGradient>
      </defs>
      <rect x={-WORLD_PAD_X} y={-WORLD_PAD_Y} width={MAP_WIDTH + WORLD_PAD_X * 2}
        height={MAP_HEIGHT + WORLD_PAD_Y * 2} fill="var(--world)" />
      <image {...PAINTING} href={`/assets/board-${theme}.webp`} preserveAspectRatio="xMidYMid slice" />
      {countrysideArt(theme).map((art, i) => <Sheet key={art} art={art} index={i} />)}
      <rect {...PAINTING} fill="var(--scrim)" />
      <rect {...SHROUD} fill="url(#mist-x)" />
      <rect {...SHROUD} fill="url(#mist-y)" />
      <image {...SKY} href={mist} preserveAspectRatio="none" opacity={theme === 'day' ? 0.9 : 0.62} />
    </g>
  );
});

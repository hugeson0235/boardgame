import {
  CITIES, FARMS, LINKS, MERCHANT_LOCATIONS, type LinkId, type LocationId,
} from '@boardgame/game-brass-birmingham';

/** The county in its own units. Neighboring towns lie one or two sockets apart, as they do on the printed board. */
export const MAP_WIDTH = 1080;
export const MAP_HEIGHT = 1020;
export const MAP_CENTER = { x: 540, y: 520 };

export const SLOT = 60;
/** Neighboring sockets share one iron rim. */
const GAP = 2;
export const RIBBON = 22;
/** How far a ribbon's folded tails reach past its band. */
export const TAIL = 9;

/** Centers of each city's sockets and ribbon together, following the relative positions on the printed board. */
const CENTERS: Record<LocationId, [number, number]> = {
  warrington: [98, 92], leek: [533, 59], belper: [757, 86], 'stoke-on-trent': [316, 107],
  'burton-on-trent': [726, 441], 'farm-north': [256, 513], 'farm-south': [109, 862], nottingham: [976, 160],
  derby: [849, 290], uttoxeter: [573, 229], stone: [153, 265], stafford: [326, 400], shrewsbury: [94, 472],
  cannock: [506, 477], tamworth: [884, 552], coalbrookdale: [146, 670], wolverhampton: [387, 613],
  walsall: [591, 648], nuneaton: [982, 672], dudley: [478, 765], birmingham: [779, 729], coventry: [976, 810],
  kidderminster: [280, 811], worcester: [259, 964], redditch: [664, 923], gloucester: [466, 955],
  oxford: [880, 956],
};

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}
export interface Point {
  x: number;
  y: number;
}

/** Width of the ribbon band where the sockets alone would be too narrow for the name. */
const BANDS: Partial<Record<LocationId, number>> = { 'burton-on-trent': 132, wolverhampton: 126, 'stoke-on-trent': 126 };
export const MERCHANT_WIDTH = 128;
/** Trading posts are drawn 136 units wide and set down at this scale. */
export const MERCHANT_SCALE = MERCHANT_WIDTH / 136;
/** From one shield of a trading post to the next, as drawn. */
export const MERCHANT_PITCH = 64;

const grid = (count: number) => (count > 2 ? { columns: 2, rows: 2 } : { columns: count, rows: 1 });
/** Three sockets stand one over two. This is the one on top, as printed; the others keep their order below it. */
const topSlot = (id: LocationId) => (id === 'stoke-on-trent' ? 0 : 2);

/** The sockets with their ribbon below them. Merchants have their nameplate on top instead. */
function boxFor(id: LocationId): Box {
  const [cx, cy] = CENTERS[id];
  const slots = [...CITIES, ...FARMS].find((l) => l.id === id)?.slots.length ?? 0;
  let width = MERCHANT_WIDTH;
  let height = 108 * MERCHANT_SCALE;
  if (slots) {
    const { columns, rows } = grid(slots);
    width = Math.max(columns * SLOT + (columns - 1) * GAP, BANDS[id] ?? (slots === 1 ? 84 : 0));
    height = rows * SLOT + (rows - 1) * GAP + RIBBON;
  }
  return { x: cx - width / 2, y: cy - height / 2, width, height, cx, cy };
}
export const BOXES = Object.fromEntries(
  (Object.keys(CENTERS) as LocationId[]).map((id) => [id, boxFor(id)]),
) as Record<LocationId, Box>;

/** Top-left corner of a slot, relative to its city box. */
export function slotOffset(id: LocationId, index: number, count: number): Point {
  const { width } = BOXES[id];
  const { columns } = grid(count);
  let place = index;
  if (count === 3) {
    const top = topSlot(id);
    if (index === top) return { x: (width - SLOT) / 2, y: 0 };
    place = index < top ? index + 2 : index + 1;
  }
  const rowWidth = columns * SLOT + (columns - 1) * GAP;
  return {
    x: (width - rowWidth) / 2 + (place % columns) * (SLOT + GAP),
    y: Math.floor(place / columns) * (SLOT + GAP),
  };
}

/** The rectangle that holds every town and trading post: what the overview has to show. */
export const MAP_EXTENT = (() => {
  const boxes = Object.values(BOXES);
  const left = Math.min(...boxes.map((b) => b.x)) - TAIL;
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + TAIL;
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
})();

/** Sideways bend in map units: an easy curve, and more where a straight line would graze another town. */
const BENDS: Partial<Record<LinkId, number>> = {
  'belper-derby': 40,
  'birmingham-coventry': -5,
  'birmingham-dudley': -5,
  'birmingham-oxford': 9,
  'birmingham-tamworth': -7,
  'birmingham-walsall': -19,
  'birmingham-worcester': -11,
  'burton-on-trent-derby': -35,
  'burton-on-trent-stone': -1,
  'burton-on-trent-tamworth': -22,
  'cannock-stafford': -24,
  'cannock-farm-north': 8,
  'cannock-walsall': -6,
  'cannock-wolverhampton': -5,
  'coalbrookdale-kidderminster': 28,
  'coalbrookdale-shrewsbury': -14,
  'coalbrookdale-wolverhampton': -6,
  'derby-nottingham': -4,
  'dudley-kidderminster': -13,
  'dudley-wolverhampton': -7,
  'gloucester-redditch': 13,
  'gloucester-worcester': 20,
  'kidderminster-worcester': 5,
  'leek-stoke-on-trent': 10,
  'nuneaton-tamworth': 35,
  'oxford-redditch': -4,
  'stafford-stone': -10,
  'stoke-on-trent-stone': -8,
  'walsall-wolverhampton': 14,
  'burton-on-trent-walsall': 8,
  'belper-leek': 9,
  'birmingham-nuneaton': 9,
  'birmingham-redditch': -2,
  'burton-on-trent-cannock': 9,
  'coventry-nuneaton': -50,
  'derby-uttoxeter': -8,
  'stone-uttoxeter': -9,
  'tamworth-walsall': 7,
};

const inside = (p: Point, box: Box, pad = 0) =>
  p.x > box.x - pad && p.x < box.x + box.width + pad && p.y > box.y - pad && p.y < box.y + box.height + pad;

/** Whether a point is hidden by a town: over three sockets, the corners beside the top one are open. */
function covered(p: Point, id: LocationId) {
  const box = BOXES[id];
  if (!inside(p, box, -2)) return false;
  const isPyramid = CITIES.find((city) => city.id === id)?.slots.length === 3;
  return !isPyramid || p.y > box.y + SLOT || Math.abs(p.x - box.cx) < SLOT / 2;
}

export interface LinkShape {
  id: LinkId;
  /** Runs under the sockets to each city's center, but stops at a merchant's shields. */
  path: string;
  /** Extra arm of a three-way link. */
  branch: string | null;
  /** Points along the visible stretch, for crossing checks. */
  points: Point[];
  mid: Point;
  /** Direction of travel at the middle, in degrees. */
  angle: number;
}

const SAMPLES = 160;
const toPath = (points: Point[]) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

function shapeOf(link: typeof LINKS[number]): LinkShape {
  const [from, to, third] = link.endpoints as [LocationId, LocationId, LocationId?];
  const a = BOXES[from];
  const b = BOXES[to];
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const length = Math.hypot(dx, dy);
  const bend = (BENDS[link.id] ?? 0) * 2;
  const control = { x: (a.cx + b.cx) / 2 + (dy / length) * bend, y: (a.cy + b.cy) / 2 - (dx / length) * bend };
  const route = Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const t = i / SAMPLES;
    const u = 1 - t;
    return {
      x: u * u * a.cx + 2 * u * t * control.x + t * t * b.cx,
      y: u * u * a.cy + 2 * u * t * control.y + t * t * b.cy,
    };
  });
  const points = route.filter((p) => !covered(p, from) && !covered(p, to));
  const solid = [a, b].filter((_, i) => MERCHANT_LOCATIONS.some((m) => m.id === link.endpoints[i]));
  const visible = route.filter((p) => !solid.some((box) => inside(p, box, -22)));
  const middle = Math.floor(points.length / 2);
  const mid = points[middle]!;
  const before = points[Math.max(0, middle - 4)]!;
  const after = points[Math.min(points.length - 1, middle + 4)]!;
  let angle = (Math.atan2(after.y - before.y, after.x - before.x) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle < -90) angle += 180;
  let branch: string | null = null;
  if (third) {
    const end = BOXES[third];
    branch = `M${mid.x} ${mid.y}L${end.cx} ${end.cy}`;
  }
  return { id: link.id, path: toPath(visible), branch, points, mid, angle };
}
export const LINK_SHAPES: LinkShape[] = LINKS.map(shapeOf);

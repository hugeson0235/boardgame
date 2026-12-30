import {
  CITIES, FARMS, LINKS, MERCHANT_LOCATIONS, type LinkId, type LocationId,
} from '@boardgame/game-brass-birmingham';

/** The county in its own units. Towns stand well apart on it, with open country between them. */
export const MAP_WIDTH = 1440;
export const MAP_HEIGHT = 1280;
export const MAP_CENTER = { x: 720, y: 646 };
export const WORLD_PAD_X = 830;
export const WORLD_PAD_Y = 616;

export const SLOT = 49;
/** Neighboring sockets share one iron rim. */
const GAP = 2;
export const RIBBON = 21;
/** How far a ribbon's folded tails reach past its band. */
export const TAIL = 9;

/** Centers of each city's sockets and ribbon together, following the relative positions on the printed board. */
const CENTERS: Record<LocationId, [number, number]> = {
  warrington: [250, 98], leek: [785, 88], belper: [1072, 88],
  'stoke-on-trent': [525, 212], nottingham: [1332, 150],
  derby: [1090, 335], uttoxeter: [823, 303], stone: [322, 362],
  stafford: [555, 493], 'burton-on-trent': [981, 515],
  shrewsbury: [113, 606], 'farm-north': [431, 640], cannock: [748, 651], tamworth: [1190, 670],
  coalbrookdale: [238, 799], wolverhampton: [531, 796], walsall: [817, 825], nuneaton: [1321, 836],
  dudley: [619, 959], birmingham: [1045, 941], coventry: [1302, 1024],
  kidderminster: [359, 989], 'farm-south': [129, 1084], worcester: [359, 1185],
  redditch: [879, 1126], gloucester: [646, 1193], oxford: [1152, 1187],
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
const BANDS: Partial<Record<LocationId, number>> = { 'burton-on-trent': 132, wolverhampton: 124, kidderminster: 122 };
export const MERCHANT_WIDTH = 116;
/** Trading posts are drawn 136 units wide and set down at this scale. */
export const MERCHANT_SCALE = MERCHANT_WIDTH / 136;
/** From one shield of a trading post to the next, as drawn. */
export const MERCHANT_PITCH = 64;

const grid = (count: number) => (count === 4 ? { columns: 2, rows: 2 } : { columns: count, rows: 1 });

/** The sockets with their ribbon below them. Merchants have their nameplate on top instead. */
function boxFor(id: LocationId): Box {
  const [cx, cy] = CENTERS[id];
  const slots = [...CITIES, ...FARMS].find((l) => l.id === id)?.slots.length ?? 0;
  let width = MERCHANT_WIDTH;
  let height = 108 * MERCHANT_SCALE;
  if (slots) {
    const { columns, rows } = grid(slots);
    width = Math.max(columns * SLOT + (columns - 1) * GAP, BANDS[id] ?? (slots === 1 ? 78 : 104));
    height = rows * SLOT + (rows - 1) * GAP + RIBBON;
  }
  return { x: cx - width / 2, y: cy - height / 2, width, height, cx, cy };
}
export const BOXES = Object.fromEntries(
  (Object.keys(CENTERS) as LocationId[]).map((id) => [id, boxFor(id)]),
) as Record<LocationId, Box>;

/** Top-left corner of a slot, relative to its city box. */
export function slotOffset(id: LocationId, index: number, count: number): Point {
  const { columns } = grid(count);
  const rowWidth = columns * SLOT + (columns - 1) * GAP;
  return {
    x: (BOXES[id].width - rowWidth) / 2 + (index % columns) * (SLOT + GAP),
    y: Math.floor(index / columns) * (SLOT + GAP),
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
  'burton-on-trent-stone': -46,
  'birmingham-worcester': -30,
  'belper-derby': 16,
  'cannock-walsall': -16,
  'cannock-stafford': -14,
  'cannock-farm-north': -8,
  'cannock-wolverhampton': 18,
  'coalbrookdale-shrewsbury': -16,
  'coalbrookdale-kidderminster': 18,
  'coalbrookdale-wolverhampton': -12,
  'birmingham-oxford': -20,
  'birmingham-coventry': -14,
  'birmingham-dudley': -16,
  'birmingham-tamworth': 16,
  'birmingham-walsall': 14,
  'nuneaton-tamworth': -18,
  'burton-on-trent-derby': 12,
  'burton-on-trent-tamworth': -18,
  'burton-on-trent-walsall': 24,
  'derby-nottingham': -16,
  'dudley-kidderminster': 14,
  'dudley-wolverhampton': 12,
  'gloucester-redditch': 18,
  'gloucester-worcester': 14,
  'oxford-redditch': -20,
  'stafford-stone': 16,
  'stoke-on-trent-stone': 14,
  'stoke-on-trent-warrington': 16,
  'derby-uttoxeter': 12,
  'stone-uttoxeter': -14,
  'belper-leek': -10,
  'walsall-wolverhampton': 14,
};

const inside = (p: Point, box: Box, pad = 0) =>
  p.x > box.x - pad && p.x < box.x + box.width + pad && p.y > box.y - pad && p.y < box.y + box.height + pad;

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
  const points = route.filter((p) => !inside(p, a, -2) && !inside(p, b, -2));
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

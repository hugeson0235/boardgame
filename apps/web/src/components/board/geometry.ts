import {
  CITIES, FARMS, LINKS, MERCHANT_LOCATIONS, type LinkId, type LocationId,
} from '@boardgame/game-brass-birmingham';

export const BOARD_WIDTH = 1280;
export const BOARD_HEIGHT = 960;
/** Playable area in the original coordinate system, excluding the market column. */
export const MAP_WIDTH = 1076;
export const MAP_HEIGHT = 960;
export const MAP_CENTER = { x: 540, y: 495 };
export const WORLD_PAD_X = 620;
export const WORLD_PAD_Y = 460;

export const SLOT = 58;
/** Neighboring sockets share one iron rim. */
const GAP = 2;
export const RIBBON = 30;
/** How far a ribbon's folded tails reach past its band. */
export const TAIL = 13;

/** Centers of each city's sockets and ribbon together, following the relative positions on the printed board. */
const CENTERS: Record<LocationId, [number, number]> = {
  warrington: [186, 74], leek: [586, 66], belper: [800, 66],
  'stoke-on-trent': [392, 160], nottingham: [994, 112],
  derby: [812, 250], uttoxeter: [614, 226], stone: [240, 270],
  stafford: [414, 368], 'burton-on-trent': [732, 384],
  shrewsbury: [84, 452], 'farm-north': [322, 484], cannock: [558, 486], tamworth: [888, 500],
  coalbrookdale: [176, 596], wolverhampton: [396, 594], walsall: [610, 616], nuneaton: [986, 624],
  dudley: [462, 716], birmingham: [780, 702], coventry: [972, 764],
  kidderminster: [268, 738], 'farm-south': [96, 818], worcester: [268, 884],
  redditch: [656, 846], gloucester: [482, 890], oxford: [860, 886],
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
const BANDS: Partial<Record<LocationId, number>> = { 'burton-on-trent': 132, wolverhampton: 128, kidderminster: 126 };
export const MERCHANT_WIDTH = 136;

const grid = (count: number) => (count === 4 ? { columns: 2, rows: 2 } : { columns: count, rows: 1 });

/** The sockets with their ribbon below them. Merchants have their nameplate on top instead. */
function boxFor(id: LocationId): Box {
  const [cx, cy] = CENTERS[id];
  const slots = [...CITIES, ...FARMS].find((l) => l.id === id)?.slots.length ?? 0;
  let width = MERCHANT_WIDTH;
  let height = 108;
  if (slots) {
    const { columns, rows } = grid(slots);
    width = Math.max(columns * SLOT + (columns - 1) * GAP, BANDS[id] ?? (slots === 1 ? 88 : 112));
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

/** Sideways bend in pixels, where a straight line would graze another city. */
const BENDS: Partial<Record<LinkId, number>> = {
  'burton-on-trent-stone': -34,
  'birmingham-worcester': -13,
  'belper-derby': 10,
  'cannock-walsall': -10,
  'coalbrookdale-shrewsbury': -12,
  'coalbrookdale-kidderminster': 12,
  'birmingham-oxford': -14,
  'birmingham-coventry': -10,
  'nuneaton-tamworth': -12,
  'burton-on-trent-tamworth': -12,
  'burton-on-trent-walsall': 16,
  'gloucester-redditch': 12,
  'oxford-redditch': -14,
  'stoke-on-trent-warrington': 10,
  'derby-uttoxeter': 8,
  'walsall-wolverhampton': 8,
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

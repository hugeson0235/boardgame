import {
  CITIES, FARMS, LINKS, MERCHANT_LOCATIONS, type LinkId, type LocationId,
} from '@boardgame/game-brass-birmingham';

export const BOARD_WIDTH = 1280;
export const BOARD_HEIGHT = 960;
export const SLOT = 50;
const GAP = 6;
export const BANNER = 30;

/** Box centers, following the relative positions on the printed board. */
const CENTERS: Record<LocationId, [number, number]> = {
  warrington: [200, 72], leek: [586, 66], belper: [800, 66],
  'stoke-on-trent': [392, 160], nottingham: [994, 112],
  derby: [812, 250], uttoxeter: [614, 226], stone: [240, 270],
  stafford: [414, 368], 'burton-on-trent': [732, 384],
  shrewsbury: [84, 452], 'farm-north': [322, 484], cannock: [558, 486], tamworth: [888, 500],
  coalbrookdale: [176, 596], wolverhampton: [396, 602], walsall: [610, 616], nuneaton: [986, 624],
  dudley: [458, 722], birmingham: [780, 702], coventry: [976, 764],
  kidderminster: [268, 738], 'farm-south': [96, 818], worcester: [268, 884],
  redditch: [640, 846], gloucester: [452, 896], oxford: [860, 892],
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

const WIDE_NAMES: Partial<Record<LocationId, number>> = { 'burton-on-trent': 142, wolverhampton: 142, kidderminster: 142 };

function boxFor(id: LocationId): Box {
  const [cx, cy] = CENTERS[id];
  const merchant = MERCHANT_LOCATIONS.find((m) => m.id === id);
  const slots = [...CITIES, ...FARMS].find((l) => l.id === id)?.slots.length ?? 0;
  let width: number;
  let height = BANNER + SLOT + 12;
  if (merchant) {
    width = 132;
    height = 104;
  } else if (slots === 4) {
    width = 132;
    height = BANNER + SLOT * 2 + GAP + 12;
  } else if (slots === 1) {
    width = 104;
  } else {
    width = WIDE_NAMES[id] ?? Math.max(132, slots * SLOT + (slots - 1) * GAP + 14);
  }
  return { x: cx - width / 2, y: cy - height / 2, width, height, cx, cy };
}
export const BOXES = Object.fromEntries(
  (Object.keys(CENTERS) as LocationId[]).map((id) => [id, boxFor(id)]),
) as Record<LocationId, Box>;

/** Top-left corner of a slot, relative to its city box. */
export function slotOffset(id: LocationId, index: number, count: number): Point {
  const box = BOXES[id];
  const columns = count === 4 ? 2 : count;
  const rowWidth = columns * SLOT + (columns - 1) * GAP;
  return {
    x: (box.width - rowWidth) / 2 + (index % columns) * (SLOT + GAP),
    y: BANNER + 6 + Math.floor(index / columns) * (SLOT + GAP),
  };
}

/** Sideways bend in pixels, where a straight line would graze another city. */
const BENDS: Partial<Record<LinkId, number>> = {
  'burton-on-trent-stone': -34,
  'birmingham-worcester': -5,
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
  /** The visible stretch between the two boxes. */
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
  const points = Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const t = i / SAMPLES;
    const u = 1 - t;
    return {
      x: u * u * a.cx + 2 * u * t * control.x + t * t * b.cx,
      y: u * u * a.cy + 2 * u * t * control.y + t * t * b.cy,
    };
  }).filter((p) => !inside(p, a, -2) && !inside(p, b, -2));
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
    branch = `M${mid.x} ${mid.y}L${end.x + end.width - 2} ${end.cy}`;
  }
  return { id: link.id, path: toPath(points), branch, points, mid, angle };
}
export const LINK_SHAPES: LinkShape[] = LINKS.map(shapeOf);

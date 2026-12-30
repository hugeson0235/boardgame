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
export const CENTERS: Record<LocationId, [number, number]> = {
  warrington: [98, 92], leek: [533, 59], belper: [757, 86], 'stoke-on-trent': [316, 107],
  'burton-on-trent': [726, 441], 'farm-north': [256, 513], 'farm-south': [109, 862], nottingham: [976, 160],
  derby: [849, 290], uttoxeter: [562, 229], stone: [165, 273], stafford: [326, 400], shrewsbury: [94, 472],
  cannock: [506, 477], tamworth: [873, 552], coalbrookdale: [146, 670], wolverhampton: [380, 613],
  walsall: [591, 648], nuneaton: [982, 672], dudley: [478, 765], birmingham: [779, 729], coventry: [976, 810],
  kidderminster: [280, 811], worcester: [265, 964], redditch: [664, 923], gloucester: [466, 955],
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

/** The row and column of a slot in its city's own grid, counted from zero. A slot that stands alone over a pair is centered on both columns. */
export interface SlotPlace {
  row: number;
  column: number;
  centered: boolean;
}
/** The one rule for how a city's slots stand, shared by the map and by the picker that shows the same city up close. */
export function slotPlace(id: LocationId, index: number, count: number): SlotPlace {
  let place = index;
  if (count === 3) {
    const top = topSlot(id);
    if (index === top) return { row: 0, column: 0, centered: true };
    place = index < top ? index + 2 : index + 1;
  }
  const { columns } = grid(count);
  return { row: Math.floor(place / columns), column: place % columns, centered: false };
}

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
  const { row, column, centered } = slotPlace(id, index, count);
  const rowWidth = columns * SLOT + (columns - 1) * GAP;
  return {
    x: centered ? (width - SLOT) / 2 : (width - rowWidth) / 2 + column * (SLOT + GAP),
    y: row * (SLOT + GAP),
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
  'belper-derby': 50,
  'birmingham-coventry': -5,
  'birmingham-dudley': -5,
  'birmingham-oxford': 9,
  'birmingham-tamworth': -7,
  'birmingham-walsall': -30,
  'birmingham-worcester': -11,
  'burton-on-trent-derby': -48,
  'burton-on-trent-stone': -1,
  'burton-on-trent-tamworth': -30,
  'cannock-stafford': -30,
  'cannock-farm-north': 8,
  'cannock-walsall': -6,
  'cannock-wolverhampton': 30,
  'coalbrookdale-kidderminster': 28,
  'coalbrookdale-shrewsbury': -14,
  'coalbrookdale-wolverhampton': -6,
  'derby-nottingham': -16,
  'dudley-kidderminster': -13,
  'dudley-wolverhampton': -7,
  'gloucester-redditch': 13,
  'gloucester-worcester': 6,
  'kidderminster-worcester': 5,
  'leek-stoke-on-trent': 10,
  'nuneaton-tamworth': 43,
  'oxford-redditch': -4,
  'stafford-stone': 20,
  'stoke-on-trent-stone': -17,
  'walsall-wolverhampton': 14,
  'burton-on-trent-walsall': 8,
  'belper-leek': 9,
  'birmingham-nuneaton': 9,
  'birmingham-redditch': -2,
  'burton-on-trent-cannock': 9,
  'coventry-nuneaton': -56,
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
  /** Where the link's token stands: near the middle, and as far from every town as the route allows. */
  mid: Point;
  /** Direction of travel there, in degrees. */
  angle: number;
  /** Size of the token. Only the tightest routes carry a smaller one. */
  scale: number;
}

/** The transform of anything that lies where a link's token does: the token, its marks and its masks. */
export const tokenTransform = ({ mid, angle, scale }: Pick<LinkShape, 'mid' | 'angle' | 'scale'>) =>
  `translate(${mid.x.toFixed(2)} ${mid.y.toFixed(2)}) rotate(${angle.toFixed(2)})${scale === 1 ? '' : ` scale(${scale})`}`;

/** A token is a capsule: everything within `radius` of a spine of this length. */
export const CAPSULE = { width: 64, height: 31 };
const SPINE = CAPSULE.width - CAPSULE.height;
const RADIUS = CAPSULE.height / 2;
/** The ring of a marked capsule, and two pixels of open country at the scale of the overview. */
const CLEAR = 4.2;
/** Beyond this a token stands free, and the middle of the route matters more. */
const FREE = 9;

type Rect = Pick<Box, 'x' | 'y' | 'width' | 'height'>;
const RIBBON_BAND = RIBBON - 3;
/** What a token must not touch: every socket, every ribbon with its tails, and every trading post. */
const OBSTACLES: Rect[] = [...CITIES, ...FARMS, ...MERCHANT_LOCATIONS].flatMap((place): Rect[] => {
  const box = BOXES[place.id];
  if (!('slots' in place)) return [{ x: box.x - 6 * MERCHANT_SCALE, y: box.y, width: box.width + 12 * MERCHANT_SCALE, height: box.height + 1 }];
  const sockets = place.slots.map((_, i) => {
    const at = slotOffset(place.id, i, place.slots.length);
    return { x: box.x + at.x, y: box.y + at.y, width: SLOT, height: SLOT };
  });
  const ribbon = { x: box.x - TAIL, y: box.y + box.height - RIBBON_BAND, width: box.width + 2 * TAIL, height: RIBBON_BAND + 3.5 };
  return FARMS.some((farm) => farm.id === place.id) ? sockets : [...sockets, ribbon];
});

const spineOf = (mid: Point, degrees: number, scale: number): Point[] => {
  const angle = (degrees * Math.PI) / 180;
  return Array.from({ length: 23 }, (_, i) => {
    const along = (i / 22 - 0.5) * SPINE * scale;
    return { x: mid.x + Math.cos(angle) * along, y: mid.y + Math.sin(angle) * along };
  });
};
const distance = (p: Point, r: Rect) => {
  const dx = Math.max(r.x - p.x, p.x - r.x - r.width);
  const dy = Math.max(r.y - p.y, p.y - r.y - r.height);
  return Math.max(dx, dy) <= 0 ? Math.max(dx, dy) : Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
};
type Token = Pick<LinkShape, 'mid' | 'angle' | 'scale'>;
/** The open space around a token, in map units: negative where it would lie over a town or another token. */
export function clearanceOf({ mid, angle, scale }: Token, others: readonly Token[] = []): number {
  const spine = spineOf(mid, angle, scale);
  const towns = Math.min(...spine.flatMap((p) => OBSTACLES.map((rect) => distance(p, rect))));
  const tokens = others.filter((o) => Math.hypot(o.mid.x - mid.x, o.mid.y - mid.y) < 90).flatMap((other) =>
    spineOf(other.mid, other.angle, other.scale).flatMap((q) => spine.map((p) => Math.hypot(p.x - q.x, p.y - q.y) - RADIUS * other.scale)));
  return Math.min(towns, ...tokens) - RADIUS * scale;
}

const SAMPLES = 160;
const toPath = (points: Point[]) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

/** How far from the middle of the visible stretch a token may be moved, in samples of the route. */
const REACH = 14;

function routeOf(link: typeof LINKS[number]) {
  const [from, to] = link.endpoints as [LocationId, LocationId];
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
  return { points, visible: route.filter((p) => !solid.some((box) => inside(p, box, -22))) };
}

/** Full size and nearest the middle, unless a town or a neighboring token stands in the way. */
function placeToken(points: Point[], others: readonly Token[]): Token {
  const middle = Math.floor(points.length / 2);
  const at = (i: number, scale: number): Token => {
    const before = points[Math.max(0, i - 4)]!;
    const after = points[Math.min(points.length - 1, i + 4)]!;
    let angle = (Math.atan2(after.y - before.y, after.x - before.x) * 180) / Math.PI;
    if (angle > 90) angle -= 180;
    if (angle < -90) angle += 180;
    return { mid: points[i]!, angle, scale };
  };
  let best = at(middle, 1);
  for (const scale of [1, 0.95, 0.9, 0.85]) {
    let top = -Infinity;
    let room = -Infinity;
    for (let step = 0; step <= REACH; step++) {
      for (const i of step ? [middle - step, middle + step] : [middle]) {
        if (!points[i]) continue;
        const token = at(i, scale);
        const clear = clearanceOf(token, others);
        const score = Math.min(clear, FREE) - step * 0.02;
        if (score > top) [top, room, best] = [score, clear, token];
      }
    }
    if (room >= CLEAR) break;
  }
  return best;
}

/** Worked out once, when the map is loaded. The second pass lets neighboring tokens make way for one another. */
function shapeLinks(): LinkShape[] {
  const routes = LINKS.map(routeOf);
  const tokens = routes.map(({ points }) => placeToken(points, []));
  routes.forEach(({ points }, i) => { tokens[i] = placeToken(points, tokens.filter((_, j) => j !== i)); });
  return LINKS.map((link, i) => {
    const token = tokens[i]!;
    const third = (link.endpoints as LocationId[])[2];
    // The barge or engine of a three-way link stands where its arms meet.
    const branch = third ? `M${token.mid.x} ${token.mid.y}L${BOXES[third].cx} ${BOXES[third].cy}` : null;
    return { id: link.id, path: toPath(routes[i]!.visible), branch, points: routes[i]!.points, ...token };
  });
}
export const LINK_SHAPES: LinkShape[] = shapeLinks();

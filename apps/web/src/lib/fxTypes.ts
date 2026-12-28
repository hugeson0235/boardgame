import {
  BUILD_LOCATIONS, COAL_MARKET, IRON_MARKET, MERCHANT_LOCATIONS,
  type BuildLocationId, type Industry, type LinkId, type MerchantLocationId,
} from '@boardgame/game-brass-birmingham';
import { BOXES, LINK_SHAPES, SLOT, slotOffset, type Point } from '../components/board/geometry';

type Slot = { locationId: BuildLocationId; slotIndex: number };
type Mineral = 'coal' | 'iron';

export type FxPointRef =
  | ({ kind: 'slot' } & Slot)
  | { kind: 'link'; linkId: LinkId }
  | { kind: 'merchant'; locationId: MerchantLocationId; slotIndex: number }
  | { kind: 'market'; resource: Mineral; index: number }
  | { kind: 'anchor'; name: string };

export type FxEvent = { id: string } & (
  | { kind: 'card-fly'; from: 'hand' | 'deck'; to: 'discard' | 'hand'; count: number; playerId: string }
  | ({ kind: 'tile-impact'; slotId: string; industry: Industry; color: string } & Slot)
  | ({ kind: 'tile-flip-burst'; slotId: string; vp: number; incomeAdvance: number } & Slot)
  | { kind: 'resource-fly'; resource: Mineral | 'beer'; from: FxPointRef; to: FxPointRef; count: number }
  | { kind: 'coin-fly'; from: FxPointRef; to: FxPointRef; amount: number }
  | { kind: 'float-text'; at: FxPointRef; text: string; tone: 'vp' | 'income' | 'money-gain' | 'money-loss' | 'info' }
  | { kind: 'banner'; variant: 'turn' | 'round' | 'era' | 'gameover'; title: string; subtitle?: string }
);

export type BannerEvent = Extract<FxEvent, { kind: 'banner' }>;

export function slotCenter({ locationId, slotIndex }: Slot): Point {
  const box = BOXES[locationId];
  const count = BUILD_LOCATIONS.find((location) => location.id === locationId)!.slots.length;
  const offset = slotOffset(locationId, slotIndex, count);
  return { x: box.x + offset.x + SLOT / 2, y: box.y + offset.y + SLOT / 2 };
}

/** Zero-based price slots run left-to-right in pairs, followed by the unlimited row. */
export function marketCenter(resource: Mineral, index: number): Point {
  const capacity = (resource === 'coal' ? COAL_MARKET : IRON_MARKET).prices.length;
  const y = resource === 'coal' ? 20 : 366;
  return {
    x: 1088 + (index >= capacity ? 96 : 72 + (index % 2) * 46 + 13),
    y: y + 62 + Math.floor(Math.min(index, capacity) / 2) * 32 + 16,
  };
}

export function boardPoint(ref: Exclude<FxPointRef, { kind: 'anchor' }>): Point {
  switch (ref.kind) {
    case 'slot': return slotCenter(ref);
    case 'link': return LINK_SHAPES.find((shape) => shape.id === ref.linkId)!.mid;
    case 'market': return marketCenter(ref.resource, ref.index);
    case 'merchant': {
      const box = BOXES[ref.locationId];
      const count = MERCHANT_LOCATIONS.find((location) => location.id === ref.locationId)!.slotCount;
      // BoardSvg centers a row of shields at pitch 64. The beer sits right of each shield.
      return { x: box.cx + (ref.slotIndex - (count - 1) / 2) * 64 + 22, y: box.y + 37 + 25 };
    }
  }
}

/** BoardSvg pans and zooms a group inside the root SVG's viewBox. */
export function boardMatrix(svg: SVGSVGElement | null | undefined): DOMMatrix | null {
  if (!svg) return null;
  const map = svg.querySelector<SVGGElement>(':scope > g[transform]');
  return map?.getScreenCTM() ?? svg.getScreenCTM();
}

export function projectPoint({ x, y }: Point, matrix: Pick<DOMMatrix, 'a' | 'b' | 'c' | 'd' | 'e' | 'f'>): Point {
  return { x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f };
}

export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

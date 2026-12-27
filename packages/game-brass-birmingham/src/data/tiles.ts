import { INDUSTRIES, type Era, type Industry } from './i18n.js';
import { BREWERY_BARRELS } from './markets.js';

export interface TileDefinition {
  industry: Industry;
  level: number;
  quantity: number;
  cost: number;
  coal: number;
  iron: number;
  beerToFlip: number;
  resourcesPlaced: number;
  vp: number;
  incomeAdvance: number;
  linkIcons: number;
  canalEraBuildable: boolean;
  railEraBuildable: boolean;
  developable: boolean;
}

function tile(
  industry: Industry, level: number, quantity: number, cost: number, coal: number, iron: number,
  beerToFlip: number, resourcesPlaced: number, vp: number, incomeAdvance: number, linkIcons: number,
): TileDefinition {
  return {
    industry, level, quantity, cost, coal, iron, beerToFlip, resourcesPlaced, vp, incomeAdvance, linkIcons,
    canalEraBuildable: !(industry === 'pottery' && level === 5 || industry === 'brewery' && level === 4),
    railEraBuildable: level > 1 || industry === 'pottery',
    developable: industry !== 'pottery' || (level !== 1 && level !== 3),
  };
}

// Section 3.4 columns: level, quantity, £, coal, iron, beer, supply, VP, income, links.
export const TILE_DEFINITIONS = [
  tile('cotton', 1, 3, 12, 0, 0, 1, 0, 5, 5, 1),
  tile('cotton', 2, 2, 14, 1, 0, 1, 0, 5, 4, 2),
  tile('cotton', 3, 3, 16, 1, 1, 1, 0, 9, 3, 1),
  tile('cotton', 4, 3, 18, 1, 1, 1, 0, 12, 2, 1),

  tile('manufacturer', 1, 1, 8, 1, 0, 1, 0, 3, 5, 2),
  tile('manufacturer', 2, 2, 10, 0, 1, 1, 0, 5, 1, 1),
  tile('manufacturer', 3, 1, 12, 2, 0, 0, 0, 4, 4, 0),
  tile('manufacturer', 4, 1, 8, 0, 1, 1, 0, 3, 6, 1),
  tile('manufacturer', 5, 2, 16, 1, 0, 2, 0, 8, 2, 2),
  tile('manufacturer', 6, 1, 20, 0, 0, 1, 0, 7, 6, 1),
  tile('manufacturer', 7, 1, 16, 1, 1, 0, 0, 9, 4, 0),
  tile('manufacturer', 8, 2, 20, 0, 2, 1, 0, 11, 1, 1),

  tile('pottery', 1, 1, 17, 0, 1, 1, 0, 10, 5, 1),
  tile('pottery', 2, 1, 0, 1, 0, 1, 0, 1, 1, 1),
  tile('pottery', 3, 1, 22, 2, 0, 2, 0, 11, 5, 1),
  tile('pottery', 4, 1, 0, 1, 0, 1, 0, 1, 1, 1),
  tile('pottery', 5, 1, 24, 2, 0, 2, 0, 20, 5, 1),

  tile('coal', 1, 1, 5, 0, 0, 0, 2, 1, 4, 2),
  tile('coal', 2, 2, 7, 0, 0, 0, 3, 2, 7, 1),
  tile('coal', 3, 2, 8, 0, 1, 0, 4, 3, 6, 1),
  tile('coal', 4, 2, 10, 0, 1, 0, 5, 4, 5, 1),

  tile('iron', 1, 1, 5, 1, 0, 0, 4, 3, 3, 1),
  tile('iron', 2, 1, 7, 1, 0, 0, 4, 5, 3, 1),
  tile('iron', 3, 1, 9, 1, 0, 0, 5, 7, 2, 1),
  tile('iron', 4, 1, 12, 1, 0, 0, 6, 9, 1, 1),

  tile('brewery', 1, 2, 5, 0, 1, 0, 1, 4, 4, 2),
  tile('brewery', 2, 2, 7, 0, 1, 0, 1, 5, 5, 2),
  tile('brewery', 3, 2, 9, 0, 1, 0, 1, 7, 5, 2),
  tile('brewery', 4, 1, 9, 0, 1, 0, 2, 10, 5, 2),
];

export function tileDefinition(industry: Industry, level: number): TileDefinition {
  const def = TILE_DEFINITIONS.find(t => t.industry === industry && t.level === level);
  if (!def) throw new RangeError('Invalid industry or tile level');
  return def;
}
export function resourcesPlaced(def: TileDefinition, era: Era): number {
  return def.industry === 'brewery' ? BREWERY_BARRELS[era] : def.resourcesPlaced;
}

export type PlayerMat = Record<Industry, number[]>;
/** Each stack is an ordered list of remaining levels, lowest first. */
export function createPlayerMat(): PlayerMat {
  return Object.fromEntries(INDUSTRIES.map(i => [i,
    TILE_DEFINITIONS.filter(t => t.industry === i).flatMap(t => Array<number>(t.quantity).fill(t.level)),
  ])) as PlayerMat;
}

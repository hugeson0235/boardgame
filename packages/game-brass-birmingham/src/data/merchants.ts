import type { PlayerCount } from './i18n.js';

export type Goods = 'cotton' | 'manufacturer' | 'pottery';
export type MerchantType = Goods | 'any' | 'blank';

function pool(minPlayers: PlayerCount, ...types: MerchantType[]) {
  return types.map(type => ({ type, minPlayers }));
}

export const MERCHANT_TILES = [
  ...pool(2, 'any', 'cotton', 'manufacturer', 'blank', 'blank'),
  ...pool(3, 'pottery', 'blank'),
  ...pool(4, 'cotton', 'manufacturer'),
];

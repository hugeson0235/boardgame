export const COAL_MARKET = {
  prices: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7],
  initial: 13, fallback: 8,
};
export const IRON_MARKET = {
  prices: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5],
  initial: 8, fallback: 6,
};
export const BREWERY_BARRELS = { canal: 1, rail: 2 };

export type Market = typeof COAL_MARKET;

// Occupied slots are always a suffix. The highest vacant slot is one before it.
export function buyPrice(market: Market, count: number): number {
  return market.prices[market.prices.length - count] ?? market.fallback;
}
export function sellPrice(market: Market, count: number): number {
  return market.prices[market.prices.length - count - 1] ?? 0;
}

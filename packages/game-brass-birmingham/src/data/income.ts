export const INCOME_TRACK = Array.from({ length: 100 }, (_, i) => {
  if (i <= 10) return i - 10;
  if (i <= 30) return Math.ceil((i - 10) / 2);
  if (i <= 60) return 10 + Math.ceil((i - 30) / 3);
  return 20 + Math.ceil((i - 60) / 4);
});

export function incomeLevel(space: number): number {
  const level = INCOME_TRACK[space];
  if (level === undefined) throw new RangeError('Income space must be in 0..99');
  return level;
}

export function advanceIncomeSpace(space: number, amount: number): number {
  return Math.max(0, Math.min(99, space + amount));
}

/** Returns null if a £30 loan would go below level -10. */
export function loanBacktrack(space: number): number | null {
  const target = incomeLevel(space) - 3;
  return target < -10 ? null : INCOME_TRACK.lastIndexOf(target);
}

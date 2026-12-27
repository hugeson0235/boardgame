import { MERCHANT_LOCATIONS } from '../data/board.js';
import { INDUSTRIES, type Industry } from '../data/i18n.js';
import { advanceIncomeSpace } from '../data/income.js';
import { tileDefinition } from '../data/tiles.js';
import { areConnected } from './network.js';
import { checkSources, consumeBeer, flipTile } from './resources.js';
import { canDevelop, check, developTile, RuleError, type Turn } from './rules.js';
import type { Sale, MerchantSpace } from './types.js';

function awardBonus(turn: Turn, merchant: MerchantSpace, industry?: Industry): boolean {
  const { player } = turn;
  const bonus = MERCHANT_LOCATIONS.find(m => m.id === merchant.locationId)!.bonus;
  turn.events.push({ type: 'merchant_bonus', payload: { merchantId: merchant.id, playerId: player.id } });
  switch (bonus.type) {
    case 'vp':
      player.vp += bonus.amount;
      player.breakdown.merchant += bonus.amount;
      break;
    case 'money':
      player.money += bonus.amount;
      break;
    case 'income':
      player.incomeSpace = advanceIncomeSpace(player.incomeSpace, bonus.amount);
      break;
    case 'develop':
      if (industry === undefined) return true;
      developTile(player, industry);
  }
  return false;
}

function sellOne(turn: Turn, sale: Sale): boolean {
  const { state, player } = turn;
  const { tileId, merchantId, beerSources, gloucesterDevelopIndustry } = sale;
  const tile = state.boardTiles.find(t => t.id === tileId);
  check(tile && tile.ownerId === player.id && !tile.flipped &&
    (tile.industry === 'cotton' || tile.industry === 'manufacturer' || tile.industry === 'pottery'),
    'SELL_TILE', 'Choose your own unsold goods');
  const merchant = state.merchants.find(m => m.id === merchantId);
  check(merchant && (merchant.type === 'any' || merchant.type === tile.industry) &&
    areConnected(state, tile.locationId, merchant.locationId), 'MERCHANT', 'A connected matching merchant is required');
  const required = tileDefinition(tile.industry, tile.level).beerToFlip;
  checkSources(beerSources, required);
  let usedMerchant = false;
  for (let i = 0; i < required; i++) {
    if (consumeBeer(turn, tile.locationId, beerSources?.[i], merchant)) usedMerchant = true;
  }
  check(gloucesterDevelopIndustry === undefined || (usedMerchant && merchant.locationId === 'gloucester'),
    'GLOUCESTER', 'Free Develop requires Gloucester beer');
  flipTile(turn, tile);
  return usedMerchant && awardBonus(turn, merchant, gloucesterDevelopIndustry);
}

export function resolveDevelop(turn: Turn, industry: Industry | null): void {
  const { state, player } = turn;
  const decision = state.pendingDecision;
  check(decision?.type === 'gloucester-develop', 'GLOUCESTER', 'No free Develop pending');
  if (industry === null) {
    check(!INDUSTRIES.some(i => canDevelop(player, i)), 'DEVELOP_REQUIRED', 'Choose a developable industry');
  } else {
    developTile(player, industry);
  }
  state.pendingDecision = null;
  if (decision.remainingSales.length) sell(turn, decision.remainingSales);
}

// A pause must never commit a partial sale chain whose tail is impossible.
// Try the free choices on throwaway snapshots, including a possible second
// Gloucester bonus. The selected choice will be rechecked when submitted.
function verifyContinuation(turn: Turn): void {
  const choices: (Industry | null)[] = INDUSTRIES.filter(i => canDevelop(turn.player, i));
  if (!choices.length) choices.push(null);
  for (const [i, choice] of choices.entries()) {
    try {
      const probe = structuredClone(turn);
      resolveDevelop(probe, choice);
      if (turn.preview) {
        turn.state = probe.state;
        turn.choices = probe.choices;
        turn.player = probe.player;
      }
      return;
    } catch (e) {
      if (!(e instanceof RuleError) || i === choices.length - 1) throw e;
    }
  }
}

export function sell(turn: Turn, sales: Sale[]): void {
  for (const [index, sale] of sales.entries()) {
    if (!sellOne(turn, sale)) continue;
    const remainingSales = sales.slice(index + 1);
    turn.state.pendingDecision = {
      type: 'gloucester-develop', playerId: turn.player.id, remainingSales,
    };
    if (remainingSales.length) verifyContinuation(turn);
    turn.events.push({ type: 'gloucester_develop', payload: { playerId: turn.player.id } });
    return;
  }
}

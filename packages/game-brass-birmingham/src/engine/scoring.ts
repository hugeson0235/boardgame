import { createPrng, type GameResultEntry } from '@boardgame/platform-core';
import { LINK_BY_ID, MERCHANT_LOCATIONS, type LinkId } from '../data/board.js';
import type { PlayerCount } from '../data/i18n.js';
import { incomeLevel } from '../data/income.js';
import { tileDefinition } from '../data/tiles.js';
import { check, playerById, type Turn } from './rules.js';
import { HAND_SIZE, ROUNDS_PER_ERA } from './setup.js';
import type { BrassState, BrassPlayer, ScoreBreakdown } from './types.js';

export function scoreLink(state: BrassState, id: LinkId): number {
  const ends = LINK_BY_ID[id].endpoints;
  const icons = MERCHANT_LOCATIONS.reduce((sum, m) => sum + (ends.includes(m.id) ? m.linkIcons : 0), 0);
  return state.boardTiles.reduce((sum, t) => sum +
    (t.flipped && ends.includes(t.locationId) ? tileDefinition(t.industry, t.level).linkIcons : 0), icons);
}

function addScore(player: BrassPlayer, key: keyof ScoreBreakdown, amount: number): void {
  player.vp += amount;
  player.breakdown[key] += amount;
}

function scoreEra(state: BrassState): void {
  const canal = state.era === 'canal';
  for (const link of state.links) {
    addScore(playerById(state, link.ownerId), canal ? 'canalLinks' : 'railLinks', scoreLink(state, link.id));
  }
  if (canal) state.links = [];
  for (const tile of state.boardTiles) {
    if (!tile.flipped) continue;
    const player = playerById(state, tile.ownerId);
    const points = tileDefinition(tile.industry, tile.level).vp;
    addScore(player, canal ? 'canalIndustries' : 'railIndustries', points);
    if (state.variant === 'introductory' && tile.level >= 2) addScore(player, 'introductoryIndustries', points);
  }
  if (state.variant === 'introductory') {
    for (const player of state.players) {
      addScore(player, 'introductoryCash', Math.min(15, Math.floor(player.money / 4)));
      addScore(player, 'introductoryIncome', incomeLevel(player.incomeSpace));
    }
  }
}

function refill(state: BrassState, player: BrassPlayer): void {
  player.hand.push(...state.drawDeck.splice(0, Math.max(0, HAND_SIZE - player.hand.length)));
}

/** Also accepts an unfinished Canal snapshot for a sandbox jump. */
export function startRail(state: BrassState): void {
  state.era = 'rail';
  state.round = 1;
  state.actionsRemaining = 2;
  state.currentPlayerIndex = 0;
  state.pendingDecision = null;
  state.links = [];
  state.boardTiles = state.boardTiles.filter(t => t.level > 1);
  for (const m of state.merchants) m.beer = m.type === 'blank' ? 0 : 1;
  for (const p of state.players) {
    p.spent = 0;
    for (const d of p.discardPile) {
      d.isFaceDown = false;
      state.drawDeck.push(d.card);
    }
    p.discardPile = [];
    // Only a mid-era sandbox jump can have cards still in hand.
    for (const card of p.hand) {
      if (card.type === 'wild-location') state.wildLocationDeck.push(card);
      else if (card.type === 'wild-industry') state.wildIndustryDeck.push(card);
      else state.drawDeck.push(card);
    }
    p.hand = [];
  }
  state.drawDeck = createPrng(state.seed + ':rail').shuffle(state.drawDeck);
  for (const p of state.players) refill(state, p);
}

function lastRound(state: BrassState): boolean {
  return state.round >= ROUNDS_PER_ERA[state.players.length as PlayerCount] ||
    (!state.drawDeck.length && state.players.every(p => !p.hand.length));
}
function lastEra(state: BrassState): boolean {
  return state.era === 'rail' || state.variant === 'introductory';
}

function finishRound(turn: Turn): void {
  const { state, events } = turn;
  events.push({ type: 'round_ended', payload: { era: state.era, round: state.round } });
  if (!lastRound(state)) {
    state.round++;
    state.currentPlayerIndex = 0;
    state.actionsRemaining = 2;
    return;
  }
  scoreEra(state);
  events.push({ type: 'era_scored', payload: { era: state.era } });
  if (lastEra(state)) {
    state.gameOver = true;
    state.actionsRemaining = 0;
    events.push({ type: 'game_over' });
  } else {
    startRail(state);
    events.push({ type: 'rail_started' });
  }
}

// Players before the cursor have already settled. A shortfall pauses *before*
// any money is debited from the debtor. Resume at that same index after a sale.
function settleIncome(turn: Turn, start: number): void {
  const { state, events } = turn;
  for (let i = start; i < state.turnOrder.length; i++) {
    const p = playerById(state, state.turnOrder[i]!);
    const income = incomeLevel(p.incomeSpace);
    if (p.money + income < 0) {
      if (state.boardTiles.some(t => t.ownerId === p.id)) {
        state.currentPlayerIndex = i;
        state.pendingDecision = { type: 'shortfall', playerId: p.id, amountOwed: -income };
        events.push({ type: 'shortfall', payload: { playerId: p.id, amountOwed: -income } });
        return;
      }
      addScore(p, 'shortfall', -Math.min(p.vp, -(p.money + income)));
      p.money = 0;
    } else {
      p.money += income;
    }
  }
  finishRound(turn);
}

export function sellShortfallTile(turn: Turn, tileId: string): void {
  const { state, player } = turn;
  const decision = state.pendingDecision;
  check(decision?.type === 'shortfall' && player.money < decision.amountOwed,
    'SHORTFALL', 'No unpaid shortfall');
  const tile = state.boardTiles.find(t => t.id === tileId && t.ownerId === player.id);
  check(tile, 'SHORTFALL_TILE', 'Choose one of your own tiles');
  state.boardTiles.splice(state.boardTiles.indexOf(tile), 1);
  player.money += Math.floor(tileDefinition(tile.industry, tile.level).cost / 2);
  state.pendingDecision = null;
  settleIncome(turn, state.currentPlayerIndex);
}

export function finishAction(turn: Turn): void {
  const { player, state } = turn;
  state.actionsRemaining--;
  if (state.actionsRemaining > 0 && player.hand.length) return;
  refill(state, player);
  state.currentPlayerIndex++;
  if (state.currentPlayerIndex < state.turnOrder.length) {
    state.actionsRemaining = state.era === 'canal' && state.round === 1 ? 1 : 2;
    return;
  }

  // Stable sort preserves the previous order for every equal-spend group.
  state.turnOrder.sort((a, b) => playerById(state, a).spent - playerById(state, b).spent);
  for (const p of state.players) p.spent = 0;
  state.currentPlayerIndex = 0;
  state.actionsRemaining = 0;
  if (lastRound(state) && lastEra(state)) finishRound(turn);
  else settleIncome(turn, 0);
}

export function getResults(state: BrassState): GameResultEntry[] {
  const results = state.players.map(p => ({
    playerId: p.id, score: p.vp, rank: 0, tiebreakers: [incomeLevel(p.incomeSpace), p.money],
    breakdown: { ...p.breakdown },
  }));
  const compare = (a: GameResultEntry, b: GameResultEntry) =>
    b.score - a.score || b.tiebreakers[0]! - a.tiebreakers[0]! || b.tiebreakers[1]! - a.tiebreakers[1]!;
  results.sort(compare);
  results.forEach((result, i) => {
    const prev = results[i - 1];
    result.rank = prev && compare(prev, result) === 0 ? prev.rank : i + 1;
  });
  return results;
}

import type { ActionApplyResult, ValidationResult } from '@boardgame/platform-core';
import type { Card } from '../data/cards.js';
import { incomeLevel, loanBacktrack } from '../data/income.js';
import { build, network } from './construction.js';
import { checkSources, consumeMineral } from './resources.js';
import { check, developTile, getCurrentPlayerIds, playerById, RuleError, type Turn } from './rules.js';
import { resolveDevelop, sell } from './sales.js';
import { finishAction, sellShortfallTile } from './scoring.js';
import type { ActionPreview, BrassAction, BrassState, Sale } from './types.js';

function discard(turn: Turn, id: string): Card {
  const { player, state } = turn;
  const index = player.hand.findIndex(c => c.id === id);
  check(index >= 0, 'CARD', 'Card is not in your hand');
  const card = player.hand.splice(index, 1)[0]!;
  if (card.type === 'wild-location') state.wildLocationDeck.push(card);
  else if (card.type === 'wild-industry') state.wildIndustryDeck.push(card);
  else player.discardPile.push({ card, isFaceDown: false });
  return card;
}

function scout(turn: Turn, ids: string[]): void {
  const { state, player } = turn;
  check(Array.isArray(ids) && ids.length === 3 && player.hand.length >= 3,
    'SCOUT_CARDS', 'Scout requires three cards');
  check(!player.hand.some(c => c.type === 'wild-location' || c.type === 'wild-industry'),
    'SCOUT_WILD', 'Cannot scout with a Wild in hand');
  check(state.wildLocationDeck.length && state.wildIndustryDeck.length, 'WILD_EMPTY', 'A Wild stack is empty');
  for (const id of ids) discard(turn, id);
  player.hand.push(state.wildLocationDeck.pop()!, state.wildIndustryDeck.pop()!);
}

// Only these fields can survive across action boundaries in a pending sale.
function copySales(sales: Sale[], limit: number): Sale[] {
  check(Array.isArray(sales) && sales.length > 0 && sales.length <= limit, 'SALES', 'Invalid sale count');
  return Array.from(sales, sale => {
    check(sale && typeof sale === 'object', 'SALE', 'Expected a sale');
    const { tileId, merchantId, beerSources, gloucesterDevelopIndustry } = sale;
    checkSources(beerSources, 2);
    return {
      tileId, merchantId,
      ...(beerSources !== undefined ? { beerSources: [...beerSources] } : {}),
      ...(gloucesterDevelopIndustry !== undefined ? { gloucesterDevelopIndustry } : {}),
    };
  });
}

/** Run the same rule transaction for validation, application and previews. */
function execute(state: BrassState, playerId: string, action: BrassAction, preview: boolean): Turn {
  check(!state.gameOver, 'GAME_OVER', 'Game already finished');
  check(getCurrentPlayerIds(state)[0] === playerId, 'NOT_YOUR_TURN', 'Not your turn');
  check(action && typeof action === 'object', 'ACTION', 'Invalid action');
  const draft = structuredClone(state);
  const player = playerById(draft, playerId);
  const turn: Turn = { state: draft, player, events: [], choices: [], preview };
  const pending = draft.pendingDecision;
  if (pending) {
    check(pending.type === 'shortfall' ? action.type === 'sell_shortfall_tile' : action.type === 'gloucester_develop',
      'PENDING', 'Resolve the pending decision first');
  } else {
    check(action.type !== 'sell_shortfall_tile' && action.type !== 'gloucester_develop',
      'NO_DECISION', 'No decision is pending');
  }
  turn.events.push({ type: 'action', payload: { playerId, action: action.type } });
  switch (action.type) {
    case 'sell_shortfall_tile':
      sellShortfallTile(turn, action.tileId);
      return turn;
    case 'gloucester_develop':
      resolveDevelop(turn, action.industry);
      break;
    case 'scout':
      scout(turn, action.cardIds);
      break;
    case 'pass':
      discard(turn, action.cardId);
      break;
    case 'loan': {
      discard(turn, action.cardId);
      const target = loanBacktrack(player.incomeSpace);
      check(target !== null, 'LOAN_LIMIT', 'Loan would drop income below -10');
      player.incomeSpace = target;
      player.money += 30;
      break;
    }
    case 'build':
      build(turn, action, discard(turn, action.cardId));
      break;
    case 'network':
      discard(turn, action.cardId);
      network(turn, action);
      break;
    case 'develop': {
      discard(turn, action.cardId);
      const { industries, ironSources } = action;
      check(Array.isArray(industries) && industries.length >= 1 && industries.length <= 2,
        'DEVELOP_COUNT', 'Develop one or two tiles');
      checkSources(ironSources, industries.length);
      for (const [i, industry] of industries.entries()) {
        developTile(player, industry);
        consumeMineral(turn, 'iron', [], ironSources?.[i]);
      }
      break;
    }
    case 'sell':
      discard(turn, action.cardId);
      sell(turn, copySales(action.sales, draft.boardTiles.length));
      break;
    default: throw new RuleError('ACTION', 'Unknown action');
  }
  if (!preview && !draft.pendingDecision) finishAction(turn);
  return turn;
}

export function validateAction(state: BrassState, playerId: string, action: BrassAction): ValidationResult {
  try {
    execute(state, playerId, action, false);
    return { ok: true };
  } catch (e) {
    if (!(e instanceof RuleError)) throw e;
    return { ok: false, code: e.code, message: e.message };
  }
}

export function applyAction(state: BrassState, playerId: string, action: BrassAction): ActionApplyResult<BrassState> {
  const { state: next, events } = execute(state, playerId, action, false);
  return { state: next, events };
}

/**
 * Preview an action before end-of-turn effects. For an unspecified tie, try
 * the first source and expose all alternatives. Submit explicit choices to play.
 */
export function previewAction(state: BrassState, playerId: string, action: BrassAction): ActionPreview | null {
  try {
    const { player, choices } = execute(state, playerId, action, true);
    const before = playerById(state, playerId);
    return {
      cost: player.spent - before.spent,
      moneyDelta: player.money - before.money,
      vpDelta: player.vp - before.vp,
      incomeSpaceDelta: player.incomeSpace - before.incomeSpace,
      incomeLevelAfter: incomeLevel(player.incomeSpace),
      resourceChoices: choices,
    };
  } catch (e) {
    if (!(e instanceof RuleError)) throw e;
    return null;
  }
}

import {
  previewAction,
  tileDefinition,
  type ActionPreview,
  type BrassAction,
  type BrassState,
  type BuildLocationId,
  type Industry,
  type LinkId,
  type ResourceChoice,
} from '@boardgame/game-brass-birmingham';

export type ActionKind = 'build' | 'network' | 'develop' | 'sell' | 'loan' | 'scout' | 'pass';
export const ACTION_KINDS: ActionKind[] = ['build', 'network', 'develop', 'sell', 'loan', 'scout', 'pass'];

export interface BuildTarget {
  locationId: BuildLocationId;
  slotIndex: number;
  industry: Industry;
}
export interface SaleTarget {
  tileId: string;
  merchantId: string;
}
/** What the player has put together so far. Nothing here has been submitted. */
export interface Draft {
  kind: ActionKind | null;
  cardId: string | null;
  build: BuildTarget | null;
  linkIds: LinkId[];
  industries: Industry[];
  sales: SaleTarget[];
  scoutIds: string[];
  /** The player's answers, in order, to choices that had more than one legal source. */
  picks: string[];
}
export const EMPTY_DRAFT: Draft = {
  kind: null, cardId: null, build: null, linkIds: [], industries: [], sales: [], scoutIds: [], picks: [],
};

export interface Resolution {
  /** Complete and ready to submit, or null while something is missing. */
  action: BrassAction | null;
  /** The same action before a card is chosen, with the sources settled so far. */
  proposal: BrassAction | null;
  preview: ActionPreview | null;
  /** The next resource unit with several legal sources and no answer yet. */
  unresolved: ResourceChoice | null;
  hasTarget: boolean;
}

interface Used {
  resource: ResourceChoice['resource'];
  source: string;
}

function toAction(state: BrassState, draft: Draft, cardId: string, used: Used[]): BrassAction | null {
  const of = (resource: Used['resource']) => {
    const sources = used.filter((u) => u.resource === resource).map((u) => u.source);
    return sources.length ? sources : undefined;
  };
  switch (draft.kind) {
    case 'build':
      return draft.build && { type: 'build', cardId, ...draft.build, coalSources: of('coal'), ironSources: of('iron') };
    case 'network':
      return draft.linkIds.length
        ? { type: 'network', cardId, linkIds: draft.linkIds, coalSources: of('coal'), beerSources: of('beer') }
        : null;
    case 'develop':
      return draft.industries.length
        ? { type: 'develop', cardId, industries: draft.industries, ironSources: of('iron') }
        : null;
    case 'sell': {
      if (!draft.sales.length) return null;
      const beer = of('beer') ?? [];
      const sales = draft.sales.map((sale) => {
        const tile = state.boardTiles.find((t) => t.id === sale.tileId);
        const sources = beer.splice(0, tile ? tileDefinition(tile.industry, tile.level).beerToFlip : 0);
        return { ...sale, ...(sources.length ? { beerSources: sources } : {}) };
      });
      return { type: 'sell', cardId, sales };
    }
    case 'scout':
      return draft.scoutIds.length === 3 ? { type: 'scout', cardIds: draft.scoutIds } : null;
    case 'loan':
    case 'pass':
      return { type: draft.kind, cardId };
    case null:
      return null;
  }
}

/**
 * Settles resource sources one unit at a time. A unit with one legal source is filled in silently;
 * otherwise the next entry of `picks` answers it. The engine re-evaluates after each unit, because
 * taking a cube can empty a mine and change what the next unit may use.
 */
export function resolveDraft(state: BrassState, playerId: string, draft: Draft): Resolution {
  const none: Resolution = { action: null, proposal: null, preview: null, unresolved: null, hasTarget: false };
  const hand = state.players.find((p) => p.id === playerId)?.hand ?? [];
  // Costs do not depend on the discarded card, so they can be shown before one is chosen.
  const cardId = draft.cardId ?? hand[0]?.id;
  if (!cardId) return none;
  const used: Used[] = [];
  let nextPick = 0;
  for (;;) {
    const action = toAction(state, draft, cardId, used);
    if (!action) return none;
    const preview = previewAction(state, playerId, action);
    if (!preview) return { ...none, hasTarget: true };
    const choice = preview.resourceChoices[used.length];
    if (!choice) {
      const hasCard = draft.kind === 'scout' || draft.cardId !== null;
      return { action: hasCard ? action : null, proposal: action, preview, unresolved: null, hasTarget: true };
    }
    const source = choice.sources.length === 1 ? choice.sources[0] : draft.picks[nextPick++];
    if (source === undefined || !choice.sources.includes(source)) {
      return { action: null, proposal: action, preview, unresolved: choice, hasTarget: true };
    }
    used.push({ resource: choice.resource, source });
  }
}

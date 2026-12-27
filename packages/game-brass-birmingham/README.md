# @boardgame/game-brass-birmingham

The package exports `brassBirminghamGame` for the platform registry and front-end helpers for the board, card picker and sandbox. It uses the supplied [data specification](../../docs/superpowers/specs/2026-12-28-boardgame-platform-brass-birmingham-design.md#3-canonical-brass-birmingham-data-specification-100-verified). Section 3.6 lists the colors and figures independently. The character table pairs consecutive figures in the listed color order.

## Server integration

Build `@boardgame/platform-core` first in a fresh workspace. The root build already does this.

```ts
import { brassBirminghamGame as game } from '@boardgame/game-brass-birmingham';

const state = game.createInitialState({
  variant: 'standard',
  players: [
    { id: 'a', displayName: 'A', color: 'red' },
    { id: 'b', displayName: 'B', color: 'yellow' },
  ],
}, 'private-match-seed');

const [id] = game.getCurrentPlayerIds(state);
if (id) {
  const view = game.projectState(state, { kind: 'player', playerId: id });
  const hints = game.getLegalHints(state, id);
  const card = view.players.find(p => p.id === id)?.hand?.[0];
  if (card && hints.actions.includes('pass')) {
    const action = { type: 'pass', cardId: card.id } as const;
    if (game.validateAction(state, id, action).ok) {
      const { state: next, events } = game.applyAction(state, id, action);
    }
  }
}
```

Use the authenticated seat for validation, and append the submitted action to the private replay log on success. Invalid actions return a code from `validateAction` and throw `RuleError` from `applyAction`. Both leave the original state intact.

Project per connection. Spectators get `{ kind: 'spectator' }`. Send hints only to the acting player because builds contain hand card IDs. Keep the seed, full replay, initial snapshot and sandbox projection private during live play. The public view contains `drawDeckCount`, `wildLocationCount`, `wildIndustryCount`, per-player `handCount` and `discardCount`. A hidden discard is just `{ isFaceDown: true }`.

## Board and actions

- The [action types](src/engine/types.ts) describe the JSON shapes. Slots are zero-based. Board tiles and merchant spaces use `locationId:slotIndex` as their ID. Link IDs come from `LINKS`, including the single `kidderminster-worcester` link with three endpoints.
- Player mats hold arrays of remaining levels, lowest first. `tileDefinition(industry, level)` returns printed costs and scores. Use `resourcesPlaced(def, era)` for starting barrels. Markets store occupied counts, with the cheapest vacant slots on the left.
- Normal actions spend `cardId`. Scout supplies all three IDs in `cardIds`. Network takes ordered `linkIds`. Sell takes ordered `sales` with a `tileId`, a specific `merchantId` and optional `beerSources` and `gloucesterDevelopIndustry` per sale.
- `getLegalHints` includes builds per card, indices into `LINKS` for legal first links, ordered network options, developments, and one sale option per reachable eligible buyer. `previewAction` accepts a proposed action and returns immediate changes before turn settlement, or `null` if the proposal fails. A preview uses the first available source for an unresolved choice. Its `resourceChoices` list shows the alternatives in consumption order. Supply `coalSources`, `ironSources` and `beerSources` as ordered ID arrays, one ID per unit. Use `market` for market cubes. Recompute after each choice. Actual ambiguous actions fail with `CHOOSE_SOURCE`.
- Always read `getCurrentPlayerIds` after applying an action. While a decision is pending, only the designated seat can respond. Use `{ type: 'gloucester_develop', industry }` with `null` only when `canSkipDevelop` is true, or `{ type: 'sell_shortfall_tile', tileId }` until the debt is settled. Neither response costs another card. Store responses in the replay log like any other action.
- Use all results with `rank === 1` for winners. Scores include a breakdown, and tiebreakers store income level then remaining money.

## Sandbox

`applySandboxPatch(state, patch)` accepts a single [edit or batch](src/engine/sandbox.ts) and returns a detached state. A Rail jump cleans up and deals without awarding Canal points. Piece edits bypass action costs and income. Edit the mat separately when needed. Hand edits take card IDs and exchange cards already held elsewhere with spare main cards. Sandbox states can include custom components outside the normal player-count pool.

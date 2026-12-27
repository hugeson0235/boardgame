import { describe, expect, it } from 'vitest';
import {
  branchSandboxAt, createReplayDocument, exportReplayJson, importReplayJson, reconstructAt, type LoggedAction,
} from '@boardgame/platform-core';
import {
  applyAction, brassBirminghamGame, createInitialState, getCurrentPlayerIds, getLegalHints, getResults,
  projectState, type BrassAction, type BrassSetupConfig, type BrassState,
} from '../src/index.js';
import { card, config, current, fixture, links, merchant, tile } from './helpers.js';

describe('viewer boundaries', () => {
  it.each([2, 3, 4])('projects only public information and the viewing seat’s own hand at %iP', n => {
    const initial = createInitialState(config(n), 'secret-shuffle-seed');
    const discard = card(initial);
    const { state, events } = applyAction(initial, current(initial).id, { type: 'pass', cardId: discard });
    for (const id of [...state.turnOrder, 'unknown', null]) {
      const view = projectState(state, id === null ? { kind: 'spectator' } : { kind: 'player', playerId: id });
      const raw = JSON.stringify([view, events]);
      expect(raw).not.toContain(state.seed);
      expect(view).not.toHaveProperty('drawDeck');
      expect(view).not.toHaveProperty('seed');
      expect(view.drawDeckCount).toBe(state.drawDeck.length);
      expect(raw).toContain(discard);
      for (const secret of state.drawDeck) expect(raw).not.toContain(secret.id);
      for (const p of state.players) {
        const shown = view.players.find(x => x.id === p.id)!;
        expect(shown.handCount).toBe(p.hand.length);
        expect(shown.discardCount).toBe(p.discardPile.length);
        expect(shown.discardPile[0]).toEqual({ isFaceDown: true });
        expect(raw).not.toContain(p.discardPile[0]!.card.id);
        if (p.id === id) expect(shown.hand).toEqual(p.hand);
        else {
          expect(shown).not.toHaveProperty('hand');
          for (const secret of p.hand) expect(raw).not.toContain(secret.id);
        }
      }
    }
  });

  it('conceals Wild identities, and does not retain sensitive options or arbitrary seat properties', () => {
    const c = config();
    Object.assign(c.players[0]!, { extra: 'private-extra' });
    c.options = { private: 'private-extra' };
    const s = createInitialState(c, 'deal');
    const p = current(s);
    const { state } = applyAction(s, p.id, { type: 'scout', cardIds: p.hand.slice(0, 3).map(c => c.id) });
    const view = projectState(state, { kind: 'spectator' });
    expect(view.wildIndustryCount).toBe(3);
    expect(view.wildLocationCount).toBe(3);
    expect(JSON.stringify(view)).not.toMatch(/wild-(industry|location)-|private-extra/);
  });

  it('returns a detached full snapshot only for sandbox and no mutable aliases in public projections', () => {
    const s = fixture();
    const sandbox = projectState(s, { kind: 'sandbox' });
    expect(sandbox).toEqual(s);
    sandbox.drawDeck.pop();
    expect(sandbox.drawDeck).not.toEqual(s.drawDeck);
    const publicView = projectState(s, { kind: 'player', playerId: 'p1' });
    publicView.players[0]!.hand!.pop();
    publicView.players[1]!.mat.coal.shift();
    expect(s.players[0]!.hand).toHaveLength(8);
    expect(s.players[1]!.mat.coal[0]).toBe(1);
  });

  it('keeps queued sales detached and strips unknown fields on a pending decision', () => {
    const s = fixture();
    links(s, 'gloucester-worcester', 'birmingham-worcester', 'birmingham-oxford');
    const first = { tileId: tile(s, 'worcester', 0, 'cotton', 1), merchantId: merchant(s, 'gloucester') };
    const second = { tileId: tile(s, 'birmingham', 0, 'cotton', 2), merchantId: merchant(s, 'oxford'), extra: 'private-extra' };
    const { state } = applyAction(s, 'p1', { type: 'sell', cardId: card(s), sales: [first, second] });
    second.tileId = 'changed';
    const raw = JSON.stringify(projectState(state, { kind: 'spectator' }));
    expect(raw).not.toMatch(/changed|private-extra/);
    expect(state.pendingDecision).toMatchObject({ remainingSales: [{ tileId: 'birmingham:0' }] });
  });
});

describe('platform-core replay adapter', () => {
  it.each(['standard', 'introductory'] as const)('round-trips a full %s match, arbitrary steps, events and a sandbox branch', variant => {
    const c = config(2, variant);
    const seed = 'full-replay';
    const actions: LoggedAction<BrassAction>[] = [];
    let state = createInitialState(c, seed);
    const steps = [state];
    let lastEvents;
    while (!state.gameOver && actions.length < 100) {
      const playerId = getCurrentPlayerIds(state)[0]!;
      const p = current(state);
      const seq = actions.length + 1;
      const cardId = card(state);
      let action: BrassAction = { type: 'pass', cardId };
      if (seq === 1) action = { type: 'scout', cardIds: p.hand.slice(0, 3).map(c => c.id) };
      if (seq === 2) action = { type: 'network', cardId, linkIds: ['birmingham-oxford'] };
      if (seq === 3) action = { type: 'build', cardId: p.hand.find(c => c.type === 'wild-location')!.id,
        locationId: 'birmingham', slotIndex: 0, industry: 'cotton' };
      if (seq === 4) action = { type: 'loan', cardId };
      if (seq === 5) action = { type: 'develop', cardId, industries: ['cotton', 'coal'] };
      if (seq === 6) action = { type: 'loan', cardId };
      if (state.era === 'rail' && state.round === 1 && state.actionsRemaining === 2)
        action = { type: 'develop', cardId, industries: ['iron'] };
      if (state.pendingDecision?.type === 'shortfall') {
        action = { type: 'sell_shortfall_tile', tileId: getLegalHints(state, playerId).shortfallTileIds[0]! };
      }
      actions.push({ seq, playerId, action, timestamp: '2026-12-28T00:00:00Z' });
      const applied = applyAction(state, playerId, action);
      state = applied.state;
      steps.push(state);
      lastEvents = applied.events;
    }
    expect(state.gameOver).toBe(true);
    const original = createReplayDocument<BrassState, BrassAction, BrassSetupConfig>({
      gameId: brassBirminghamGame.metadata.id, seed, config: c, actions,
    });
    const doc = importReplayJson<BrassState, BrassAction, BrassSetupConfig>(exportReplayJson(original));
    expect(doc).toEqual(original);
    for (const i of [0, 1, 3, 7, 18, 38, actions.length]) {
      const step = reconstructAt(brassBirminghamGame, doc, i);
      expect(step.state).toEqual(steps[i]);
    }
    const finalStep = reconstructAt(brassBirminghamGame, doc, 999);
    expect(finalStep.events).toEqual(lastEvents);
    expect(getResults(finalStep.state)).toEqual(getResults(state));
    const branch = branchSandboxAt(brassBirminghamGame, doc, 7);
    expect(branch.initialSnapshot).toEqual(steps[7]);
    expect(branch.actions).toHaveLength(0);
    branch.actions.push(...actions.slice(7));
    expect(reconstructAt(brassBirminghamGame, branch, branch.actions.length).state).toEqual(state);
  });

  it('reconstructs a pending Gloucester action and its continuation from a JSON snapshot', () => {
    const s = fixture();
    links(s, 'gloucester-worcester');
    const sale = { tileId: tile(s, 'worcester', 0, 'cotton', 1), merchantId: merchant(s, 'gloucester') };
    const doc = createReplayDocument<BrassState, BrassAction, BrassSetupConfig>({
      gameId: 'brass-birmingham', seed: s.seed, config: config(), initialSnapshot: s, actions: [
        { seq: 1, playerId: 'p1', action: { type: 'sell', cardId: card(s), sales: [sale] }, timestamp: '0' },
        { seq: 2, playerId: 'p1', action: { type: 'gloucester_develop', industry: 'coal' }, timestamp: '1' },
      ],
    });
    const parsed = importReplayJson<BrassState, BrassAction, BrassSetupConfig>(exportReplayJson(doc));
    expect(reconstructAt(brassBirminghamGame, parsed, 1).state.pendingDecision?.type).toBe('gloucester-develop');
    expect(reconstructAt(brassBirminghamGame, parsed, 2).state.players[0]!.mat.coal[0]).toBe(2);
    parsed.actions[1]!.playerId = 'p2';
    expect(() => reconstructAt(brassBirminghamGame, parsed, 2)).toThrow(/NOT_YOUR_TURN/);
  });
});

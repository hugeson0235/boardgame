import {
  exportReplayJson,
  importReplayJson,
  reconstructAt,
  type ReplayDocument,
} from '@boardgame/platform-core';
import {
  BRASS_BIRMINGHAM_GAME_ID,
  BUILD_LOCATIONS,
  LINK_BY_ID,
  MERCHANT_LOCATIONS,
  brassBirminghamGame as game,
  tileDefinition,
  type BrassAction,
  type BrassSetupConfig,
  type BrassState,
} from '@boardgame/game-brass-birmingham';

/** A saved action the rules reject. The interface translates its code. */
export class ReplayStepError extends Error {
  constructor(readonly step: number, readonly code: string, readonly reason: string) {
    super(`#${step}: [${code}] ${reason}`);
  }
}

export type BrassReplay = ReplayDocument<BrassState, BrassAction, BrassSetupConfig>;

/**
 * State after every step, index 0 being the setup. Keeping them all makes scrubbing and undo instant;
 * a full four-player game is only about 130 small snapshots.
 */
export function buildSnapshots(doc: BrassReplay): BrassState[] {
  const states = [reconstructAt(game, doc, 0).state];
  for (const [i, entry] of doc.actions.entries()) {
    const before = states[i]!;
    const check = game.validateAction(before, entry.playerId, entry.action);
    if (!check.ok) throw new ReplayStepError(i + 1, check.code, check.message);
    states.push(game.applyAction(before, entry.playerId, entry.action).state);
  }
  return states;
}

export class BadFileError extends Error {}

/** Imported snapshots skip setup, so check every reference the interface will later look up. */
function assertPlayable(state: BrassState): void {
  const seats = new Set(state.players.map((p) => p.id));
  const ok =
    state.players.length >= 2 && state.players.length <= 4 && seats.size === state.players.length &&
    (state.era === 'canal' || state.era === 'rail') &&
    state.turnOrder.length === seats.size && state.turnOrder.every((id) => seats.has(id)) &&
    state.links.every((l) => LINK_BY_ID[l.id] && seats.has(l.ownerId)) &&
    state.merchants.every((m) => MERCHANT_LOCATIONS.some((l) => l.id === m.locationId)) &&
    state.boardTiles.every((t) =>
      seats.has(t.ownerId) && tileDefinition(t.industry, t.level) &&
      BUILD_LOCATIONS.find((l) => l.id === t.locationId)?.slots[t.slotIndex]);
  if (!ok) throw new BadFileError();
  game.projectState(state, { kind: 'spectator' });
  game.getResults(state);
  const [current] = game.getCurrentPlayerIds(state);
  if (current) game.getLegalHints(state, current);
}

export function parseReplayFile(raw: string): { doc: BrassReplay; states: BrassState[] } {
  let doc: BrassReplay;
  try {
    doc = importReplayJson<BrassState, BrassAction, BrassSetupConfig>(raw);
  } catch {
    throw new BadFileError();
  }
  if (doc.gameId !== BRASS_BIRMINGHAM_GAME_ID) throw new BadFileError();
  try {
    if (doc.initialSnapshot) assertPlayable(doc.initialSnapshot);
  } catch {
    throw new BadFileError();
  }
  const states = buildSnapshots(doc);
  return { doc, states };
}

export function downloadReplay(doc: BrassReplay, name: string): void {
  const url = URL.createObjectURL(new Blob([exportReplayJson(doc)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.json`;
  link.click();
  // The download has to start before the URL goes away.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const SAVE_KEY = 'boardgame-brass-local';

export interface SavedSession {
  mode: 'hotseat' | 'sandbox';
  step: number;
  doc: BrassReplay;
}
export function saveSession(session: SavedSession): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(session));
  } catch {
    // Storage may be full or blocked. The game itself keeps working in memory.
  }
}
export function loadSession(): SavedSession | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as SavedSession | null;
    return saved && saved.doc?.gameId === BRASS_BIRMINGHAM_GAME_ID && Array.isArray(saved.doc.actions) ? saved : null;
  } catch {
    return null;
  }
}
export const clearSession = () => localStorage.removeItem(SAVE_KEY);

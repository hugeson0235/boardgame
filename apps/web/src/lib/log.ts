import {
  INDUSTRIES,
  type BrassAction,
  type BrassPlayer,
  type BrassState,
  type Industry,
  type LinkId,
} from '@boardgame/game-brass-birmingham';
import { linkName, locationName, tileName, translate, type Locale } from '../i18n';

type Tile = { industry: Industry; level: number };
export type LogEvent =
  | { kind: 'build'; locationId: string; tile: Tile; overbuild: boolean }
  | { kind: 'network'; linkIds: LinkId[] }
  | { kind: 'develop' | 'freeDevelop' | 'sell' | 'demolish'; tiles: Tile[] }
  | { kind: 'loan' | 'scout' | 'pass' | 'skipDevelop' | 'other' | 'undone' };

export interface LogEntry {
  seq: number;
  playerId: string;
  event: LogEvent;
}

export function logText(event: LogEvent, locale: Locale): string {
  const names = (tiles: Tile[]) => tiles.map((t) => tileName(t.industry, t.level, locale)).join(', ');
  switch (event.kind) {
    case 'build':
      return translate(locale, event.overbuild ? 'log.overbuild' : 'log.build', {
        city: locationName(event.locationId, locale), tile: names([event.tile]),
      });
    case 'network':
      return translate(locale, 'log.network', { links: event.linkIds.map((l) => linkName(l, locale)).join(', ') });
    case 'demolish':
      return translate(locale, 'log.demolish', { tile: names(event.tiles) });
    case 'develop':
    case 'freeDevelop':
    case 'sell':
      return translate(locale, `log.${event.kind}`, { tiles: names(event.tiles) });
    default:
      return translate(locale, `log.${event.kind}`);
  }
}

/** Describes a recorded action, given the state it was played in. */
export function describeAction(before: BrassState, playerId: string, action: BrassAction): LogEvent {
  const player = before.players.find((p) => p.id === playerId);
  const tilesAt = (ids: string[]): Tile[] => before.boardTiles.filter((t) => ids.includes(t.id));
  const fromMat = (industries: Industry[]): Tile[] => {
    const taken: Partial<Record<Industry, number>> = {};
    return industries.map((industry) => {
      const index = taken[industry] ?? 0;
      taken[industry] = index + 1;
      return { industry, level: player?.mat[industry][index] ?? 0 };
    });
  };
  switch (action.type) {
    case 'build':
      return {
        kind: 'build', locationId: action.locationId, tile: fromMat([action.industry])[0]!,
        overbuild: before.boardTiles.some((t) => t.id === `${action.locationId}:${action.slotIndex}`),
      };
    case 'network': return { kind: 'network', linkIds: action.linkIds };
    case 'develop': return { kind: 'develop', tiles: fromMat(action.industries) };
    case 'sell': return { kind: 'sell', tiles: tilesAt(action.sales.map((s) => s.tileId)) };
    case 'gloucester_develop':
      return action.industry ? { kind: 'freeDevelop', tiles: fromMat([action.industry]) } : { kind: 'skipDevelop' };
    case 'sell_shortfall_tile': return { kind: 'demolish', tiles: tilesAt([action.tileId]) };
    default: return { kind: action.type };
  }
}

function removedFromMat(before: BrassPlayer, after: BrassPlayer): Tile[] {
  return INDUSTRIES.flatMap((industry) =>
    before.mat[industry]
      .slice(0, before.mat[industry].length - after.mat[industry].length)
      .map((level) => ({ industry, level })));
}

/**
 * The server never sends other players' actions, because an export of the live log would reveal
 * hidden cards. Work out what happened from two consecutive public views instead.
 */
export function inferEvent(before: BrassState, after: BrassState, playerId: string): LogEvent {
  const was = before.players.find((p) => p.id === playerId);
  const now = after.players.find((p) => p.id === playerId);
  if (!was || !now) return { kind: 'other' };
  const removed = removedFromMat(was, now);
  if (before.pendingDecision?.type === 'shortfall') {
    return { kind: 'demolish', tiles: before.boardTiles.filter((t) => !after.boardTiles.some((x) => x.id === t.id)) };
  }
  if (before.pendingDecision?.type === 'gloucester-develop') {
    return removed.length ? { kind: 'freeDevelop', tiles: removed } : { kind: 'skipDevelop' };
  }
  const built = after.boardTiles.find((t) => {
    const old = before.boardTiles.find((x) => x.id === t.id);
    return t.ownerId === playerId && (!old || old.level !== t.level || old.ownerId !== t.ownerId);
  });
  if (built) {
    return {
      kind: 'build', locationId: built.locationId, tile: built,
      overbuild: before.boardTiles.some((t) => t.id === built.id),
    };
  }
  const linkIds = after.links.filter((l) => !before.links.some((x) => x.id === l.id)).map((l) => l.id);
  if (linkIds.length) return { kind: 'network', linkIds };
  const sold = after.boardTiles.filter((t) =>
    t.flipped && t.ownerId === playerId && ['cotton', 'manufacturer', 'pottery'].includes(t.industry) &&
    before.boardTiles.some((x) => x.id === t.id && !x.flipped));
  if (sold.length) return { kind: 'sell', tiles: sold };
  // Era-end cleanup removes links and level 1 tiles, which hides what the last action was.
  if (before.era !== after.era) return { kind: 'other' };
  if (removed.length) return { kind: 'develop', tiles: removed };
  if (now.incomeSpace < was.incomeSpace) return { kind: 'loan' };
  if (after.wildLocationDeck.length < before.wildLocationDeck.length &&
    after.wildIndustryDeck.length < before.wildIndustryDeck.length) return { kind: 'scout' };
  return { kind: 'pass' };
}

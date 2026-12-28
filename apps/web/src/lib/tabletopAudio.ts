import type { BrassState } from '@boardgame/game-brass-birmingham';
import { playCue } from './sound';

export type TabletopCue =
  | 'place' | 'turn' | 'build' | 'network' | 'develop' | 'sell' | 'loan' | 'scout' | 'flip' | 'era' | 'card';

/** The cast lets the full cue set through until every cue is part of `playCue`'s own type. */
export function playTabletopCue(cue: TabletopCue): void {
  (playCue as (c: string) => void)(cue);
}

/** Covers both engine action types and the event kinds inferred from online views. */
const CUES: Record<string, TabletopCue> = {
  build: 'build', network: 'network', develop: 'develop', freeDevelop: 'develop', gloucester_develop: 'develop',
  sell: 'sell', loan: 'loan', scout: 'scout',
};

const FOLLOW_UP_MS = 420;

/** One sound for the action itself, then one for what it caused, so the two never blur together. */
export function playMoveCues(before: BrassState, after: BrassState, kind: string, turnPassed: boolean): void {
  const newEra = before.era !== after.era;
  playTabletopCue(newEra ? 'era' : CUES[kind] ?? 'place');
  if (newEra) return;
  const wasUnflipped = new Set(before.boardTiles.filter((t) => !t.flipped).map((t) => t.id));
  const flipped = after.boardTiles.some((t) => t.flipped && wasUnflipped.has(t.id));
  const followUps: TabletopCue[] = [...(flipped ? ['flip' as const] : []), ...(turnPassed ? ['turn' as const] : [])];
  followUps.forEach((cue, i) => window.setTimeout(() => playTabletopCue(cue), FOLLOW_UP_MS * (i + 1)));
}

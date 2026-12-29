import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { playerColor } from '../../lib/colors';
import { eventTarget, REDUCED_MOTION, type BoardTarget } from '../../lib/fxTypes';
import type { LogEntry, LogEvent } from '../../lib/log';
import { useDraftStore } from '../../store/draftStore';
import type { Table } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import type { Point } from '../board/geometry';

export interface PlaybackStep {
  id: string;
  seq: number;
  playerId: string;
  playerName: string;
  playerColor: string;
  event: LogEvent;
  target: BoardTarget | null;
}

interface PlaybackOptions {
  table: Table;
  entries: LogEntry[];
  curtained: boolean;
  onFocusPoint?: (point: Point) => void;
}

const STEP_MS = 1150;
const reducedMotion = () => window.matchMedia?.(REDUCED_MOTION).matches ?? false;
const isDrafting = ({ kind, cardId, draggingCardId }: ReturnType<typeof useDraftStore.getState>) =>
  kind !== null || cardId !== null || draggingCardId !== null;

/** Derive the completed turn from the visible log so a rewind cannot replay abandoned actions. */
function completedTurn(table: Table, myId: string | null, entries: LogEntry[]): PlaybackStep[] {
  if (!myId || (table.mode !== 'online' && table.mode !== 'hotseat')) return [];
  let end = entries.length;
  if (table.mode === 'online' && table.currentId !== myId) {
    // Keep the last recap available while the next group of opponents is still playing.
    while (end && entries[end - 1]!.playerId !== myId) end--;
  }
  while (end && entries[end - 1]!.playerId === myId) end--;
  let start = end;
  const previousPlayer = entries[end - 1]?.playerId;
  while (start) {
    const entry = entries[start - 1]!;
    if (entry.playerId === myId || (table.mode === 'hotseat' && entry.playerId !== previousPlayer)) break;
    if (start < end && entry.seq + 1 !== entries[start]!.seq) break;
    start--;
  }
  return entries.slice(start, end).filter(({ event }) => event.kind !== 'undone').map((entry) => {
    const player = table.state.players.find((p) => p.id === entry.playerId);
    return {
      ...entry, id: `${entry.playerId}:${entry.seq}`,
      playerName: player?.displayName ?? entry.playerId,
      playerColor: playerColor(player?.color ?? ''),
      target: eventTarget(entry.event),
    };
  });
}

export function useTurnPlayback({ table, entries, curtained, onFocusPoint }: PlaybackOptions) {
  const { mode, currentId, positionKey } = table;
  const myId = mode === 'online' ? table.handOwnerId : currentId;
  const lastTurn = useMemo(() => completedTurn(table, myId, entries), [table, myId, entries]);
  const [run, setRun] = useState<{ steps: PlaybackStep[]; index: number } | null>(null);
  const drafting = useDraftStore(isDrafting);
  const focus = useRef(onFocusPoint);
  const yielded = useRef(false);
  useLayoutEffect(() => { focus.current = onFocusPoint; }, [onFocusPoint]);

  const skip = useCallback(() => setRun(null), []);
  const replayLastTurn = useCallback(() => {
    if (!lastTurn.length || curtained || isDrafting(useDraftStore.getState())) return;
    yielded.current = false;
    setRun({ steps: lastTurn, index: 0 });
  }, [curtained, lastTurn]);

  // The online position key ends in :seq:undone. A new match or viewer resets the baseline.
  const session = mode === 'online' ? `${positionKey.split(':').slice(0, -2).join(':')}:${myId}` : table.state.seed;
  const seq = entries.at(-1)?.seq ?? 0;
  // A saved hotseat session can mount directly on the handoff curtain.
  const initialActor = mode === 'hotseat' && curtained ? entries.at(-1)?.playerId ?? currentId : currentId;
  const previous = useRef({
    mode, session, positionKey, currentId: initialActor, seq, turnStart: initialActor === currentId ? seq : 0,
  });
  useEffect(() => {
    if (drafting || curtained) skip();
  }, [drafting, curtained, skip]);
  useEffect(() => {
    // Keep the old player as our baseline until the new player actually lifts the curtain.
    if (curtained) return;
    const prev = previous.current;
    const undone = positionKey !== prev.positionKey && positionKey.endsWith(':true');
    const reset = prev.mode !== mode || prev.session !== session || seq < prev.seq || undone;
    const passed = currentId !== prev.currentId;
    previous.current = { mode, session, positionKey, currentId, seq, turnStart: passed || reset ? seq : prev.turnStart };
    if (reset || passed) skip();
    if (!reset && passed && prev.currentId && currentId === myId && seq > prev.turnStart &&
        lastTurn.at(-1)?.seq === seq && !reducedMotion()) replayLastTurn();
  }, [mode, session, currentId, myId, seq, positionKey, curtained, lastTurn, replayLastTurn, skip]);

  const playing = !drafting && !curtained ? run : null;
  useEffect(() => {
    if (!playing) return;
    // The board cancels its current glide. Yield all subsequent glides in this recap as well.
    const yieldCamera = () => { yielded.current = true; };
    window.addEventListener('pointerdown', yieldCamera, true);
    window.addEventListener('wheel', yieldCamera, true);
    window.addEventListener('keydown', yieldCamera, true);
    const point = playing.steps[playing.index]?.target?.point;
    const autoCameraEnabled = (useUiStore.getState() as { autoCameraEnabled?: boolean }).autoCameraEnabled ?? true;
    if (point && autoCameraEnabled && !yielded.current && !reducedMotion()) focus.current?.(point);
    const timer = window.setTimeout(() => {
      const index = playing.index + 1;
      setRun((active) => active !== playing ? active : index < playing.steps.length ? { ...playing, index } : null);
    }, STEP_MS);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', yieldCamera, true);
      window.removeEventListener('wheel', yieldCamera, true);
      window.removeEventListener('keydown', yieldCamera, true);
    };
  }, [playing]);

  return {
    activeStep: playing?.steps[playing.index] ?? null,
    stepIndex: playing?.index ?? 0,
    totalSteps: playing?.steps.length ?? 0,
    hasLastTurn: lastTurn.length > 0,
    replayLastTurn,
    skip,
  };
}

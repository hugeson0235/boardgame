import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { eventTarget, REDUCED_MOTION, type BoardTarget } from '../../lib/fxTypes';
import type { LogEntry } from '../../lib/log';
import { useDraftStore } from '../../store/draftStore';
import type { Table } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import type { CameraHandle } from '../board/usePanZoom';

export interface PlaybackStep {
  seq: number;
  target: BoardTarget | null;
}

interface PlaybackOptions {
  table: Table;
  entries: LogEntry[];
  curtained: boolean;
  cameraRef: RefObject<CameraHandle | null>;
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
  return entries.slice(start, end).filter(({ event }) => event.kind !== 'undone')
    .map(({ seq, event }) => ({ seq, target: eventTarget(event) }));
}

/**
 * Walks the camera and a pulsing reticle along the turn that was just played. There is no caption
 * and nothing to dismiss: any press, scroll or key ends it on the spot.
 */
export function useTurnPlayback({ table, entries, curtained, cameraRef }: PlaybackOptions) {
  const { mode, currentId, positionKey } = table;
  const myId = mode === 'online' ? table.handOwnerId : currentId;
  const lastTurn = useMemo(() => completedTurn(table, myId, entries), [table, myId, entries]);
  const [run, setRun] = useState<{ steps: PlaybackStep[]; index: number } | null>(null);
  const drafting = useDraftStore(isDrafting);
  /** Whether the recap took the camera away from the full map, and so has to bring it back. */
  const fromOverview = useRef(false);

  const skip = useCallback(() => setRun(null), []);
  const replayLastTurn = useCallback(() => {
    if (!lastTurn.length || curtained || isDrafting(useDraftStore.getState())) return;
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
    window.addEventListener('pointerdown', skip, true);
    window.addEventListener('wheel', skip, true);
    window.addEventListener('keydown', skip, true);
    const camera = cameraRef.current;
    const follow = useUiStore.getState().autoCameraEnabled && !reducedMotion();
    if (playing.index === 0) fromOverview.current = false;
    const point = playing.steps[playing.index]?.target?.point;
    if (camera && point && follow) {
      fromOverview.current ||= camera.isOverview();
      camera.panTo(point);
    }
    const timer = window.setTimeout(() => {
      const index = playing.index + 1;
      if (index < playing.steps.length) return setRun({ ...playing, index });
      if (fromOverview.current && follow) camera?.setOverview();
      setRun(null);
    }, STEP_MS);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', skip, true);
      window.removeEventListener('wheel', skip, true);
      window.removeEventListener('keydown', skip, true);
    };
  }, [playing, skip, cameraRef]);

  return {
    activeStep: playing?.steps[playing.index] ?? null,
    hasLastTurn: lastTurn.length > 0,
    replayLastTurn,
  };
}

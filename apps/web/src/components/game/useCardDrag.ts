import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { BrassLegalHints, Card } from '@boardgame/game-brass-birmingham';
import { ACTION_KINDS, type ActionKind } from '../../lib/draft';
import { playTabletopCue } from '../../lib/tabletopAudio';
import { useDraftStore } from '../../store/draftStore';
import { useFlow } from './ActionFlow';

const DRAG_THRESHOLD = 8;
/** A finger that rests this long on a card reads it instead of playing it. */
const LONG_PRESS = 380;
type CardPointer = PointerEvent<HTMLButtonElement>;
type Target =
  | { kind: 'build'; build: BrassLegalHints['builds'][number] }
  | { kind: Exclude<ActionKind, 'build'> };

export interface CardDrag {
  card: Card;
  x: number;
  y: number;
  tilt: number;
  target: Target | null;
  /** The town the card would be built in, which the card itself must not hide. */
  avoid: DOMRect | null;
}

interface Gesture {
  card: Card;
  pointerId: number;
  x: number;
  y: number;
  time: number;
  active: boolean;
  /** The last town a card was held over, measured once. The camera rests while a card is held. */
  town: { slot: string; rect: DOMRect } | null;
}

function targetAt(x: number, y: number, hints: BrassLegalHints, cardId: string): Target | null {
  // Pointer capture keeps events on the card. Only the top surface can accept a drop,
  // so a slot behind a drawer, disabled action or other control cannot be selected.
  const surface = document.elementsFromPoint(x, y)[0];
  const action = surface?.closest('[data-drop-action]')?.getAttribute('data-drop-action');
  const kind = ACTION_KINDS.find((k) => k === action);
  if (kind && kind !== 'build') return hints.actions.includes(kind) ? { kind } : null;
  const slot = surface?.closest('[data-testid^="slot-"]')?.getAttribute('data-testid');
  if (!slot) return null;
  // Split only at the last dash (e.g. stoke-on-trent-1).
  const slotId = slot.slice(5).replace(/-(\d+)$/, ':$1');
  const build = hints.builds.find((b) => b.cardId === cardId && `${b.locationId}:${b.slotIndex}` === slotId);
  return build ? { kind: 'build', build } : null;
}

export function useCardDrag() {
  const { table, busy, startAction, chooseCard } = useFlow();
  const enabled = table.canAct && table.handVisible && !table.state.gameOver && !table.state.pendingDecision && !busy;
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef<string | null>(null);
  const [drag, setDrag] = useState<CardDrag | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  const press = useRef(0);
  const draggingCardId = useDraftStore((s) => s.draggingCardId);

  const endPress = useCallback(() => {
    window.clearTimeout(press.current);
    setPressed(null);
  }, []);
  const cancel = useCallback(() => {
    gesture.current = null;
    endPress();
    setDrag(null);
    const draft = useDraftStore.getState();
    if (draft.draggingCardId !== null) draft.setDraggingCard(null);
  }, [endPress]);

  // Escape or a draft reset can cancel the gesture before the pointer is lifted.
  useEffect(() => {
    if (draggingCardId === null && gesture.current?.active) cancel();
  }, [draggingCardId, cancel]);

  useEffect(() => {
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('blur', cancel);
      cancel();
      useDraftStore.getState().setHoveredCard(null);
    };
  }, [table.positionKey, enabled, cancel]);

  useEffect(() => {
    // Let effects read the previous hand's origin across submit, then retire only that rect.
    const { lastCardRect } = useDraftStore.getState();
    if (!lastCardRect) return;
    const timer = window.setTimeout(() => {
      const draft = useDraftStore.getState();
      if (draft.lastCardRect === lastCardRect) draft.setLastCardRect(null);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [table.positionKey]);

  function onCardPointerDown(card: Card, event: CardPointer) {
    if (!enabled || !event.isPrimary || event.button !== 0 || gesture.current) return;
    suppressClick.current = null;
    const { x, y, width, height } = event.currentTarget.getBoundingClientRect();
    useDraftStore.getState().setLastCardRect({ x, y, width, height });
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      card, pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, active: false, town: null,
    };
    if (event.pointerType === 'mouse') return;
    window.clearTimeout(press.current);
    press.current = window.setTimeout(() => {
      // Lifting the finger puts the preview away and does nothing else.
      suppressClick.current = card.id;
      setPressed(card.id);
    }, LONG_PRESS);
  }

  function onPointerMove(event: CardPointer) {
    const held = gesture.current;
    if (!held || held.pointerId !== event.pointerId) return;
    const { clientX: x, clientY: y, timeStamp } = event;
    const draft = useDraftStore.getState();
    if (!held.active) {
      if (Math.hypot(x - held.x, y - held.y) <= DRAG_THRESHOLD) return;
      held.active = true;
      endPress();
      suppressClick.current = held.card.id;
      draft.setHoveredCard(null);
      draft.setDraggingCard(held.card.id);
      playTabletopCue('drag');
    } else if (draft.draggingCardId !== held.card.id) return;
    const vx = (x - held.x) * 16 / Math.max(8, timeStamp - held.time);
    const tilt = Math.max(-12, Math.min(12, vx * 0.6));
    held.x = x;
    held.y = y;
    held.time = timeStamp;
    const target = targetAt(x, y, table.hints, held.card.id);
    const slot = target?.kind === 'build' ? `${target.build.locationId}:${target.build.slotIndex}` : null;
    if (draft.dropSlotId !== slot) draft.setDropSlot(slot);
    if (slot && held.town?.slot !== slot) {
      const site = document.querySelector(`[data-testid="slot-${slot.replace(':', '-')}"]`);
      held.town = site && { slot, rect: (site.closest('[data-testid^="city-"]') ?? site).getBoundingClientRect() };
    }
    setDrag({ card: held.card, x, y, tilt, target, avoid: slot ? held.town?.rect ?? null : null });
  }

  function onPointerUp(event: CardPointer) {
    const held = gesture.current;
    if (!held || held.pointerId !== event.pointerId) return;
    gesture.current = null;
    endPress();
    if (!held.active) return;
    const { card } = held;
    const draft = useDraftStore.getState();
    const target = enabled && draft.draggingCardId === card.id
      ? targetAt(event.clientX, event.clientY, table.hints, card.id) : null;
    cancel();
    if (!target) return;
    if (target.kind === 'build') {
      const { locationId, slotIndex, industry } = target.build;
      draft.setBuild({ locationId, slotIndex, industry }, card.id, true);
    } else {
      // start toggles an already-active action off. Keep its current step on a re-drop.
      if (draft.kind !== target.kind) {
        draft.reset();
        startAction(target.kind);
      }
      if (target.kind !== 'scout') draft.setCard(card.id);
      else if (!useDraftStore.getState().scoutIds.includes(card.id)) draft.selectCard(card);
    }
    playTabletopCue('drop');
  }

  function onPointerCancel(event: CardPointer) {
    if (gesture.current?.pointerId === event.pointerId) cancel();
  }

  function onCardClick(card: Card, event: MouseEvent<HTMLButtonElement>) {
    // The next physical press clears the guard even if the browser skipped the click.
    if (event.detail !== 0 && suppressClick.current === card.id) {
      suppressClick.current = null;
      event.preventDefault();
      return;
    }
    chooseCard(card);
  }

  return {
    enabled, pressed, drag: enabled && draggingCardId === drag?.card.id ? drag : null,
    onCardPointerDown, onCardClick,
    handlers: { onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture: onPointerCancel },
  };
}

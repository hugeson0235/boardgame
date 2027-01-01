import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  BUILD_LOCATIONS,
  LINKS,
  previewAction,
  type BrassAction,
  type BrassLegalHints,
  type BrassState,
  type Card,
  type LinkId,
} from '@boardgame/game-brass-birmingham';
import { useT } from '../../i18n';
import { resolveDraft, type ActionKind, type Resolution, type SaleTarget } from '../../lib/draft';
import { playTabletopCue } from '../../lib/tabletopAudio';
import { useDraftStore } from '../../store/draftStore';
import { useGameStore, type Table } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import type { BoardMarks, Mark } from '../board/BoardSvg';

type BuildHint = BrassLegalHints['builds'][number];
export type SaleOption = SaleTarget & Pick<BrassLegalHints['sellableTiles'][number], 'beerToFlip'>;

interface Flow {
  table: Table;
  resolution: Resolution;
  marks: BoardMarks;
  /** Builds that fit the selected slot, with any card. */
  buildsHere: BuildHint[];
  saleOptions: SaleOption[];
  busy: boolean;
  startAction(kind: ActionKind): void;
  chooseCard(card: Card): void;
  onSlot(slotId: string): void;
  onLink(linkId: LinkId): void;
  onMerchant(merchantId: string): void;
  /** Submits the action. False when it was refused, which a message explains. */
  perform(action: BrassAction): Promise<boolean>;
}
const FlowContext = createContext<Flow | null>(null);
export function useFlow(): Flow {
  const flow = useContext(FlowContext);
  if (!flow) throw new Error('useFlow outside of ActionFlowProvider');
  return flow;
}

const slotOf = (b: { locationId: string; slotIndex: number }) => `${b.locationId}:${b.slotIndex}`;
const CARD_PRIORITY = ['location', 'industry', 'wild-industry', 'wild-location'];
/** The least flexible card first, so that a build never spends a Wild card unasked. */
function byCard(builds: BuildHint[], state: BrassState, playerId: string | null): BuildHint[] {
  const hand = state.players.find((p) => p.id === playerId)?.hand ?? [];
  const rank = (b: BuildHint) => CARD_PRIORITY.indexOf(hand.find((c) => c.id === b.cardId)?.type ?? '');
  return [...builds].sort((a, b) => rank(a) - rank(b));
}

interface Props {
  table: Table;
  /** Board clicks select things for the sandbox editor instead of playing them. */
  editing: boolean;
  children: ReactNode;
}

/** Joins the card-first and board-first ways of composing an action into one draft. */
export function ActionFlowProvider({ table, editing, children }: Props) {
  const t = useT();
  const { state, hints, currentId, canAct, positionKey } = table;
  // Hovering, pressing or holding a card changes no draft, and must not make the whole table resolve it again.
  const draft = useDraftStore(useShallow(({ hoveredCardId: _, draggingCardId: _held, dropSlotId: _drop, lastCardRect: _rect, ...rest }) => rest));
  const submit = useGameStore((s) => s.submit);
  const [busy, setBusy] = useState(false);
  const { reset, kind, cardId, cardLocked, build, linkIds, sales, sellTileId, editTarget } = draft;

  useEffect(() => {
    reset();
  }, [positionKey, currentId, reset]);

  const resolution = useMemo(
    () => (canAct && currentId
      ? resolveDraft(state, currentId, draft)
      : { action: null, proposal: null, preview: null, unresolved: null, hasTarget: false }),
    [state, currentId, canAct, draft],
  );

  const saleOptions = useMemo((): SaleOption[] => {
    if (!sales.length) return hints.sellableTiles;
    const { proposal, unresolved } = resolution;
    if (!currentId || unresolved || proposal?.type !== 'sell') return [];
    // Earlier sales use up beer, so test each further sale on top of the chain so far.
    return hints.sellableTiles.filter((option) =>
      !sales.some((s) => s.tileId === option.tileId) &&
      previewAction(state, currentId, {
        ...proposal, sales: [...proposal.sales, { tileId: option.tileId, merchantId: option.merchantId }],
      }));
  }, [sales, hints, resolution, state, currentId]);

  const buildsHere = useMemo(
    () => (build ? byCard(hints.builds.filter((b) => slotOf(b) === slotOf(build)), state, currentId) : []),
    [build, hints, state, currentId],
  );

  const marks = useMemo((): BoardMarks => {
    const slots = new Map<string, Mark>();
    const links = new Map<LinkId, Mark>();
    const merchants = new Map<string, Mark>();
    if (editing) {
      for (const l of BUILD_LOCATIONS) l.slots.forEach((_, i) => slots.set(`${l.id}:${i}`, 'edit'));
      for (const l of LINKS) links.set(l.id, 'edit');
      if (editTarget && 'slot' in editTarget) slots.set(editTarget.slot, 'selected');
      if (editTarget && 'link' in editTarget) links.set(editTarget.link, 'selected');
      return { slots, links, merchants };
    }
    // With no action chosen the board stays silent, yet a press on a legal place still starts one there.
    const idle = kind === null;
    const lit = (mark: Mark): Mark => (idle ? 'quiet' : mark);
    if (resolution.unresolved) {
      for (const source of resolution.unresolved.sources) {
        (state.boardTiles.some((t) => t.id === source) ? slots : merchants).set(source, 'source');
      }
      return { slots, links, merchants };
    }
    for (const id of hints.shortfallTileIds) slots.set(id, 'demolish');
    if (idle || kind === 'sell') {
      for (const option of saleOptions) {
        slots.set(option.tileId, lit('sell'));
        if (option.tileId === sellTileId) merchants.set(option.merchantId, 'sell');
      }
      for (const sale of sales) slots.set(sale.tileId, 'selected');
      if (sellTileId) slots.set(sellTileId, 'selected');
    }
    // A card picked first lights up only where it can build, and stays locked to that card even after a site is chosen.
    if (idle || kind === 'build') {
      for (const b of hints.builds) {
        if (!cardLocked || b.cardId === cardId) slots.set(slotOf(b), cardLocked ? 'build' : lit('build'));
      }
      if (build) slots.set(slotOf(build), 'selected');
    }
    if (idle || kind === 'network') {
      const [first] = linkIds;
      if (!first || state.era === 'canal') {
        for (const index of hints.networkableLinkIndices) links.set(LINKS[index]!.id, lit('link'));
      } else if (linkIds.length === 1) {
        for (const n of hints.networks) if (n.linkIds[0] === first && n.linkIds[1]) links.set(n.linkIds[1], 'link');
      }
      for (const id of linkIds) links.set(id, 'selected');
    }
    return { slots, links, merchants };
  }, [editing, editTarget, kind, resolution.unresolved, state, hints, saleOptions, sellTileId, sales, cardId, cardLocked, build, linkIds]);

  const perform = useCallback(async (action: BrassAction) => {
    setBusy(true);
    const outcome = await submit(action);
    setBusy(false);
    if (outcome.ok) reset();
    else useUiStore.getState().toast(outcome.error, 'error');
    return outcome.ok;
  }, [submit, reset]);

  const onSlot = useCallback((slotId: string) => {
    if (editing) return draft.setEditTarget({ slot: slotId });
    if (resolution.unresolved) return draft.pick(slotId);
    if (hints.shortfallTileIds.includes(slotId)) return void perform({ type: 'sell_shortfall_tile', tileId: slotId });
    const builds = kind === 'sell'
      ? []
      : hints.builds.filter((b) => slotOf(b) === slotId && (!cardLocked || b.cardId === cardId));
    if (builds.length) {
      const best = builds.find((b) => b.cardId === cardId) ?? byCard(builds, state, currentId)[0]!;
      const { locationId, slotIndex, industry } = best;
      return draft.setBuild({ locationId, slotIndex, industry }, best.cardId, cardLocked);
    }
    if (kind === 'build') return;
    if (sales.some((s) => s.tileId === slotId)) return draft.removeSale(slotId);
    const options = saleOptions.filter((o) => o.tileId === slotId);
    if (options.length === 1) draft.addSale({ tileId: slotId, merchantId: options[0]!.merchantId });
    else if (options.length) draft.focusSale(slotId);
  }, [editing, resolution.unresolved, hints, kind, cardId, cardLocked, state, currentId, sales, saleOptions, draft, perform]);

  const onLink = useCallback((linkId: LinkId) => {
    if (editing) return draft.setEditTarget({ link: linkId });
    if (linkIds.includes(linkId)) return draft.setLinks(linkIds.filter((id) => id !== linkId).slice(0, 1));
    const second = linkIds.length === 1 &&
      hints.networks.some((n) => n.linkIds[0] === linkIds[0] && n.linkIds[1] === linkId);
    draft.setLinks(second ? [linkIds[0]!, linkId] : [linkId]);
  }, [editing, linkIds, hints, draft]);

  const onMerchant = useCallback((merchantId: string) => {
    if (resolution.unresolved) draft.pick(merchantId);
    else if (sellTileId) draft.addSale({ tileId: sellTileId, merchantId });
  }, [resolution.unresolved, sellTileId, draft]);

  const chooseCard = (card: Card) => {
    playTabletopCue('card');
    // Any other card that can pay for the same building just replaces the current one.
    if (kind === 'build' && build && card.id !== cardId &&
      buildsHere.some((b) => b.cardId === card.id && b.industry === build.industry)) draft.setCard(card.id);
    else draft.selectCard(card);
  };
  const startAction = (next: ActionKind) => {
    if (next === 'build' && cardId && !hints.builds.some((b) => b.cardId === cardId)) {
      useUiStore.getState().toast(t('why.cardCannotBuild'), 'error');
      return;
    }
    draft.start(next);
  };

  return (
    <FlowContext.Provider
      value={{
        table, resolution, marks, buildsHere, saleOptions, busy,
        startAction, chooseCard, onSlot, onLink, onMerchant, perform,
      }}
    >
      {children}
    </FlowContext.Provider>
  );
}

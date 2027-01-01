import { create } from 'zustand';
import type { Card, Industry, LinkId } from '@boardgame/game-brass-birmingham';
import { EMPTY_DRAFT, type ActionKind, type BuildTarget, type Draft, type SaleTarget } from '../lib/draft';

type CardRect = { x: number; y: number; width: number; height: number };

interface DraftStore extends Draft {
  /** True while the player explicitly picked or dragged a card; build choices stay restricted to it. */
  cardLocked: boolean;
  /** A tile being sold that several merchants would buy. */
  sellTileId: string | null;
  /** The industry is settled and its resource sources are being picked on the map. */
  sourcing: boolean;
  /** In the sandbox: what the last board click selected for the editor. */
  editTarget: { slot: string } | { link: LinkId } | null;
  /** The hand card under the pointer or focus. The board previews where it can be played. */
  hoveredCardId: string | null;
  draggingCardId: string | null;
  /** The building site under the held card, as `locationId:slotIndex`. */
  dropSlotId: string | null;
  /** Screen coordinates of the card played, retained across submit for the discard flight. */
  lastCardRect: CardRect | null;
  setDraggingCard(cardId: string | null): void;
  setDropSlot(slotId: string | null): void;
  setLastCardRect(rect: CardRect | null): void;
  reset(): void;
  start(kind: ActionKind): void;
  selectCard(card: Card): void;
  setCard(cardId: string | null): void;
  setBuild(target: BuildTarget, cardId: string, cardLocked?: boolean): void;
  setLinks(linkIds: LinkId[]): void;
  setIndustries(industries: Industry[]): void;
  /** Leaves the industry cards for the map, where the build's sources are. */
  startSourcing(): void;
  focusSale(tileId: string): void;
  addSale(sale: SaleTarget): void;
  removeSale(tileId: string): void;
  pick(source: string): void;
  setEditTarget(target: DraftStore['editTarget']): void;
  setHoveredCard(cardId: string | null): void;
}

export const useDraftStore = create<DraftStore>()((set) => ({
  ...EMPTY_DRAFT,
  cardLocked: false,
  sellTileId: null,
  sourcing: false,
  editTarget: null,
  hoveredCardId: null,
  draggingCardId: null,
  dropSlotId: null,
  lastCardRect: null,
  setDraggingCard: (draggingCardId) => set({ draggingCardId, dropSlotId: null }),
  setDropSlot: (dropSlotId) => set({ dropSlotId }),
  setLastCardRect: (lastCardRect) => set({ lastCardRect }),
  reset: () => set({ ...EMPTY_DRAFT, cardLocked: false, sellTileId: null, sourcing: false, draggingCardId: null, dropSlotId: null }),
  start: (kind) =>
    set((s) => ({
      ...EMPTY_DRAFT,
      sellTileId: null,
      sourcing: false,
      cardId: s.cardId,
      cardLocked: s.cardLocked && s.cardId !== null,
      // Choosing the active action again puts it away.
      ...(s.kind === kind ? {} : { kind, scoutIds: kind === 'scout' && s.cardId ? [s.cardId] : [] }),
    })),
  selectCard: (card) =>
    set((s) => {
      if (s.kind === 'scout') {
        if (s.scoutIds.includes(card.id)) return { scoutIds: s.scoutIds.filter((id) => id !== card.id) };
        return s.scoutIds.length < 3 ? { scoutIds: [...s.scoutIds, card.id] } : {};
      }
      const cardId = s.cardId === card.id ? null : card.id;
      const cardLocked = cardId !== null;
      // A build depends on its card, while any card pays for the other actions.
      return s.kind === 'build' ? { cardId, cardLocked, build: null, picks: [] } : { cardId, cardLocked };
    }),
  setCard: (cardId) => set({ cardId, cardLocked: cardId !== null }),
  setBuild: (build, cardId, cardLocked = false) => set({ ...EMPTY_DRAFT, kind: 'build', build, cardId, cardLocked, sourcing: false }),
  setLinks: (linkIds) => set((s) => ({ ...EMPTY_DRAFT, kind: 'network', cardId: s.cardId, linkIds })),
  setIndustries: (industries) => set({ industries, picks: [] }),
  startSourcing: () => set({ sourcing: true }),
  focusSale: (sellTileId) => set({ kind: 'sell', sellTileId }),
  // Earlier sales keep their answers: a new sale is resolved after them.
  addSale: (sale) => set((s) => ({ kind: 'sell', sellTileId: null, sales: [...s.sales, sale] })),
  removeSale: (tileId) => set((s) => ({ sales: s.sales.filter((x) => x.tileId !== tileId), picks: [] })),
  pick: (source) => set((s) => ({ picks: [...s.picks, source] })),
  setEditTarget: (editTarget) => set({ editTarget }),
  setHoveredCard: (hoveredCardId) => set({ hoveredCardId }),
}));

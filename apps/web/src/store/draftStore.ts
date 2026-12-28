import { create } from 'zustand';
import type { Card, Industry, LinkId } from '@boardgame/game-brass-birmingham';
import { EMPTY_DRAFT, type ActionKind, type BuildTarget, type Draft, type SaleTarget } from '../lib/draft';

type CardRect = { x: number; y: number; width: number; height: number };

interface DraftStore extends Draft {
  /** A tile being sold that several merchants would buy. */
  sellTileId: string | null;
  /** In the sandbox: what the last board click selected for the editor. */
  editTarget: { slot: string } | { link: LinkId } | null;
  /** The hand card under the pointer or focus. The board previews where it can be played. */
  hoveredCardId: string | null;
  draggingCardId: string | null;
  /** Screen coordinates of the card played, retained across submit for the discard flight. */
  lastCardRect: CardRect | null;
  setDraggingCard(cardId: string | null): void;
  setLastCardRect(rect: CardRect | null): void;
  reset(): void;
  start(kind: ActionKind): void;
  selectCard(card: Card): void;
  setCard(cardId: string): void;
  setBuild(target: BuildTarget, cardId: string): void;
  setLinks(linkIds: LinkId[]): void;
  toggleIndustry(industry: Industry, canAdd: boolean): void;
  focusSale(tileId: string): void;
  addSale(sale: SaleTarget): void;
  removeSale(tileId: string): void;
  pick(source: string): void;
  unpick(): void;
  setEditTarget(target: DraftStore['editTarget']): void;
  setHoveredCard(cardId: string | null): void;
}

export const useDraftStore = create<DraftStore>()((set) => ({
  ...EMPTY_DRAFT,
  sellTileId: null,
  editTarget: null,
  hoveredCardId: null,
  draggingCardId: null,
  lastCardRect: null,
  setDraggingCard: (draggingCardId) => set({ draggingCardId }),
  setLastCardRect: (lastCardRect) => set({ lastCardRect }),
  reset: () => set({ ...EMPTY_DRAFT, sellTileId: null, draggingCardId: null }),
  start: (kind) =>
    set((s) => ({
      ...EMPTY_DRAFT,
      sellTileId: null,
      cardId: s.cardId,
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
      // A build depends on its card, while any card pays for the other actions.
      return s.kind === 'build' ? { cardId, build: null, picks: [] } : { cardId };
    }),
  setCard: (cardId) => set({ cardId }),
  setBuild: (build, cardId) => set({ ...EMPTY_DRAFT, kind: 'build', build, cardId }),
  setLinks: (linkIds) => set((s) => ({ ...EMPTY_DRAFT, kind: 'network', cardId: s.cardId, linkIds })),
  toggleIndustry: (industry, canAdd) =>
    set((s) => {
      if (canAdd) return { industries: [...s.industries, industry], picks: [] };
      const index = s.industries.lastIndexOf(industry);
      return index < 0 ? {} : { industries: s.industries.filter((_, i) => i !== index), picks: [] };
    }),
  focusSale: (sellTileId) => set({ kind: 'sell', sellTileId }),
  // Earlier sales keep their answers: a new sale is resolved after them.
  addSale: (sale) => set((s) => ({ kind: 'sell', sellTileId: null, sales: [...s.sales, sale] })),
  removeSale: (tileId) => set((s) => ({ sales: s.sales.filter((x) => x.tileId !== tileId), picks: [] })),
  pick: (source) => set((s) => ({ picks: [...s.picks, source] })),
  unpick: () => set((s) => ({ picks: s.picks.slice(0, -1) })),
  setEditTarget: (editTarget) => set({ editTarget }),
  setHoveredCard: (hoveredCardId) => set({ hoveredCardId }),
}));

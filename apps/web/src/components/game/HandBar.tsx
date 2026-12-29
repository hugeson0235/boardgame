import { memo, type CSSProperties, type ReactNode } from 'react';
import { LINK_LIMIT } from '@boardgame/game-brass-birmingham';
import { Layers, LayoutGrid, Route } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useT, type StringKey } from '../../i18n';
import { ACTION_KINDS, type ActionKind } from '../../lib/draft';
import { useDraftStore } from '../../store/draftStore';
import { useGameStore } from '../../store/gameStore';
import { useFlow } from './ActionFlow';
import { CardFace, WildScene } from './CardFace';
import { ACTION_ICONS, DragCardOverlay } from './DragCardOverlay';
import { useCardDrag } from './useCardDrag';

const WHY: Partial<Record<ActionKind, StringKey>> = {
  build: 'why.build', network: 'why.network', develop: 'why.develop', sell: 'why.sell', loan: 'why.loan', scout: 'why.scout',
};

/** Like the piles below, memoized so that a dragged card does not render it on every move. */
const ActionButtons = memo(function ActionButtons() {
  const t = useT();
  const { table, startAction } = useFlow();
  const active = useDraftStore((s) => s.kind);
  return (
    <div className="contents" role="group" aria-label={t('tab.action')}>
      {ACTION_KINDS.map((kind) => {
        const Icon = ACTION_ICONS[kind];
        const legal = table.canAct && table.hints.actions.includes(kind);
        const why = legal ? undefined : t(!table.canAct ? 'why.notTurn' : WHY[kind] ?? 'action.unavailable');
        return (
          <span key={kind} title={why}>
            <button
              type="button"
              className="brass-seal size-full"
              aria-pressed={active === kind}
              disabled={!legal}
              data-testid={`action-${kind}`}
              onClick={() => startAction(kind)}
            >
              <Icon size={18} aria-hidden />{t(`action.${kind}`)}
            </button>
          </span>
        );
      })}
    </div>
  );
});

/** A small stack whose thickness follows how many cards are left in it. */
function Pile({ label, title, count, testId, children }: { label: string; title: string; count: number; testId: string; children: ReactNode }) {
  const layers = Math.min(4, Math.ceil(count / 8));
  return (
    <div className="flex flex-col items-center gap-2" title={title}>
      <dt className="order-2 text-center text-[11px] leading-tight">{label}</dt>
      <dd className="relative h-11 w-8 shrink-0" data-testid={testId}
        data-fx-anchor={testId === 'deck-count' ? 'deck' : testId === 'discard-count' ? 'discard' : undefined}>
        <span
          aria-hidden
          className={`block size-full overflow-hidden rounded-[3px] border ${count ? 'border-[#17120b]' : 'border-dashed border-line'}`}
          style={{ boxShadow: Array.from({ length: layers }, (_, i) => `${i + 1}px ${i + 1}px 0 ${i % 2 ? '#cdbb92' : '#3a2c1b'}`).join(', ') || undefined }}
        >
          {count > 0 && children}
        </span>
        <span className="absolute -right-1.5 -bottom-1.5 min-w-[21px] rounded-full border border-[#d8b46a] bg-[#17120b] px-1 text-center text-xs font-bold leading-[1.15rem] text-[#fbf0d4]">{count}</span>
      </dd>
    </div>
  );
}
const WildFace = ({ type }: { type: 'wild-location' | 'wild-industry' }) => (
  <span className="card-frame block size-full p-[3px]" data-wild><span className="card-arch block size-full overflow-hidden p-px"><WildScene type={type} /></span></span>
);

const Piles = memo(function Piles() {
  const t = useT();
  const { state } = useFlow().table;
  return (
    <dl className="grid grid-cols-4">
      <Pile label={t('hand.deck')} title={t('hand.deck')} count={state.drawDeck.length} testId="deck-count">
        <img src="/assets/card-back.webp" alt="" className="size-full object-cover" />
      </Pile>
      <Pile label={t('hand.discard')} title={t('hand.discard')} count={state.players.reduce((sum, p) => sum + p.discardPile.length, 0)} testId="discard-count">
        <span className="card-frame flex size-full items-center justify-center text-[#e3bd68]"><Layers size={15} /></span>
      </Pile>
      <Pile label={t('hand.wildLocationShort')} title={t('hand.wildLocation')} count={state.wildLocationDeck.length} testId="wild-location-count">
        <WildFace type="wild-location" />
      </Pile>
      <Pile label={t('hand.wildIndustryShort')} title={t('hand.wildIndustry')} count={state.wildIndustryDeck.length} testId="wild-industry-count">
        <WildFace type="wild-industry" />
      </Pile>
    </dl>
  );
});

/** Position in the fan, from -1 at the left end to 1 at the right. */
function fanStyle(index: number, count: number): CSSProperties {
  const at = count > 1 ? (index / (count - 1)) * 2 - 1 : 0;
  const reach = Math.min(1, count / 8);
  return { '--fan-angle': `${(at * 8 * reach).toFixed(2)}deg`, '--fan-y': `${(at * at * 13 * reach).toFixed(1)}px` } as CSSProperties;
}

export function HandBar({ onOpenMat }: { onOpenMat(): void }) {
  const t = useT();
  const { table } = useFlow();
  const { enabled, drag, handlers, onCardPointerDown, onCardClick } = useCardDrag();
  const { cardId, scoutIds, kind, setHoveredCard } = useDraftStore(
    useShallow(({ cardId, scoutIds, kind, setHoveredCard }) => ({ cardId, scoutIds, kind, setHoveredCard })),
  );
  const setViewer = useGameStore((s) => s.setViewer);
  const { state, handOwnerId, handVisible, mode } = table;
  const owner = state.players.find((p) => p.id === handOwnerId);
  const links = LINK_LIMIT - state.links.filter((link) => link.ownerId === handOwnerId).length;
  const unhover = () => setHoveredCard(null);
  return (
    <section
      className="hand-dock pointer-events-none relative grid shrink-0 items-center"
      data-testid="hand-bar"
      data-dragging={!!drag}
      aria-label={owner && t('hand.title', { name: owner.displayName })}
    >
      <div className="pile-bank pointer-events-auto z-20 min-w-0">
        <div className="mat-bank">
          <button type="button" className="brass-seal brass-gold mat-plaque" title={`${t('hand.openMat')} (M)`}
            aria-keyshortcuts="M" aria-haspopup="dialog" data-testid="btn-open-mat" onClick={onOpenMat}>
            <LayoutGrid size={18} aria-hidden />{t('hand.openMat')}<kbd>M</kbd>
            <span className="link-badge" title={t('table.linksLeft', { n: links })} aria-label={t('table.linksLeft', { n: links })}>
              <Route size={14} aria-hidden />{links}
            </span>
          </button>
          {(mode === 'sandbox' || mode === 'replay') && (
            <label className="flex min-w-0 items-center justify-center gap-1.5 text-xs">
              <span className="shrink-0">{t('replay.viewing')}</span>
              <select className="field !min-h-6 !w-auto min-w-0 !px-1 !py-0 text-[13px]" value={handOwnerId ?? ''} data-testid="hand-viewer" onChange={(e) => setViewer(e.target.value)}>
                {state.players.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
              </select>
            </label>
          )}
        </div>
        <Piles />
      </div>
      <div className="hand-fan relative z-20 flex min-w-0 items-start justify-center" data-fx-anchor="hand">
        {!owner || !handVisible ? (
          <p className="hud-glass self-center rounded-full px-4 py-2">{t('hand.hidden')}</p>
        ) : owner.hand.length === 0 ? (
          <p className="hud-glass self-center rounded-full px-4 py-2">{t('hand.empty')}</p>
        ) : owner.hand.map((card, index) => (
          <span
            key={card.id}
            className="fan-slot pointer-events-auto"
            style={fanStyle(index, owner.hand.length)}
            onPointerEnter={() => setHoveredCard(card.id)}
            onPointerLeave={unhover}
            onFocus={() => setHoveredCard(card.id)}
            onBlur={unhover}
          >
            <button
              type="button"
              className="fan-card touch-none"
              aria-pressed={kind === 'scout' ? scoutIds.includes(card.id) : cardId === card.id}
              disabled={!enabled}
              data-held={drag?.card.id === card.id}
              data-testid={`card-${card.id}`}
              data-card-type={card.type}
              {...handlers}
              onPointerDown={(event) => onCardPointerDown(card, event)}
              onClick={(event) => onCardClick(card, event)}
            >
              <CardFace card={card} />
            </button>
          </span>
        ))}
      </div>
      {mode !== 'replay' && (
        <div className="seal-grid pointer-events-auto z-20 grid gap-1">
          <ActionButtons />
        </div>
      )}
      {drag && <DragCardOverlay drag={drag} />}
    </section>
  );
}

import type { CSSProperties, ReactNode } from 'react';
import { Layers } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useT, type StringKey } from '../../i18n';
import { ACTION_KINDS, type ActionKind } from '../../lib/draft';
import { useDraftStore } from '../../store/draftStore';
import { useGameStore } from '../../store/gameStore';
import { useFlow } from './ActionFlow';
import { CardFace, WildScene } from './CardFace';

const WHY: Partial<Record<ActionKind, StringKey>> = {
  build: 'why.build', network: 'why.network', develop: 'why.develop', sell: 'why.sell', loan: 'why.loan', scout: 'why.scout',
};

function ActionButtons() {
  const t = useT();
  const { table, startAction } = useFlow();
  const active = useDraftStore((s) => s.kind);
  return (
    <div className="contents" role="group" aria-label={t('tab.action')}>
      {ACTION_KINDS.map((kind) => {
        const legal = table.canAct && table.hints.actions.includes(kind);
        const why = legal ? undefined : t(!table.canAct ? 'why.notTurn' : WHY[kind] ?? 'action.unavailable');
        return (
          <span key={kind} title={why}>
            <button
              type="button"
              className="btn btn-sm w-full whitespace-nowrap"
              aria-pressed={active === kind}
              disabled={!legal}
              data-testid={`action-${kind}`}
              onClick={() => startAction(kind)}
            >
              {t(`action.${kind}`)}
            </button>
          </span>
        );
      })}
    </div>
  );
}

/** A small stack whose thickness follows how many cards are left in it. */
function Pile({ label, title, count, testId, children }: { label: string; title: string; count: number; testId: string; children: ReactNode }) {
  const layers = Math.min(4, Math.ceil(count / 8));
  return (
    <div className="flex items-center gap-2" title={title}>
      <dt className="order-2 min-w-0 text-[11px] leading-[1.15] text-muted [overflow-wrap:normal]">{label}</dt>
      <dd className="relative mb-1 h-[42px] w-[31px] shrink-0">
        <span
          aria-hidden
          className={`block size-full overflow-hidden rounded-[3px] border ${count ? 'border-[#17120b]' : 'border-dashed border-line'}`}
          style={{ boxShadow: Array.from({ length: layers }, (_, i) => `${i + 1}px ${i + 1}px 0 ${i % 2 ? '#cdbb92' : '#3a2c1b'}`).join(', ') || undefined }}
        >
          {count > 0 && children}
        </span>
        <span className="absolute -right-1.5 -bottom-1.5 min-w-[21px] rounded-full border border-[#d8b46a] bg-[#17120b] px-1 text-center text-xs font-bold leading-[1.15rem] text-[#fbf0d4]" data-testid={testId}>{count}</span>
      </dd>
    </div>
  );
}
const WildFace = ({ type }: { type: 'wild-location' | 'wild-industry' }) => (
  <span className="card-frame block size-full p-[3px]" data-wild><span className="card-arch block size-full overflow-hidden p-px"><WildScene type={type} /></span></span>
);

function Piles() {
  const t = useT();
  const { state } = useFlow().table;
  return (
    <dl className="grid grid-cols-4 gap-x-2 gap-y-1.5 md:grid-cols-[auto_auto] md:justify-between">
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
}

/** Position in the fan, from -1 at the left end to 1 at the right. */
function fanStyle(index: number, count: number): CSSProperties {
  const at = count > 1 ? (index / (count - 1)) * 2 - 1 : 0;
  const reach = Math.min(1, count / 8);
  return { '--fan-angle': `${(at * 5 * reach).toFixed(2)}deg`, '--fan-y': `${(at * at * 8 * reach).toFixed(1)}px` } as CSSProperties;
}

export function HandBar({ onOpenMat }: { onOpenMat(): void }) {
  const t = useT();
  const { table, chooseCard } = useFlow();
  const { cardId, scoutIds, kind, setHoveredCard } = useDraftStore(
    useShallow(({ cardId, scoutIds, kind, setHoveredCard }) => ({ cardId, scoutIds, kind, setHoveredCard })),
  );
  const setViewer = useGameStore((s) => s.setViewer);
  const { state, handOwnerId, handVisible, canAct, mode } = table;
  const owner = state.players.find((p) => p.id === handOwnerId);
  const unhover = () => setHoveredCard(null);
  return (
    <section
      className="rail z-10 grid shrink-0 items-center gap-x-3 gap-y-2 border-t px-3 py-2 [--card-h:7.7rem] [--card-w:5.6rem] md:grid-cols-[9.6rem_minmax(0,1fr)_10.5rem] md:max-[86rem]:gap-x-2 md:max-[86rem]:px-2 md:max-[86rem]:[--card-w:5.2rem]"
      data-testid="hand-bar"
      aria-label={owner && t('hand.title', { name: owner.displayName })}
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex h-6 min-w-0 items-center text-[13px] text-muted">
          {mode === 'sandbox' || mode === 'replay' ? (
            <label className="flex min-w-0 items-center gap-1.5">
              <span className="shrink-0">{t('replay.viewing')}</span>
              <select className="field !min-h-6 !w-auto min-w-0 !px-1 !py-0 text-[13px]" value={handOwnerId ?? ''} data-testid="hand-viewer" onChange={(e) => setViewer(e.target.value)}>
                {state.players.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
              </select>
            </label>
          ) : owner && <span className="truncate">{t('hand.title', { name: owner.displayName })}</span>}
        </div>
        <Piles />
      </div>
      <div className="flex h-[calc(var(--card-h)+0.9rem)] min-w-0 items-start justify-center px-3 md:max-[86rem]:px-2">
        {!owner || !handVisible ? (
          <p className="self-center text-muted">{t('hand.hidden')}</p>
        ) : owner.hand.length === 0 ? (
          <p className="self-center text-muted">{t('hand.empty')}</p>
        ) : owner.hand.map((card, index) => (
          <span
            key={card.id}
            className="fan-slot"
            style={fanStyle(index, owner.hand.length)}
            onPointerEnter={() => setHoveredCard(card.id)}
            onPointerLeave={unhover}
            onFocus={() => setHoveredCard(card.id)}
            onBlur={unhover}
          >
            <button
              type="button"
              className="fan-card"
              aria-pressed={kind === 'scout' ? scoutIds.includes(card.id) : cardId === card.id}
              disabled={!canAct || state.pendingDecision !== null}
              data-testid={`card-${card.id}`}
              data-card-type={card.type}
              onClick={() => chooseCard(card)}
            >
              <CardFace card={card} />
            </button>
          </span>
        ))}
      </div>
      <div className="grid grid-cols-4 content-center gap-1.5 md:grid-cols-2">
        {mode !== 'replay' && <ActionButtons />}
        <button type="button" className={`btn btn-sm w-full whitespace-nowrap !border-brass text-accent-text ${mode === 'replay' ? 'col-span-full' : ''}`} title={`${t('hand.openMat')} (M)`} aria-keyshortcuts="M" data-testid="btn-open-mat" onClick={onOpenMat}>
          {t('hand.openMat')}
        </button>
      </div>
    </section>
  );
}

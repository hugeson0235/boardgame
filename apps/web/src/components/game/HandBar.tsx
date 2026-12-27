import { CITIES, cardName, type Card } from '@boardgame/game-brass-birmingham';
import { bilingual, useLocale, useT, type StringKey } from '../../i18n';
import { ACTION_KINDS, type ActionKind } from '../../lib/draft';
import { useDraftStore } from '../../store/draftStore';
import { useGameStore } from '../../store/gameStore';
import { REGION_COLORS } from '../board/BoardSvg';
import { IndustryIcon } from '../board/icons';
import { useFlow } from './ActionFlow';

export function CardFace({ card }: { card: Card }) {
  const t = useT();
  const locale = useLocale();
  const { primary, secondary } = bilingual(cardName(card), locale);
  const longest = Math.max(...primary.split(/[\s-]/).map((word) => word.length));
  const color = card.type === 'location' ? REGION_COLORS[CITIES.find((c) => c.id === card.locationId)!.region]
    : card.type === 'industry' ? '#3a4350' : '#7d5a1c';
  const kind: StringKey = card.type === 'location' ? 'hand.location' : card.type === 'industry' ? 'hand.industry' : 'hand.wild';
  return (
    <span className="flex h-full w-full flex-col overflow-hidden rounded-[5px] bg-[#f3ead6] text-left text-[#1e2329]">
      <span className="px-1.5 py-1 text-[11px] font-medium text-[#fbf6ea]" style={{ background: color }}>{t(kind)}</span>
      <span className="flex flex-1 items-center justify-center gap-1" style={{ color }}>
        {card.type === 'industry' ? (
          card.industries.map((i) => <IndustryIcon key={i} industry={i} size={card.industries.length > 1 ? 30 : 38} />)
        ) : card.type === 'location' ? (
          <svg viewBox="0 0 40 30" width="46" aria-hidden fill="currentColor"><path d="M2 28V14l8 5v-5l8 5V6h4v13l5-3V9h3v7h8v12z" /></svg>
        ) : (
          <svg viewBox="0 0 40 40" width="38" aria-hidden fill="currentColor"><path d="m20 2 4 13 14 5-14 5-4 13-4-13L2 20l14-5z" /></svg>
        )}
      </span>
      <span className="px-1.5 pb-1.5 leading-tight">
        <span className="display block" style={{ fontSize: Math.min(12.5, 68 / (longest * (locale === 'ko' ? 1 : 0.78))) }}>{primary}</span>
        {secondary && <span className="block leading-[1.1] text-[#595243]" style={{ fontSize: Math.min(10, 68 / (Math.max(...secondary.split(' / ').map((name) => name.length)) * 0.58)) }}>{secondary}</span>}
      </span>
    </span>
  );
}

const WHY: Partial<Record<ActionKind, StringKey>> = {
  build: 'why.build', network: 'why.network', develop: 'why.develop', sell: 'why.sell', loan: 'why.loan', scout: 'why.scout',
};

function ActionButtons() {
  const t = useT();
  const { table, startAction } = useFlow();
  const active = useDraftStore((s) => s.kind);
  return (
    <div className="grid grid-cols-4 content-center gap-1.5 md:grid-cols-2" role="group" aria-label={t('tab.action')}>
      {ACTION_KINDS.map((kind) => {
        const legal = table.canAct && table.hints.actions.includes(kind);
        const why = legal ? undefined : t(!table.canAct ? 'why.notTurn' : WHY[kind] ?? 'action.unavailable');
        return (
          <span key={kind} title={why} className={kind === 'pass' ? 'md:col-span-2' : ''}>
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

export function HandBar() {
  const t = useT();
  const { table, chooseCard } = useFlow();
  const { cardId, scoutIds, kind } = useDraftStore();
  const setViewer = useGameStore((s) => s.setViewer);
  const { state, handOwnerId, handVisible, canAct, mode } = table;
  const owner = state.players.find((p) => p.id === handOwnerId);
  const counts: [string, number, string][] = [
    [t('hand.deck'), state.drawDeck.length, 'deck-count'],
    [t('hand.discard'), state.players.reduce((sum, p) => sum + p.discardPile.length, 0), 'discard-count'],
    [t('hand.wildLocation'), state.wildLocationDeck.length, 'wild-location-count'],
    [t('hand.wildIndustry'), state.wildIndustryDeck.length, 'wild-industry-count'],
  ];
  return (
    <section className="grid shrink-0 gap-3 border-t border-line bg-surface p-3 md:grid-cols-[minmax(0,1fr)_11rem]" data-testid="hand-bar" aria-label={owner && t('hand.title', { name: owner.displayName })}>
      {/* On compact laptops the counts share the header so all eight cards fit at full size. */}
      <div className="grid min-w-0 gap-x-3 gap-y-1 md:grid-cols-[8.5rem_minmax(0,1fr)] xl:max-[90rem]:grid-cols-[minmax(0,1fr)_auto]">
        <dl className="flex flex-wrap content-center gap-x-4 gap-y-1 text-[13px] md:row-span-2 md:block md:self-center xl:max-[90rem]:col-start-2 xl:max-[90rem]:row-start-1 xl:max-[90rem]:row-span-1 xl:max-[90rem]:flex">
          {counts.map(([label, count, id]) => (
            <div key={id} className="flex justify-between gap-2 md:py-0.5">
              <dt className="text-muted">{label}</dt><dd className="font-semibold" data-testid={id}>{count}</dd>
            </div>
          ))}
        </dl>
        <div className="flex h-6 min-w-0 items-center gap-2 text-[13px] text-muted">
          {mode === 'sandbox' || mode === 'replay' ? (
            <label className="flex items-center gap-2">
              {t('replay.viewing')}
              <select className="field !min-h-6 !w-auto !py-0 text-[13px]" value={handOwnerId ?? ''} data-testid="hand-viewer" onChange={(e) => setViewer(e.target.value)}>
                {state.players.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
              </select>
            </label>
          ) : owner && t('hand.title', { name: owner.displayName })}
        </div>
        <div className="flex h-[8.25rem] items-end gap-1.5 overflow-x-auto pt-2 xl:max-[90rem]:col-span-2 xl:max-[90rem]:gap-1">
          {!owner || !handVisible ? (
            <p className="self-center text-muted">{t('hand.hidden')}</p>
          ) : owner.hand.length === 0 ? (
            <p className="self-center text-muted">{t('hand.empty')}</p>
          ) : owner.hand.map((card) => (
            <button
              key={card.id}
              type="button"
              className="card-lift h-[7.4rem] w-[5.4rem] shrink-0 rounded-md border-2 border-[#0b0d10] aria-pressed:border-accent aria-pressed:ring-2 aria-pressed:ring-accent"
              aria-pressed={kind === 'scout' ? scoutIds.includes(card.id) : cardId === card.id}
              disabled={!canAct || state.pendingDecision !== null}
              data-testid={`card-${card.id}`}
              data-card-type={card.type}
              onClick={() => chooseCard(card)}
            >
              <CardFace card={card} />
            </button>
          ))}
        </div>
      </div>
      {mode !== 'replay' && <ActionButtons />}
    </section>
  );
}

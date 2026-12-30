import { memo, type CSSProperties, type ReactNode } from 'react';
import { CITIES, LINK_LIMIT, cardName, type Card } from '@boardgame/game-brass-birmingham';
import { Check, Layers, LayoutGrid, Route, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useLocale, useT } from '../../i18n';
import { ACTION_KINDS } from '../../lib/draft';
import { useDraftStore } from '../../store/draftStore';
import { useGameStore } from '../../store/gameStore';
import { REGION_COLORS } from '../board/BoardSvg';
import { IndustryThumb } from '../board/IndustryArt';
import { useFlow } from './ActionFlow';
import { ActionMedallion, useBuildPicker } from './ActionWizard';
import { CardFace, WildScene } from './CardFace';
import { DragCardOverlay } from './DragCardOverlay';
import { useCardDrag } from './useCardDrag';
import '../../styles/steam-bottom.css';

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
    <dl className="steam-iron steam-piles pile-bank">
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

/** What a tucked card is, on the strip that shows: its town's banner, or its industries as seals. */
const PeekCrest = memo(function PeekCrest({ card }: { card: Card }) {
  const locale = useLocale();
  if (card.type === 'industry') {
    return (
      <span className="steam-peek" aria-hidden>
        {card.industries.map((industry) => <IndustryThumb key={industry} industry={industry} className="steam-peek-seal" />)}
      </span>
    );
  }
  const city = card.type === 'location' ? CITIES.find((c) => c.id === card.locationId) : undefined;
  const name = cardName(card)[locale];
  // Long names are set smaller, so that the whole of each fits across its card.
  const ems = [...name].reduce((sum, c) => sum + (/[가-힣]/.test(c) ? 1 : c === ' ' ? 0.3 : 0.74), 0);
  return (
    <span className="steam-peek" aria-hidden>
      <span className="steam-peek-banner" style={{ backgroundColor: city ? REGION_COLORS[city.region] : '#7d5715', fontSize: `min(0.8125rem, var(--card-w) * ${(0.84 / ems).toFixed(3)})` }}>{name}</span>
    </span>
  );
});

/** Where each seal sits on the arc, as fractions of its width from the middle of its foot. */
const ARC: [number, number][] = [
  [-0.408, 0], [-0.332, -0.157], [-0.177, -0.243], [0, -0.27], [0.177, -0.243], [0.332, -0.157], [0.408, 0],
];
const TRACERY = Array.from({ length: 15 }, (_, i) => {
  const angle = (Math.PI * i) / 14;
  return { x: 200 - Math.cos(angle) * 163, y: 150 - Math.sin(angle) * 108 };
});
const BAND = 'M4 184V150A196 146 0 0 1 396 150V184z';

/** Wrought iron and burnished gold, set into the corner of the table. */
const ArchFrame = memo(function ArchFrame() {
  return (
    <svg className="steam-arc-frame" viewBox="0 0 400 184" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="arc-gold" x2="1" y2="1">
          <stop offset="0" stopColor="#f3dca0" /><stop offset="0.35" stopColor="#a87b38" /><stop offset="0.65" stopColor="#6d4c1d" /><stop offset="1" stopColor="#d8b46a" />
        </linearGradient>
        <radialGradient id="arc-iron" cx="0.5" cy="1" r="0.95">
          <stop offset="0" stopColor="#0b0a0a" /><stop offset="0.6" stopColor="#121112" /><stop offset="1" stopColor="#2a2623" />
        </radialGradient>
        <clipPath id="arc-shape"><path d={BAND} /></clipPath>
      </defs>
      <path d={BAND} fill="url(#arc-iron)" fillOpacity="0.96" />
      <g clipPath="url(#arc-shape)" fill="none" stroke="#b98c43">
        {TRACERY.map(({ x, y }) => (
          <g key={x} strokeOpacity="0.42">
            <circle cx={x} cy={y} r="35" strokeWidth="1.4" />
            <circle cx={x} cy={y} r="29" strokeWidth="0.7" />
            <path d={`M${x - 18} ${y}q18-9 18-27 0 18 18 27-18 9-18 27 0-18-18-27z`} strokeWidth="0.8" />
          </g>
        ))}
      </g>
      <path d="M73 184V150A127 71 0 0 1 327 150V184z" fill="#0c0b0b" stroke="url(#arc-gold)" strokeWidth="1.6" />
      <path d={BAND} fill="none" stroke="#0b0907" strokeWidth="7" />
      <path d={BAND} fill="none" stroke="url(#arc-gold)" strokeWidth="3" />
      <path d="M11 184V150A189 139 0 0 1 389 150V184" fill="none" stroke="#d8b46a" strokeOpacity="0.5" strokeWidth="0.9" />
      <path d="M186 6q7 0 14-5 7 5 14 5-6 5-14 11-8-6-14-11z" fill="url(#arc-gold)" stroke="#0b0907" strokeWidth="1.2" />
    </svg>
  );
});

/** Every turn has two actions, except the first of the game. */
function useActionCount() {
  const { state } = useFlow().table;
  const total = Math.max(state.era === 'canal' && state.round === 1 ? 1 : 2, state.actionsRemaining);
  return { total, done: total - state.actionsRemaining };
}

function ActionArc() {
  const t = useT();
  const { total, done } = useActionCount();
  const beads = Array.from({ length: total }, (_, i) => (
    <span key={i} className="steam-bead" data-lit={i >= done}>{i + 1}</span>
  ));
  return (
    <>
      <div className="steam-arc-seals" role="group" aria-label={t('tab.action')}>
        {ACTION_KINDS.map((kind, i) => (
          <span key={kind} className="steam-arc-seat" style={{ '--ax': ARC[i]![0], '--ay': ARC[i]![1] } as CSSProperties}>
            <ActionMedallion kind={kind} />
          </span>
        ))}
      </div>
      <p className="steam-arc-count" data-testid="action-counter" data-done={done} data-total={total}>
        {beads[0]}<span>{t('tab.action')}</span>{beads.slice(1)}
      </p>
    </>
  );
}

function useStep(): string {
  const t = useT();
  const locale = useLocale();
  const { resolution, buildsHere } = useFlow();
  const picking = useBuildPicker();
  const { kind, cardId, build, linkIds, industries, sales, scoutIds } = useDraftStore();
  const say = (ko: string, en: string) => (locale === 'ko' ? ko : en);
  if (!kind) return say('행동 선택', 'Select action');
  if (picking && (resolution.unresolved || new Set(buildsHere.map((b) => b.industry)).size > 1)) return say('산업 선택', 'Select industry');
  if (resolution.unresolved) {
    const resource = t(`res.${resolution.unresolved.resource}`);
    return say(`${resource} 공급처 선택`, `Select ${resource.toLowerCase()} source`);
  }
  if (kind === 'build' && !build) return say('건설 위치 선택', 'Select location');
  if (kind === 'network' && !linkIds.length) return say('연결 선택', 'Select link');
  if (kind === 'develop' && !industries.length) return say('타일 개발 선택', 'Select tiles');
  if (kind === 'sell' && !sales.length) return say('판매 선택', 'Select sale');
  if (kind === 'scout' ? scoutIds.length < 3 : !cardId) return say('카드 선택', 'Select card');
  return resolution.action ? say('확정 가능', 'Ready to confirm') : say('다시 선택', 'Choose again');
}

function ExecutionArch() {
  const t = useT();
  const locale = useLocale();
  const { resolution, busy, perform } = useFlow();
  const { kind, reset } = useDraftStore();
  const { total, done } = useActionCount();
  const step = useStep();
  const { action } = resolution;
  return (
    <div className="steam-arch" data-testid="execution-arch">
      <p className="steam-arch-head">{t('tab.action')} <span>{done + 1}/{total}</span></p>
      <p className="steam-arch-step" data-testid="action-step" aria-live="polite">{step}</p>
      <div className="steam-arch-pills">
        {kind && (
          <button type="button" className="steam-pill" disabled={!action || busy} data-testid="action-confirm"
            title={t('wiz.confirm', { action: t(`action.${kind}`) })} onClick={() => { if (action) void perform(action); }}>
            <Check size={16} aria-hidden />{locale === 'ko' ? '확정' : 'Confirm'}
          </button>
        )}
        <button type="button" className="steam-pill steam-pill-red" data-testid="action-reset" onClick={reset}>
          <X size={16} aria-hidden />{t('ui.cancel')}
        </button>
      </div>
    </div>
  );
}

/** The corner arch: the six actions while idle, and the action being composed once there is one. */
const CornerArch = memo(function CornerArch() {
  const { state, canAct } = useFlow().table;
  const drafting = useDraftStore((s) => s.kind !== null || s.cardId !== null) && canAct && !state.pendingDecision && !state.gameOver;
  return (
    <div className="steam-iron steam-arc" data-testid="action-arc" data-mode={drafting ? 'draft' : 'idle'}>
      <ArchFrame />
      <div key={String(drafting)} className="steam-arc-face">{drafting ? <ExecutionArch /> : <ActionArc />}</div>
    </div>
  );
});

export function HandBar({ onOpenMat, showPiles = false }: { onOpenMat(): void; showPiles?: boolean }) {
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
  const needsCard = kind !== null && (kind === 'scout' ? scoutIds.length < 3 : !cardId);
  const raised = needsCard || cardId !== null || !!drag;
  const unhover = () => setHoveredCard(null);
  return (
    <section
      className="steam-dock"
      data-testid="hand-bar"
      data-dragging={!!drag}
      aria-label={owner && t('hand.title', { name: owner.displayName })}
    >
      {showPiles && <Piles />}
      <div className="steam-iron steam-hand-aside">
        <button type="button" className="steam-mat-button" title={`${t('hand.openMat')} (M) · ${t('table.linksLeft', { n: links })}`}
          aria-label={t('hand.openMat')} aria-keyshortcuts="M" aria-haspopup="dialog" data-testid="btn-open-mat" onClick={onOpenMat}>
          <LayoutGrid size={17} aria-hidden />
          <span className="steam-mat-links"><Route size={12} aria-hidden />{links}</span>
        </button>
        {(mode === 'sandbox' || mode === 'replay') && (
          <label className="steam-viewer">
            <span>{t('replay.viewing')}</span>
            <select className="field" value={handOwnerId ?? ''} data-testid="hand-viewer" onChange={(e) => setViewer(e.target.value)}>
              {state.players.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="hand-fan" data-raised={raised} data-fx-anchor="hand">
        {!owner || !handVisible ? (
          <p className="steam-iron steam-plaque steam-hand-note">{t('hand.hidden')}</p>
        ) : owner.hand.length === 0 ? (
          <p className="steam-iron steam-plaque steam-hand-note">{t('hand.empty')}</p>
        ) : owner.hand.map((card) => (
          <span
            key={card.id}
            className="fan-slot"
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
              <PeekCrest card={card} />
            </button>
          </span>
        ))}
      </div>
      {mode !== 'replay' && <CornerArch />}
      {drag && <DragCardOverlay drag={drag} />}
    </section>
  );
}

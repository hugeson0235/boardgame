import { memo, type CSSProperties } from 'react';
import { CITIES, cardName, type Card } from '@boardgame/game-brass-birmingham';
import { Check, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useLocale, useT } from '../../i18n';
import { ACTION_KINDS } from '../../lib/draft';
import { useDraftStore } from '../../store/draftStore';
import { useGameStore } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { REGION_COLORS } from '../board/BoardSvg';
import { IndustryThumb } from '../board/IndustryArt';
import { useFlow } from './ActionFlow';
import { ActionMedallion, useBuildPicker } from './ActionWizard';
import { CardFace } from './CardFace';
import { DragCardOverlay } from './DragCardOverlay';
import { useCardDrag } from './useCardDrag';
import '../../styles/steam-bottom.css';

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
  const { resolution, table } = useFlow();
  const picking = useBuildPicker();
  const { kind, cardId, build, linkIds, industries, sales, scoutIds } = useDraftStore();
  const say = (ko: string, en: string) => (locale === 'ko' ? ko : en);
  if (picking) return say('산업 선택', 'Select industry');
  if (resolution.unresolved) {
    const resource = t(`res.${resolution.unresolved.resource}`);
    return say(`${resource} 공급처 선택`, `Select ${resource.toLowerCase()} source`);
  }
  if (kind === 'build' && !build) return say('건설 위치 선택', 'Select location');
  if (kind === 'network' && !linkIds.length) return say('연결 선택', 'Select link');
  if (kind === 'develop' && !industries.length) return say('타일 개발 선택', 'Select tiles');
  if (kind === 'sell' && !sales.length) return say('판매 선택', 'Select sale');
  if (kind === 'scout' && scoutIds.length < 3) return say(`카드 선택 (${scoutIds.length}/3)`, `Select cards (${scoutIds.length}/3)`);
  if (kind !== 'scout' && !cardId) return say('카드 선택', 'Select card');
  const canDouble = kind === 'network' && linkIds.length === 1 &&
    table.hints.networks.some((n) => n.linkIds.length === 2 && n.linkIds[0] === linkIds[0]);
  if (canDouble) return say('연결 선택 (1/2)', 'Select link (1/2)');
  return resolution.action ? say('확정 가능', 'Ready to confirm') : say('다시 선택', 'Choose again');
}

function ExecutionArch() {
  const t = useT();
  const locale = useLocale();
  const { resolution, busy, perform } = useFlow();
  const { kind, reset } = useDraftStore();
  const { total, done } = useActionCount();
  const step = useStep();
  const picking = useBuildPicker();
  // The mat brings its own pair of pills while it covers these.
  const covered = useUiStore((s) => s.matModalOpen);
  const { action } = resolution;
  return (
    <div className="steam-arch" data-testid="execution-arch" data-kind={kind}>
      <p className="steam-arch-head">{t('tab.action')} <span>{done + 1}/{total}</span></p>
      <p className="steam-arch-step" data-testid="action-step" aria-live="polite">{step}</p>
      {kind && !covered && (
        <div className="steam-arch-pills">
          {!picking && (
            <button type="button" className="steam-pill" disabled={!action || busy} data-testid="action-confirm"
              title={t('wiz.confirm', { action: t(`action.${kind}`) })} onClick={() => { if (action) void perform(action); }}>
              <Check size={16} aria-hidden />{t('wiz.commit')}
            </button>
          )}
          <button type="button" className="steam-pill steam-pill-red" data-testid="action-reset" onClick={reset}>
            <X size={16} aria-hidden />{t('ui.cancel')}
          </button>
        </div>
      )}
    </div>
  );
}

/** The corner arch: the actions while none is chosen, with or without a card, and then the one being composed. */
const CornerArch = memo(function CornerArch() {
  const { state, canAct } = useFlow().table;
  const drafting = useDraftStore((s) => s.kind !== null) && canAct && !state.pendingDecision && !state.gameOver;
  return (
    <div className="steam-iron steam-arc" data-testid="action-arc" data-mode={drafting ? 'draft' : 'idle'}>
      <ArchFrame />
      <div key={String(drafting)} className="steam-arc-face">{drafting ? <ExecutionArch /> : <ActionArc />}</div>
    </div>
  );
});

export function HandBar() {
  const t = useT();
  const { table, resolution } = useFlow();
  const { enabled, drag, handlers, onCardPointerDown, onCardClick } = useCardDrag();
  const { cardId, scoutIds, kind, setHoveredCard } = useDraftStore(
    useShallow(({ cardId, scoutIds, kind, setHoveredCard }) => ({ cardId, scoutIds, kind, setHoveredCard })),
  );
  const picking = useBuildPicker();
  /** The card a building would spend, while the picker points at it. */
  const spent = useDraftStore((s) => (picking ? s.hoveredCardId : null));
  const setViewer = useGameStore((s) => s.setViewer);
  const { state, handOwnerId, handVisible, mode } = table;
  const owner = state.players.find((p) => p.id === handOwnerId);
  const needsCard = kind !== null && (kind === 'scout' ? scoutIds.length < 3 : !cardId);
  // Once the next answer is on the map, the hand gets out of its way: raised, it covers the southern towns.
  const paidFromHand = kind === 'loan' || kind === 'pass' || kind === 'develop' || kind === 'scout';
  const raised = needsCard || !!drag || !!spent || (paidFromHand && !resolution.unresolved);
  const unhover = () => setHoveredCard(null);
  return (
    <section
      className="steam-dock"
      data-testid="hand-bar"
      data-dragging={!!drag}
      aria-label={owner && t('hand.title', { name: owner.displayName })}
    >
      {(mode === 'sandbox' || mode === 'replay') && (
        <div className="steam-iron steam-hand-aside">
          <select className="field steam-viewer" aria-label={t('replay.viewing')} title={t('replay.viewing')} value={handOwnerId ?? ''} data-testid="hand-viewer" onChange={(e) => setViewer(e.target.value)}>
            {state.players.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
          </select>
        </div>
      )}
      <div className="hand-fan" data-raised={raised} data-fx-anchor="hand">
        {!owner || !handVisible ? (
          <p className="steam-iron steam-panel steam-hand-note">{t('hand.hidden')}</p>
        ) : owner.hand.length === 0 ? (
          <p className="steam-iron steam-panel steam-hand-note">{t('hand.empty')}</p>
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
              data-spent={spent === card.id}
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

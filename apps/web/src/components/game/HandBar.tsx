import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { cardName, type Card } from '@boardgame/game-brass-birmingham';
import { Check, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useLocale, useT } from '../../i18n';
import { ACTION_KINDS, type ActionKind } from '../../lib/draft';
import { useDraftStore } from '../../store/draftStore';
import { useUiStore } from '../../store/uiStore';
import { useFlow } from './ActionFlow';
import { ActionMedallion, useBuildPicker } from './ActionWizard';
import { CardFace } from './CardFace';
import { DragCardOverlay } from './DragCardOverlay';
import { useCardDrag } from './useCardDrag';
import '../../styles/steam-bottom.css';

/** The arch is drawn 360 by 99, and the middle of every seal is a point of the same drawing. */
const ARCH = { width: 360, height: 99 };
const SEALS: [number, number][] = [[27, 73], [78, 47], [129, 32], [180, 25], [231, 32], [282, 47], [333, 73]];
const BAND = 'M1 99V82A179 79.5 0 0 1 359 82V99z';

/** Wrought iron and burnished gold, set into the corner of the table. */
const ArchFrame = memo(function ArchFrame() {
  return (
    <svg className="steam-arc-frame" viewBox={`0 0 ${ARCH.width} ${ARCH.height}`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="arc-gold" x2="1" y2="0.3">
          <stop offset="0" stopColor="#e2c993" /><stop offset="0.35" stopColor="#967749" /><stop offset="0.7" stopColor="#4a3821" /><stop offset="1" stopColor="#8f7040" />
        </linearGradient>
        <linearGradient id="arc-iron" x2="0" y2="1">
          <stop offset="0" stopColor="#1d1b19" /><stop offset="0.5" stopColor="#100f10" /><stop offset="1" stopColor="#0c0b0c" />
        </linearGradient>
      </defs>
      <path data-part="band" d={BAND} fill="url(#arc-iron)" />
      {/* One cast rib follows the seals. Nothing is cut out beneath them. */}
      <path d="M41 99A146 48 0 0 1 319 99" fill="none" stroke="#08090b" strokeWidth="1.6" />
      <path d="M42 99.800A146 48 0 0 1 318 99.8" fill="none" stroke="#967749" strokeOpacity="0.3" strokeWidth="0.7" />
      <path d={BAND} fill="none" stroke="#08090b" strokeWidth="4" />
      <path data-part="rim" d={BAND} fill="none" stroke="url(#arc-gold)" strokeWidth="1.5" />
      <path d="M4.5 99V82A175.5 76 0 0 1 180 6" fill="none" stroke="#e2c993" strokeOpacity="0.4" strokeWidth="0.6" />
    </svg>
  );
});

/** Every turn has two actions, except the first of the game. */
function useActionCount() {
  const { state } = useFlow().table;
  const total = Math.max(state.era === 'canal' && state.round === 1 ? 1 : 2, state.actionsRemaining);
  return { total, done: total - state.actionsRemaining };
}

function ActionArc({ dropKind }: { dropKind: ActionKind | null }) {
  const t = useT();
  const { total, done } = useActionCount();
  const beads = Array.from({ length: total }, (_, i) => (
    <span key={i} className="steam-bead" data-lit={i >= done}>{i + 1}</span>
  ));
  return (
    <>
      <div className="steam-arc-seals" role="group" aria-label={t('tab.action')}>
        {ACTION_KINDS.map((kind, i) => (
          <span key={kind} className="steam-arc-seat" style={{ left: `${SEALS[i]![0] / ARCH.width * 100}%`, top: `${SEALS[i]![1] / ARCH.height * 100}%` }}>
            <ActionMedallion kind={kind} targeted={dropKind === kind} />
          </span>
        ))}
      </div>
      <p className="steam-arc-count" data-testid="action-counter" data-done={done} data-total={total}>
        {beads[0]}<span>{t('tab.action')}</span>{beads.slice(1)}
      </p>
    </>
  );
}

/** An action is chosen, and the card that pays for it is not. */
const useWantsCard = () => useDraftStore(({ kind, cardId, scoutIds }) => kind !== null && (kind === 'scout' ? scoutIds.length < 3 : !cardId));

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
  // Until the card is chosen there is nothing to confirm, and the step already says so.
  const wantsCard = useWantsCard();
  return (
    <div className="steam-arch" data-testid="execution-arch" data-kind={kind}>
      <p className="steam-arch-head">{t('tab.action')} <span>{done + 1}/{total}</span></p>
      {/* A lit button says "ready" by itself. The words are left to screen readers. */}
      <p className={`steam-arch-step ${action && !picking ? 'sr-only' : ''}`} data-testid="action-step" aria-live="polite">{step}</p>
      {kind && !covered && (
        <div className="steam-arch-pills">
          {!picking && !wantsCard && (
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
const CornerArch = memo(function CornerArch({ dropKind }: { dropKind: ActionKind | null }) {
  const { state, canAct } = useFlow().table;
  const kind = useDraftStore((s) => s.kind);
  const drafting = kind !== null && canAct && !state.pendingDecision && !state.gameOver;
  return (
    <div className="steam-iron steam-arc" data-testid="action-arc" data-mode={drafting ? 'draft' : 'idle'}
      // A card dropped on the arch pays for the action being composed there.
      data-drop-action={drafting && kind !== 'build' ? kind : undefined} data-target={drafting && dropKind === kind}>
      <ArchFrame />
      <div key={String(drafting)} className="steam-arc-face">{drafting ? <ExecutionArch /> : <ActionArc dropKind={dropKind} />}</div>
    </div>
  );
});

/**
 * How far the cards beside a lifted one have to part for it to cover none of them. Measured only when the
 * hand itself changes size. Where the table has no room for that, the card is shown above the hand instead.
 */
function useSpread(cards: number) {
  const fan = useRef<HTMLDivElement>(null);
  const [spread, setSpread] = useState({ gap: 0, tight: false });
  useLayoutEffect(() => {
    const hand = fan.current;
    if (!hand) return;
    const measure = () => {
      const [first, last] = [hand.querySelector<HTMLElement>('.fan-slot'), hand.querySelector<HTMLElement>('.fan-slot:last-child')];
      const gap = cards > 1 && first && last ? Math.max(0, last.offsetWidth - first.offsetWidth) : 0;
      const room = gap > 0 ? hand.clientWidth - (last!.offsetLeft + last!.offsetWidth - first!.offsetLeft) : 0;
      const tight = gap > room;
      setSpread((old) => (old.gap === gap && old.tight === tight ? old : { gap, tight }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(hand);
    return () => observer.disconnect();
  }, [cards]);
  return { fan, ...spread };
}

/** The card being read, whole and with its name in full, above a hand too crowded to show it. */
function ReadingCard({ card }: { card: Card }) {
  const locale = useLocale();
  const preview = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const at = document.querySelector(`[data-testid="${CSS.escape(`card-${card.id}`)}"]`)?.getBoundingClientRect();
    const self = preview.current!;
    if (!at) return;
    const half = self.offsetWidth / 2 + 8;
    self.style.left = `${Math.max(half, Math.min(window.innerWidth - half, at.x + at.width / 2))}px`;
  }, [card.id]);
  return (
    <div ref={preview} className="steam-card-preview" data-testid="reading-card" aria-hidden>
      <p>{cardName(card)[locale]}</p>
      <CardFace card={card} />
    </div>
  );
}

export function HandBar() {
  const t = useT();
  const locale = useLocale();
  const { table } = useFlow();
  const { enabled, pressed, drag, handlers, onCardPointerDown, onCardClick } = useCardDrag();
  const { cardId, scoutIds, kind, setHoveredCard } = useDraftStore(
    useShallow(({ cardId, scoutIds, kind, setHoveredCard }) => ({ cardId, scoutIds, kind, setHoveredCard })),
  );
  const picking = useBuildPicker();
  /** The card a building would spend, while the picker points at it. */
  const spent = useDraftStore((s) => (picking ? s.hoveredCardId : null));
  const { state, handOwnerId, handVisible, mode } = table;
  const owner = state.players.find((p) => p.id === handOwnerId);
  // Once the card is chosen, the hand gets out of the map's way: raised, it covers the southern towns.
  const raised = useWantsCard() || !!spent;
  const count = owner && handVisible ? owner.hand.length : 0;
  const { fan, gap, tight } = useSpread(count);
  /** The card a mouse or the keyboard rests on. A finger has to stay on it a moment. */
  const [read, setRead] = useState<string | null>(null);
  const hover = (id: string, byTouch = false) => {
    setHoveredCard(id);
    if (!byTouch) setRead(id);
  };
  const unhover = () => {
    setHoveredCard(null);
    setRead(null);
  };
  const previewed = drag ? null : pressed ?? (tight ? read : null);
  const preview = previewed && handVisible ? owner?.hand.find((card) => card.id === previewed) : null;
  return (
    <section
      className="steam-dock"
      data-testid="hand-bar"
      data-dragging={!!drag}
      aria-label={owner && t('hand.title', { name: owner.displayName })}
    >
      <div ref={fan} className="hand-fan" data-raised={raised} data-fx-anchor="hand"
        style={{ '--cards': owner?.hand.length ?? 0, '--spread': `${tight ? 0 : gap}px` } as CSSProperties}>
        {!owner || !handVisible ? (
          <p className="steam-iron steam-panel steam-hand-note">{t('hand.hidden')}</p>
        ) : owner.hand.length === 0 ? (
          <p className="steam-iron steam-panel steam-hand-note">{t('hand.empty')}</p>
        ) : owner.hand.map((card, i) => (
          <span
            key={card.id}
            className="fan-slot"
            style={{ '--bow': count > 1 ? (2 * i) / (count - 1) - 1 : 0 } as CSSProperties}
            onPointerEnter={(event) => hover(card.id, event.pointerType === 'touch')}
            onPointerLeave={unhover}
            onFocus={(event) => hover(card.id, !event.target.matches(':focus-visible'))}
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
              aria-label={cardName(card)[locale]}
              {...handlers}
              onPointerDown={(event) => onCardPointerDown(card, event)}
              onContextMenu={(event) => { if (pressed) event.preventDefault(); }}
              onClick={(event) => {
                setRead(null);
                onCardClick(card, event);
              }}
            >
              <CardFace card={card} />
            </button>
          </span>
        ))}
      </div>
      {mode !== 'replay' && <CornerArch dropKind={drag?.target?.kind ?? null} />}
      {preview && <ReadingCard card={preview} />}
      {drag && <DragCardOverlay drag={drag} />}
    </section>
  );
}

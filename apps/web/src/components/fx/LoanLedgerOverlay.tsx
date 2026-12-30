import { useEffect, useLayoutEffect, useRef } from 'react';
import { INCOME_TRACK, getCurrentPlayerIds, incomeLevel, loanBacktrack, type BrassPlayer, type BrassState } from '@boardgame/game-brass-birmingham';
import { create } from 'zustand';
import { useLocale } from '../../i18n';
import type { TableMode } from '../../store/gameStore';
import { LedgerCorners } from '../ui/LedgerCorners';
import { Medallion } from '../ui/PlayerChip';
import { useFxStep } from './TableEffectsLayer';
import '../../styles/steam-hud.css';
import '../../styles/fx.css';

export interface LoanLedgerOverlayProps {
  state: BrassState;
  positionKey: string;
  curtained?: boolean;
  mode: TableMode;
}
export interface LoanStep {
  id: string;
  player: BrassPlayer;
  from: number;
  to: number;
}

const LOAN = 30;
const DURATION = 2100;
const TOKEN = 32;
/** Rows on show. The track runs from +30 down to -10, so the lowest loan, to -10, still has its row. */
const ROWS = 14;

/** The loan now on show, if any. The round and era interstitials wait for it, so the two never overlap. */
export const useLoanLedger = create<{ loan: LoanStep | null }>()(() => ({ loan: null }));
const close = () => useLoanLedger.setState({ loan: null });

/**
 * Whether this step was a loan, and whose. The last loan of a round is settled in the same step, so the
 * money may already hold that round's income as well. A loan that ends an era gives way to the scores,
 * which open over the table in that same step.
 */
export function detectLoan(before: BrassState, after: BrassState): Omit<LoanStep, 'id'> | null {
  if (before.pendingDecision || before.era !== after.era || after.gameOver) return null;
  const [id] = getCurrentPlayerIds(before);
  const old = before.players.find((p) => p.id === id);
  const player = after.players.find((p) => p.id === id);
  if (!old || !player || player.incomeSpace !== loanBacktrack(old.incomeSpace)) return null;
  const income = before.round === after.round ? 0 : incomeLevel(player.incomeSpace);
  return player.money - old.money === LOAN + income ? { player, from: old.incomeSpace, to: player.incomeSpace } : null;
}

/** Runs `skip` on Escape while `active`, before the table takes the key for its menu. An open dialog keeps its own. */
export function useEscapeToSkip(active: boolean, skip: () => void) {
  const latest = useRef(skip);
  useEffect(() => { latest.current = skip; });
  useEffect(() => {
    if (!active) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      event.stopPropagation();
      latest.current();
    };
    document.addEventListener('keydown', keydown, true);
    return () => document.removeEventListener('keydown', keydown, true);
  }, [active]);
}

/** Steam's loan: the income ledger opens over the table and the borrower's portrait slides three levels down it. */
export function LoanLedgerOverlay(props: LoanLedgerOverlayProps) {
  const { state, positionKey, curtained = false, mode } = props;
  const loan = useLoanLedger((s) => s.loan);
  useFxStep(props, (before) => {
    if (!before || mode === 'replay') return close();
    // A quick answer from the next player leaves a ledger that is still open to finish.
    const step = detectLoan(before, state);
    if (step) useLoanLedger.setState({ loan: { id: positionKey, ...step } });
  });
  useEffect(() => close, []);
  // Like the banner, it waits for the player on the other side of the curtain.
  const shown = curtained ? null : loan;
  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(close, DURATION);
    return () => window.clearTimeout(timer);
  }, [shown]);
  useEscapeToSkip(shown !== null, close);
  return shown && <Ledger key={shown.id} {...shown} />;
}

function Ledger({ player, from, to }: LoanStep) {
  const ko = useLocale() === 'ko';
  const rows = useRef<HTMLDivElement>(null);
  const top = Math.min(30, Math.max(incomeLevel(from) + 5, ROWS - 11));
  const levels = Array.from({ length: ROWS }, (_, i) => top - i);

  // Offsets ignore the scale of the opening animation, which a bounding box would include.
  useLayoutEffect(() => {
    const page = rows.current!;
    const place = (space: number) => {
      const cell = page.querySelector<HTMLElement>(`[data-income-space="${space}"]`)!;
      let x = cell.offsetWidth / 2;
      let y = cell.offsetHeight / 2;
      for (let at: HTMLElement | null = cell; at && at !== page; at = at.offsetParent as HTMLElement | null) {
        x += at.offsetLeft;
        y += at.offsetTop;
      }
      return { x, y };
    };
    const a = place(from);
    const b = place(to);
    const vars = {
      '--from-x': a.x, '--from-y': a.y, '--to-x': b.x, '--to-y': b.y,
      '--reach': Math.hypot(b.x - a.x, b.y - a.y) - TOKEN / 2,
    };
    for (const [name, value] of Object.entries(vars)) page.style.setProperty(name, `${value}px`);
    page.style.setProperty('--lean', `${Math.atan2(a.x - b.x, b.y - a.y)}rad`);
  }, [from, to]);

  const token = <Medallion color={player.color} name={player.displayName} characterId={player.characterId} size={TOKEN} />;
  return (
    <div className="loan-overlay" data-testid="loan-ledger-overlay" data-player={player.id}
      data-from-level={incomeLevel(from)} data-to-level={incomeLevel(to)} onClick={close}>
      <div className="loan-heading" role="status">
        <strong>{ko ? '대출' : 'LOAN'}</strong>
        <span>{player.displayName}</span>
        <b>+£{LOAN}</b>
      </div>
      <div className="steam-ledger loan-ledger" aria-hidden="true">
        <LedgerCorners />
        <div className="loan-rows" ref={rows}>
          {levels.map((level) => (
            <div key={level} className="income-row" data-income-level={level}
              data-width={INCOME_TRACK.filter((at) => at === level).length}>
              <span className="income-band" style={{ paddingRight: `${(Math.max(0, level) * 0.27).toFixed(2)}rem` }}>
                {INCOME_TRACK.flatMap((at, space) => (at === level ? [space] : [])).reverse().map((space) => (
                  <span key={space} className="income-space" data-income-space={space}>{space}</span>
                ))}
              </span>
              <span className="income-coin" data-negative={level < 0}>{level}</span>
            </div>
          ))}
          <span className="loan-token loan-ghost">{token}</span>
          <span className="loan-arrow"><i /></span>
          <span className="loan-token loan-mover">{token}</span>
        </div>
      </div>
    </div>
  );
}

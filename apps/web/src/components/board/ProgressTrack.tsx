import { useEffect, useLayoutEffect, useRef } from 'react';
import { INCOME_TRACK, incomeLevel, type BrassPlayer, type BrassState } from '@boardgame/game-brass-birmingham';
import { X } from 'lucide-react';
import { useT } from '../../i18n';
import { useDraftStore } from '../../store/draftStore';
import { LedgerCorners } from '../ui/LedgerCorners';
import { Medallion } from '../ui/PlayerChip';
import '../../styles/steam-hud.css';

/** The hundred spaces of the track by their level, from +30 down to -10, and the highest space of each first. */
const LEVELS = [...new Set(INCOME_TRACK)].reverse().map((level) => ({
  level,
  spaces: INCOME_TRACK.flatMap((at, space) => (at === level ? [space] : [])).reverse(),
}));

/** A player's portrait on the space their income stands at. Players who share it fan out to the left, clear of the coin. */
function Token({ player, index }: { player: BrassPlayer; index: number }) {
  const t = useT();
  const facts = `${player.displayName} · ${t('table.incomeLevel')} ${incomeLevel(player.incomeSpace)} · ${t('table.incomeSpace')} ${player.incomeSpace}`;
  return (
    <span className="income-token" role="img" aria-label={facts} title={facts} data-testid={`income-token-${player.id}`} data-space={player.incomeSpace}
      style={{ translate: `calc(-50% - ${index * 1.1}rem) -50%`, zIndex: 9 - index }}>
      <Medallion color={player.color} name={player.displayName} characterId={player.characterId} size={29} />
    </span>
  );
}

interface Props {
  state: BrassState;
  /** Whose income is brought into view. */
  activeId: string | null;
  open: boolean;
  onClose: () => void;
}

/** The income ledger, hanging from its tab in the top bar. */
export function ProgressTrack({ open, ...props }: Props) {
  return open ? <Ledger {...props} /> : null;
}

function Ledger({ state, activeId, onClose }: Omit<Props, 'open'>) {
  const t = useT();
  const active = state.players.find((p) => p.id === activeId) ?? state.players[0]!;
  const activeLevel = incomeLevel(active.incomeSpace);
  const activeRow = useRef<HTMLLIElement>(null);
  // Before the first paint, so that the ledger drops down already open at the right page.
  useLayoutEffect(() => {
    void activeRow.current?.scrollIntoView({ block: 'center' });
  }, [activeLevel]);
  useEffect(() => {
    // The page opens its menu on Escape from a window listener, which runs after this one.
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('dialog[open]') || useDraftStore.getState().draggingCardId !== null) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [onClose]);
  return (
    <>
    <div className="steam-scrim" aria-hidden />
    <section id="progress-panel" className="steam-ledger steam-income pointer-events-auto"
      data-testid="progress-track" data-expanded="true" aria-label={t('table.incomeTrack')}>
      <LedgerCorners />
      <button type="button" className="steam-close" aria-label={t('ui.close')} title={t('ui.close')} data-testid="progress-close" onClick={onClose}>
        <X size={17} strokeWidth={3} />
      </button>
      <ol className="income-rows" tabIndex={0} aria-label={t('table.incomeTrack')}>
        {LEVELS.map(({ level, spaces }) => (
          <li key={level} ref={level === activeLevel ? activeRow : undefined} className="income-row"
            data-income-level={level} data-current={level === activeLevel} data-width={spaces.length}>
            {/* The wash steps left with every level, which draws the staircase of the printed track. */}
            <span className="income-band" style={{ paddingRight: `${(Math.max(0, level) * 0.27).toFixed(2)}rem` }}>
              {spaces.map((space) => {
                const here = state.players.filter((p) => p.incomeSpace === space);
                return (
                  <span key={space} className="income-space" data-income-space={space}>
                    {space}
                    {here.map((player, i) => <Token key={player.id} player={player} index={i} />)}
                  </span>
                );
              })}
            </span>
            <span className="income-coin" data-negative={level < 0} title={`${t('table.incomeLevel')} ${level}`}>{level}</span>
          </li>
        ))}
      </ol>
    </section>
    </>
  );
}

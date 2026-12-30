import { useCallback, useRef, type ReactNode } from 'react';
import { MAIN_DECK, ROUNDS_PER_ERA, type PlayerCount } from '@boardgame/game-brass-birmingham';
import { useT } from '../../i18n';
import type { Table } from '../../store/gameStore';
import { ProgressTrack } from './ProgressTrack';
import { EraBadge } from './RightIndustryDock';
import '../../styles/steam-hud.css';

export interface SteamTopBarProps {
  table: Table;
  drawerOpen: boolean;
  /** The income ledger, which takes the place of everything else on the right. */
  progressOpen: boolean;
  onProgress(open: boolean): void;
  onToggleDrawer(): void;
  onMenu(): void;
  newMessages: number;
}

const EIGHTHS = [0, 45, 90, 135, 180, 225, 270, 315];
function Cogwheel() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="50" r="49" fill="#08090b" />
      <circle cx="50" cy="50" r="46" fill="#4a3a24" />
      <path d="M8 34A45 45 0 0 1 66 8" fill="none" stroke="#e2c993" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="50" cy="50" r="42.5" fill="#100f10" stroke="#08090b" strokeWidth="2.5" />
      <g className="cog-wheel">
        {EIGHTHS.map((turn) => (
          <path key={turn} d="M46 26 47 17.500h6L54 26z" fill="#c3ac7c" stroke="#2b1f10" strokeWidth="0.9" transform={`rotate(${turn} 50 50)`} />
        ))}
        <circle cx="50" cy="50" r="25" fill="#c3ac7c" stroke="#2b1f10" strokeWidth="1" />
        {/* The face lies lower than its rim, in the shade of the upper lip. */}
        <circle cx="50" cy="50" r="19.5" fill="#1a1613" stroke="#5f4b2c" strokeWidth="1" />
        <path d="M31.5 46A19 19 0 0 1 68.5 46" fill="none" stroke="#000" strokeOpacity="0.55" strokeWidth="2.4" />
        {EIGHTHS.filter((turn) => turn % 90 === 0).map((turn) => (
          <path key={turn} d="M48.7 31h2.600v13h-2.600z" fill="#c3ac7c" transform={`rotate(${turn + 45} 50 50)`} />
        ))}
        <circle cx="50" cy="50" r="6.5" fill="#d6c193" stroke="#2b1f10" strokeWidth="1" />
        <circle cx="50" cy="50" r="2.4" fill="#1a1613" />
      </g>
    </svg>
  );
}

const PILES = {
  deck: <><rect x="4.5" y="3" width="13" height="18" rx="1.6" transform="rotate(-9 11 12)" fill="#6f5632" /><rect x="7" y="3.5" width="13" height="18" rx="1.6" fill="#c99b4e" /><path d="M9.6 6.2h7.8v12.6H9.6z" fill="none" stroke="#4a3216" strokeWidth="1" /></>,
  place: <><rect x="5" y="2.5" width="14.5" height="19" rx="1.6" fill="#efe3c8" /><path d="M12.2 6a4 4 0 0 0-4 4c0 3 4 7.6 4 7.6s4-4.6 4-7.6a4 4 0 0 0-4-4z" fill="#22180e" /><circle cx="12.2" cy="10" r="1.6" fill="#efe3c8" /></>,
  works: <><rect x="5" y="2.5" width="14.5" height="19" rx="1.6" fill="#efe3c8" /><path d="M7.6 17.5v-7l3 2v-2l3 2V6.5h3.200v11z" fill="#22180e" /></>,
};
function Counter({ icon, title, testId, anchor, children }: {
  icon: keyof typeof PILES; title: string; testId: string; anchor?: string; children: ReactNode;
}) {
  return (
    <div title={title}>
      <dt>{anchor === 'deck' && <span className="fx-discard" data-fx-anchor="discard" aria-hidden />}<svg viewBox="0 0 24 24" role="img" aria-label={title}>{PILES[icon]}</svg></dt>
      <dd data-testid={testId} data-fx-anchor={anchor}>{children}</dd>
    </div>
  );
}

/** The era and the piles on the left, two parchment tabs on the right, and nothing but map between them. */
export function SteamTopBar({ table, drawerOpen, progressOpen, onProgress, onToggleDrawer, onMenu, newMessages }: SteamTopBarProps) {
  const t = useT();
  const progressTab = useRef<HTMLButtonElement>(null);
  const closeProgress = useCallback(() => {
    onProgress(false);
    progressTab.current?.focus();
  }, [onProgress]);
  const { state } = table;
  const players = state.players.length;
  const totalCards = MAIN_DECK.filter((card) => card.minPlayers <= players).length;
  const menuLabel = t('table.menu');
  // The ledger covers the drawer, so its tab first uncovers a drawer that is already open.
  const pressLog = () => {
    onProgress(false);
    if (!(progressOpen && drawerOpen)) onToggleDrawer();
  };
  return (
    <header className="steam-topbar steam-iron pointer-events-none">
      <div className="steam-crest pointer-events-auto">
        <button type="button" className="steam-cog" data-testid="btn-game-menu" aria-keyshortcuts="Escape"
          aria-label={menuLabel} title={menuLabel} onClick={onMenu}><Cogwheel /></button>
        <div className="steam-ribbon" data-testid="board-era" data-era={state.era}>
          <span data-testid="table-round">
            <span className="era-name">{t(`era.${state.era}`)}</span>{' '}
            <span className="round">{t('table.round', { n: state.round, m: ROUNDS_PER_ERA[players as PlayerCount] })}</span>
          </span>
          <span className="steam-swag" aria-hidden><EraBadge era={state.era} /></span>
        </div>
        <dl className="steam-counters">
          <Counter icon="deck" title={t('hand.deck')} testId="deck-count" anchor="deck">{state.drawDeck.length}/{totalCards}</Counter>
          <Counter icon="place" title={t('hand.wildLocation')} testId="wild-location-count">{state.wildLocationDeck.length}</Counter>
          <Counter icon="works" title={t('hand.wildIndustry')} testId="wild-industry-count">{state.wildIndustryDeck.length}</Counter>
        </dl>
      </div>
      <div className="steam-tabs pointer-events-auto">
        <button ref={progressTab} type="button" className="steam-tab" data-testid="progress-toggle" aria-expanded={progressOpen}
          aria-controls={progressOpen ? 'progress-panel' : undefined} onClick={() => onProgress(!progressOpen)}>{t('table.incomeTrack')}</button>
        <button type="button" className="steam-tab" data-testid="btn-drawer-toggle" aria-expanded={drawerOpen}
          title={t(drawerOpen ? 'tab.collapse' : 'tab.expand')} onClick={pressLog}>
          {t('table.log')}
          {newMessages > 0 && <span className="unread">{newMessages}</span>}
        </button>
      </div>
      <ProgressTrack state={state} activeId={table.currentId ?? table.handOwnerId} open={progressOpen} onClose={closeProgress} />
    </header>
  );
}

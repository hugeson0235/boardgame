import { useCallback, useRef, useState, type ReactNode } from 'react';
import { MAIN_DECK, ROUNDS_PER_ERA, type PlayerCount } from '@boardgame/game-brass-birmingham';
import { useT } from '../../i18n';
import type { Table } from '../../store/gameStore';
import { ProgressTrack } from './ProgressTrack';
import { EraBadge } from './RightIndustryDock';
import '../../styles/steam-hud.css';

export interface SteamTopBarProps {
  table: Table;
  drawerOpen: boolean;
  onToggleDrawer(): void;
  onMenu(): void;
  newMessages: number;
}

const EIGHTHS = [0, 45, 90, 135, 180, 225, 270, 315];
function Cogwheel() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="50" r="49" fill="#0d0906" />
      <circle cx="50" cy="50" r="45.5" fill="#6f5632" />
      <circle cx="50" cy="50" r="42.5" fill="none" stroke="#d8ba7c" strokeWidth="1.4" />
      <circle cx="50" cy="50" r="39" fill="#17110c" stroke="#0d0906" strokeWidth="2" />
      {EIGHTHS.map((turn) => (
        <circle key={turn} cx="50" cy="8" r="2.6" fill="#f6dda0" stroke="#3a230c" strokeWidth="0.9" transform={`rotate(${turn + 22.5} 50 50)`} />
      ))}
      <g className="cog-wheel">
        {EIGHTHS.map((turn) => (
          <path key={turn} d="M44.5 27 46 16.5h8L55.5 27z" fill="#dfcba0" stroke="#4a3216" strokeWidth="1" transform={`rotate(${turn} 50 50)`} />
        ))}
        <circle cx="50" cy="50" r="24.5" fill="#e8d7b0" stroke="#4a3216" strokeWidth="1.2" />
        <circle cx="50" cy="50" r="17.5" fill="#2a1d12" stroke="#7d6238" strokeWidth="1.2" />
        {EIGHTHS.filter((turn) => turn % 90 === 0).map((turn) => (
          <path key={turn} d="M47.6 33h4.8v12h-4.8z" fill="#e8d7b0" transform={`rotate(${turn + 45} 50 50)`} />
        ))}
        <circle cx="50" cy="50" r="7.5" fill="#e8d7b0" stroke="#4a3216" strokeWidth="1" />
        <circle cx="50" cy="50" r="3" fill="#2a1d12" />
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
      <dt><svg viewBox="0 0 24 24" role="img" aria-label={title}>{PILES[icon]}</svg></dt>
      <dd data-testid={testId} data-fx-anchor={anchor}>{children}</dd>
    </div>
  );
}

/** The era and the piles on the left, two parchment tabs on the right, and nothing but map between them. */
export function SteamTopBar({ table, drawerOpen, onToggleDrawer, onMenu, newMessages }: SteamTopBarProps) {
  const t = useT();
  const [progressOpen, setProgressOpen] = useState(false);
  const progressTab = useRef<HTMLButtonElement>(null);
  const closeProgress = useCallback(() => {
    setProgressOpen(false);
    progressTab.current?.focus();
  }, []);
  const { state } = table;
  const players = state.players.length;
  const totalCards = MAIN_DECK.filter((card) => card.minPlayers <= players).length;
  const menuLabel = `${t('table.menu')} (Esc)`;
  // The ledger covers the drawer, so its tab first uncovers a drawer that is already open.
  const pressLog = () => {
    setProgressOpen(false);
    if (!(progressOpen && drawerOpen)) onToggleDrawer();
  };
  return (
    <header className="steam-topbar steam-iron pointer-events-none">
      <div className="steam-crest pointer-events-auto">
        <button type="button" className="steam-cog" data-testid="btn-game-menu" aria-keyshortcuts="Escape"
          aria-label={menuLabel} title={menuLabel} onClick={onMenu}><Cogwheel /></button>
        <div className="steam-ribbon" data-testid="board-era" data-era={state.era}>
          <span data-testid="table-round">
            <span className="era-name">{t(`era.${state.era}`)}</span><span className="dot"> · </span>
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
          aria-controls={progressOpen ? 'progress-panel' : undefined} onClick={() => setProgressOpen(!progressOpen)}>{t('table.incomeTrack')}</button>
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

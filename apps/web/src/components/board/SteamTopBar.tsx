import { useCallback, useRef, useState, type ReactNode } from 'react';
import { MAIN_DECK, ROUNDS_PER_ERA, type PlayerCount } from '@boardgame/game-brass-birmingham';
import { LayoutGrid, Lightbulb, LightbulbOff, Pause, Play, Redo2, Trophy, Undo2 } from 'lucide-react';
import { useLocale, useT } from '../../i18n';
import { useGameStore, type Table } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { LegendPopover } from './LegendPopover';
import { ProgressTrack } from './ProgressTrack';
import { EraBadge } from './RightIndustryDock';
import '../../styles/steam-hud.css';

export interface SteamTopBarProps {
  table: Table;
  drawerOpen: boolean;
  onToggleDrawer(): void;
  onMenu(): void;
  onMat(): void;
  newMessages: number;
  tacticalButtons?: ReactNode;
}

const EIGHTHS = [0, 45, 90, 135, 180, 225, 270, 315];
function Cogwheel() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="50" r="49" fill="#0d0906" />
      <circle cx="50" cy="50" r="45.5" fill="#8a6430" />
      <circle cx="50" cy="50" r="42.5" fill="none" stroke="#f0d595" strokeWidth="1.4" />
      <circle cx="50" cy="50" r="39" fill="#17110c" stroke="#0d0906" strokeWidth="2" />
      {EIGHTHS.map((turn) => (
        <circle key={turn} cx="50" cy="8" r="2.6" fill="#f6dda0" stroke="#3a230c" strokeWidth="0.9" transform={`rotate(${turn + 22.5} 50 50)`} />
      ))}
      <g className="cog-wheel">
        {EIGHTHS.map((turn) => (
          <path key={turn} d="M44.5 27 46 16.5h8L55.5 27z" fill="#dfcba0" stroke="#4a3216" strokeWidth="1" transform={`rotate(${turn} 50 50)`} />
        ))}
        <circle cx="50" cy="50" r="24.5" fill="#e8d7b0" stroke="#4a3216" strokeWidth="1.2" />
        <circle cx="50" cy="50" r="17.5" fill="#2a1d12" stroke="#a57c3f" strokeWidth="1.2" />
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
  deck: <><rect x="4.5" y="3" width="13" height="18" rx="1.6" transform="rotate(-9 11 12)" fill="#8a6430" /><rect x="7" y="3.5" width="13" height="18" rx="1.6" fill="#c99b4e" /><path d="M9.6 6.2h7.8v12.6H9.6z" fill="none" stroke="#4a3216" strokeWidth="1" /></>,
  discard: <><rect x="4" y="4.5" width="12.5" height="17" rx="1.6" transform="rotate(-15 10 13)" fill="#77705f" /><rect x="7.5" y="3.5" width="12.5" height="17" rx="1.6" transform="rotate(8 14 12)" fill="#d5cab0" /><path d="m11 9 5.6 5.8m.3-5.4-6.2 5" stroke="#8c2a1a" strokeWidth="1.7" /></>,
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

function Tool({ label, testId, onClick, disabled, shortcut, children }: {
  label: string; testId: string; onClick(): void; disabled?: boolean; shortcut?: string; children: ReactNode;
}) {
  return (
    <button type="button" className="brass-tool" aria-label={label} title={label} data-testid={testId}
      aria-keyshortcuts={shortcut} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

function Status({ table }: { table: Table }) {
  const t = useT();
  const online = useGameStore((s) => s.online);
  const room = online?.room;
  const { state, mode, currentId } = table;
  const current = state.players.find((p) => p.id === currentId);
  const mine = mode === 'online' && current?.id === online?.you?.id;
  const left = state.actionsRemaining;
  const who = state.gameOver ? t('table.gameOver') : !current ? ''
    : mine ? t('table.yourTurn') : t('table.turnOf', { name: current.displayName });
  const actions = current && !state.gameOver
    ? ` · ${left === 1 ? t('table.actionLeft') : t('table.actionsLeft', { n: left })}` : '';
  const where = [
    t(`mode.${mode}`), room && t(room.mode === 'ranked' ? 'setup.ranked' : 'setup.casual'), room?.code,
    room && room.spectatorCount > 0 && t('room.spectators', { n: room.spectatorCount }),
  ].filter(Boolean).join(' · ');
  return (
    <div className="steam-status">
      <div className="turn" data-testid="table-turn" aria-live="polite" title={who + actions}><span className="truncate">{who}</span>{actions && <span className="shrink-0">{actions}</span>}</div>
      <div className="mode" data-testid="table-mode" title={where}>{where}</div>
    </div>
  );
}

function Tools({ table, onMat, children }: { table: Table; onMat(): void; children?: ReactNode }) {
  const t = useT();
  const { local, online, undo, redo, send, showScoreboard } = useGameStore();
  const { hintsEnabled, toggleHints, toast } = useUiStore();
  const { state, mode } = table;
  const room = online?.room;

  async function request(event: 'undo:request' | 'game:resume' | 'game:pause') {
    const outcome = await send(event);
    if (!outcome.ok) toast(outcome.error, 'error');
  }

  return (
    <div className="steam-tools">
      {children}
      {state.gameOver && <Tool label={t('score.show')} testId="btn-show-score" onClick={() => showScoreboard('final')}><Trophy size={17} /></Tool>}
      {local && mode !== 'replay' && (
        <>
          <Tool label={t('table.undo')} testId="btn-undo" disabled={local.step === 0 && local.past.length === 0} onClick={undo}><Undo2 size={18} /></Tool>
          <Tool label={t('table.redo')} testId="btn-redo" disabled={local.step >= local.doc.actions.length && local.future.length === 0} onClick={redo}><Redo2 size={18} /></Tool>
        </>
      )}
      {room?.mode === 'casual' && online?.you?.role === 'player' && !state.gameOver && (
        <>
          <Tool label={t('table.requestUndo')} testId="btn-request-undo" disabled={room.undo !== null || online.game?.seq === 0 || room.status !== 'playing'} onClick={() => void request('undo:request')}><Undo2 size={18} /></Tool>
          {room.status === 'paused'
            ? <Tool label={t('table.resume')} testId="btn-resume" onClick={() => void request('game:resume')}><Play size={17} /></Tool>
            : <Tool label={t('table.pause')} testId="btn-pause" onClick={() => void request('game:pause')}><Pause size={17} /></Tool>}
        </>
      )}
      {mode !== 'replay' && mode !== 'spectator' && (
        <Tool label={t(hintsEnabled ? 'table.hintsOff' : 'table.hintsOn')} testId="btn-toggle-hints" onClick={toggleHints}>{hintsEnabled ? <Lightbulb size={17} /> : <LightbulbOff size={17} />}</Tool>
      )}
      <Tool label={`${t('hand.openMat')} (M)`} testId="btn-open-mat-modal" shortcut="M" onClick={onMat}><LayoutGrid size={17} /></Tool>
      <LegendPopover />
    </div>
  );
}

/** The iron rail along the top edge. The map stays draggable between its clusters. */
export function SteamTopBar({ table, drawerOpen, onToggleDrawer, onMenu, onMat, newMessages, tacticalButtons }: SteamTopBarProps) {
  const t = useT();
  const locale = useLocale();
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
  const incomeTab = locale === 'ko' ? '수입 트랙' : 'Income track';
  return (
    <header className="steam-topbar steam-iron pointer-events-none">
      <div className="steam-crest pointer-events-auto">
        <button type="button" className="steam-cog" data-testid="btn-game-menu" aria-keyshortcuts="Escape"
          aria-label={menuLabel} title={menuLabel} onClick={onMenu}><Cogwheel /></button>
        <div className="steam-ribbon">
          <span data-testid="table-round">
            <span className="era-name">{t(`era.${state.era}`)}</span><span className="dot"> · </span>
            <span className="round">{t('table.round', { n: state.round, m: ROUNDS_PER_ERA[players as PlayerCount] })}</span>
          </span>
          <span className="steam-swag" aria-hidden><EraBadge era={state.era} /></span>
        </div>
        <dl className="steam-counters">
          <Counter icon="deck" title={t('hand.deck')} testId="deck-count" anchor="deck">{state.drawDeck.length}/{totalCards}</Counter>
          <Counter icon="discard" title={t('hand.discard')} testId="discard-count" anchor="discard">{state.players.reduce((sum, p) => sum + p.discardPile.length, 0)}</Counter>
          <Counter icon="place" title={t('hand.wildLocation')} testId="wild-location-count">{state.wildLocationDeck.length}</Counter>
          <Counter icon="works" title={t('hand.wildIndustry')} testId="wild-industry-count">{state.wildIndustryDeck.length}</Counter>
        </dl>
      </div>
      <div className="steam-command steam-frame pointer-events-auto">
        <Status table={table} />
        <Tools table={table} onMat={onMat}>{tacticalButtons}</Tools>
      </div>
      <div className="steam-tabs pointer-events-auto">
        <button ref={progressTab} type="button" className="steam-tab" data-testid="progress-toggle" aria-expanded={progressOpen}
          aria-controls={progressOpen ? 'progress-panel' : undefined} onClick={() => setProgressOpen(!progressOpen)}>{incomeTab}</button>
        <button type="button" className="steam-tab" data-testid="btn-drawer-toggle" aria-expanded={drawerOpen}
          title={t(drawerOpen ? 'tab.collapse' : 'tab.expand')} onClick={onToggleDrawer}>
          {locale === 'ko' ? '게임 기록' : 'Game log'}
          {newMessages > 0 && <span className="unread">{newMessages}</span>}
        </button>
      </div>
      <ProgressTrack state={state} open={progressOpen} onClose={closeProgress} />
    </header>
  );
}

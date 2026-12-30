import { useEffect, useRef } from 'react';
import {
  CloudRain, Download, EyeOff, FlaskConical, History, Languages, Lightbulb, LogOut, MoonStar, Music, Pause, Play, Redo2, Sparkles,
  Trophy, Undo2, Video, Volume2, Waypoints, type LucideIcon,
} from 'lucide-react';
import { useT } from '../../i18n';
import type { NetworkOverlayMode } from '../../lib/networkReach';
import { toastError, useAuthStore } from '../../store/authStore';
import { canRedo, canUndo, useGameStore, type Table } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { Modal } from '../ui/Modal';
import '../../styles/title.css';

function Switch({ Icon, label, on, testId, onClick }: {
  Icon: LucideIcon; label: string; on: boolean; testId: string; onClick(): void;
}) {
  return (
    <button type="button" role="switch" aria-checked={on} className="menu-row" data-testid={testId} onClick={onClick}>
      <Icon size={17} aria-hidden className="shrink-0 text-accent-text" />
      <span className="flex-1">{label}</span>
      <span aria-hidden className="menu-switch" />
    </button>
  );
}

/** A setting with two named values; pressing it swaps them. */
function Choice({ Icon, label, values, picked, testId, onClick }: {
  Icon: LucideIcon; label: string; values: [string, string]; picked: 0 | 1; testId: string; onClick(): void;
}) {
  return (
    <button type="button" className="menu-row" aria-label={`${label}: ${values[picked]}`} data-testid={testId} onClick={onClick}>
      <Icon size={17} aria-hidden className="shrink-0 text-accent-text" />
      <span className="flex-1">{label}</span>
      <span className="menu-choice">
        {values.map((value, i) => <span key={value} data-picked={i === picked}>{value}</span>)}
      </span>
    </button>
  );
}

/** Something done at once. Whatever changes the table closes the menu, so that the change is seen. */
function Command({ Icon, label, testId, disabled, shortcut, onClick }: {
  Icon: LucideIcon; label: string; testId: string; disabled?: boolean; shortcut?: string; onClick(): void;
}) {
  return (
    <button type="button" className="menu-row" data-testid={testId} disabled={disabled} aria-keyshortcuts={shortcut} onClick={onClick}>
      <Icon size={17} aria-hidden className="shrink-0 text-accent-text" />{label}
    </button>
  );
}

interface Props {
  open: boolean;
  onClose(): void;
  table: Table;
  networkMode: NetworkOverlayMode;
  onCycleNetwork(): void;
  /** Plays the turn before this one again, or null when there is none. */
  onReplayTurn: (() => void) | null;
}

/** The pause menu at the table. Every control that is not a piece of the game lives here, off the map. */
export function GameMenuModal(props: Props) {
  return props.open ? <GameMenu {...props} /> : null;
}

function GameMenu({ onClose, table, networkMode, onCycleNetwork, onReplayTurn }: Props) {
  const t = useT();
  const ui = useUiStore();
  const resume = useRef<HTMLButtonElement>(null);
  // Runs after the dialog has opened and focused its close button.
  useEffect(() => resume.current?.focus(), []);
  const changeLocale = useAuthStore((s) => s.changeLocale);
  const { local, online, undo, redo, send, showScoreboard, branchToSandbox, exportReplay, disconnect } = useGameStore();
  const room = online?.room;
  const isHotseat = table.mode === 'hotseat';
  const casualSeat = room?.mode === 'casual' && online?.you?.role === 'player';
  const canExport = local !== null || table.state.gameOver || casualSeat;
  const percent = `${Math.round(ui.masterVolume * 100)}%`;
  const where = [
    t(`mode.${table.mode}`), room && t(room.mode === 'ranked' ? 'setup.ranked' : 'setup.casual'),
    room?.code && `${t('room.code')} ${room.code}`,
    room && room.spectatorCount > 0 && t('room.spectators', { n: room.spectatorCount }),
  ].filter(Boolean).join(' · ');
  const leaving = (act: () => void) => () => { act(); onClose(); };
  const request = (event: 'undo:request' | 'game:resume' | 'game:pause') => leaving(() => {
    void send(event).then((outcome) => { if (!outcome.ok) ui.toast(outcome.error, 'error'); });
  });

  return (
    <Modal title={t('gameMenu.title')} onClose={onClose} width="48rem" testId="game-menu-modal">
      <div className="brass-dialog grid gap-5">
        <p className="-mt-3 text-sm text-muted" data-testid="table-mode">{where}</p>
        <button ref={resume} type="button" className="btn btn-primary min-h-12 w-full text-base" data-testid="btn-menu-resume" onClick={onClose}>
          <Play size={17} />{t('gameMenu.resume')}
        </button>
        <div className="menu-columns">
          <section>
            <h3 className="dialog-heading">{t('gameMenu.tableTools')}</h3>
            {table.state.gameOver && <Command Icon={Trophy} label={t('score.show')} testId="btn-show-score" onClick={leaving(() => showScoreboard('final'))} />}
            {local && table.mode !== 'replay' && (
              <div className="menu-pair">
                <Command Icon={Undo2} label={t('table.undo')} testId="btn-undo" shortcut="Control+Z" disabled={!canUndo(local)} onClick={leaving(undo)} />
                <Command Icon={Redo2} label={t('table.redo')} testId="btn-redo" shortcut="Control+Shift+Z" disabled={!canRedo(local)} onClick={leaving(redo)} />
              </div>
            )}
            {casualSeat && !table.state.gameOver && (
              <div className="menu-pair">
                <Command Icon={Undo2} label={t('table.requestUndo')} testId="btn-request-undo"
                  disabled={room.undo !== null || online.game?.seq === 0 || room.status !== 'playing'} onClick={request('undo:request')} />
                {room.status === 'paused'
                  ? <Command Icon={Play} label={t('table.resume')} testId="btn-resume" onClick={request('game:resume')} />
                  : <Command Icon={Pause} label={t('table.pause')} testId="btn-pause" onClick={request('game:pause')} />}
              </div>
            )}
            {onReplayTurn && <Command Icon={History} label={t('table.replayTurn')} testId="btn-replay-turn" onClick={leaving(onReplayTurn)} />}
            {table.mode !== 'replay' && table.mode !== 'spectator' && (
              <Switch Icon={Lightbulb} label={t('table.hints')} on={ui.hintsEnabled} testId="btn-toggle-hints" onClick={ui.toggleHints} />
            )}
            <button type="button" className="menu-row" aria-keyshortcuts="N" data-testid="btn-network-overlay" data-mode={networkMode} onClick={onCycleNetwork}>
              <Waypoints size={17} aria-hidden className="shrink-0 text-accent-text" />
              <span className="flex-1">{t('board.networkOverlay')} (N)</span>
              <span className="menu-value">{t(`board.network.${networkMode}`)}</span>
            </button>
            {isHotseat && (
              <Switch
                Icon={EyeOff}
                label={t('gameMenu.curtain')}
                on={ui.hotseatCurtainEnabled}
                testId="btn-toggle-curtain"
                onClick={() => ui.setCurtain(!ui.hotseatCurtainEnabled)}
              />
            )}
            {isHotseat && <Command Icon={FlaskConical} label={t('table.openSandbox')} testId="btn-open-in-sandbox" onClick={leaving(branchToSandbox)} />}
            {canExport && <Command Icon={Download} label={t('table.exportJson')} testId="btn-export-table" onClick={() => { exportReplay().catch(toastError); }} />}
          </section>
          <div className="grid content-start gap-5">
            <section>
              <h3 className="dialog-heading">{t('gameMenu.audio')}</h3>
              <Switch Icon={Music} label={t('gameMenu.music')} on={ui.musicEnabled} testId="menu-music-toggle" onClick={ui.toggleMusic} />
              <Switch Icon={Volume2} label={t('gameMenu.sfx')} on={ui.soundEnabled} testId="nav-sound-toggle" onClick={ui.toggleSound} />
              <Switch Icon={CloudRain} label={t('gameMenu.ambient')} on={ui.ambientEnabled} testId="menu-ambient-toggle" onClick={ui.toggleAmbient} />
              <Switch Icon={Sparkles} label={t('gameMenu.ambientFx')} on={ui.ambientFxEnabled} testId="menu-fx-toggle" onClick={ui.toggleAmbientFx} />
              <label className="menu-row">
                <span className="shrink-0">{t('gameMenu.volume')}</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={ui.masterVolume}
                  aria-valuetext={percent}
                  className="min-w-0 flex-1 accent-[var(--accent)]"
                  data-testid="menu-volume"
                  onChange={(e) => ui.setMasterVolume(e.target.valueAsNumber)}
                />
                <span className="w-11 text-right text-muted" data-testid="menu-volume-value">{percent}</span>
              </label>
            </section>
            <section>
              <h3 className="dialog-heading">{t('gameMenu.display')}</h3>
              <Choice
                Icon={MoonStar}
                label={t('gameMenu.theme')}
                values={[t('gameMenu.night'), t('gameMenu.day')]}
                picked={ui.theme === 'night' ? 0 : 1}
                testId="nav-theme-toggle"
                onClick={ui.toggleTheme}
              />
              <Choice
                Icon={Languages}
                label={t('gameMenu.language')}
                values={['한국어', 'EN']}
                picked={ui.locale === 'ko' ? 0 : 1}
                testId="nav-lang-toggle"
                onClick={() => changeLocale(ui.locale === 'ko' ? 'en' : 'ko')}
              />
              <Switch Icon={Video} label={t('gameMenu.autoCamera')} on={ui.autoCameraEnabled} testId="menu-camera-toggle" onClick={ui.toggleAutoCamera} />
            </section>
          </div>
        </div>
        <button
          type="button"
          className="btn menu-leave min-h-11 w-full"
          data-testid="btn-leave-table"
          onClick={() => { disconnect(); onClose(); ui.navigate({ view: 'hub' }); }}
        >
          <LogOut size={16} />{t('gameMenu.leaveTitle')}
        </button>
      </div>
    </Modal>
  );
}

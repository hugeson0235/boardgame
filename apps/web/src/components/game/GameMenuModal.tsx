import { useEffect, useRef } from 'react';
import {
  CloudRain, EyeOff, Languages, LogOut, MoonStar, Music, Pause, Play, SlidersHorizontal, Trophy, Undo2, Video, Volume2, type LucideIcon,
} from 'lucide-react';
import { useT } from '../../i18n';
import { useAuthStore } from '../../store/authStore';
import { useGameStore, type Table } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { SteamModal } from '../ui/SteamModal';
import '../../styles/steam-bottom.css';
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

interface Props {
  open: boolean;
  onClose(): void;
  table: Table;
}

/** The pause menu at the table: sound, view and the way out. What works on the record of the game is in the log. */
export function GameMenuModal(props: Props) {
  return props.open ? <GameMenu {...props} /> : null;
}

function GameMenu({ onClose, table }: Props) {
  const t = useT();
  const ui = useUiStore();
  const resume = useRef<HTMLButtonElement>(null);
  // Runs after the dialog has opened and focused its close button.
  useEffect(() => resume.current?.focus(), []);
  const changeLocale = useAuthStore((s) => s.changeLocale);
  const { online, send, showScoreboard, disconnect } = useGameStore();
  const room = online?.room;
  const isCasualSeat = room?.mode === 'casual' && online?.you?.role === 'player';
  const percent = `${Math.round(ui.masterVolume * 100)}%`;
  const leaving = (act: () => void) => () => { act(); onClose(); };
  const request = (event: 'undo:request' | 'game:resume' | 'game:pause') => leaving(() => {
    void send(event).then((outcome) => { if (!outcome.ok) ui.toast(outcome.error, 'error'); });
  });

  return (
    <SteamModal title={t('gameMenu.title')} onClose={onClose} surface="iron" width="43rem" testId="game-menu-modal">
      {room && (
        <p className="menu-where" data-testid="table-mode">
          {[
            t(room.mode === 'ranked' ? 'setup.ranked' : 'setup.casual'),
            `${t('room.code')} ${room.code}`,
            room.spectatorCount > 0 && t('room.spectators', { n: room.spectatorCount }),
          ].filter(Boolean).join(' · ')}
        </p>
      )}
      <button ref={resume} type="button" className="steam-pill menu-pill" data-testid="btn-menu-resume" onClick={onClose}>
        <Play size={17} aria-hidden />{t('gameMenu.resume')}
      </button>
      <section aria-label={t('gameMenu.settings')} className="menu-grid">
        <div>
          <label className="menu-row">
            <SlidersHorizontal size={17} aria-hidden className="shrink-0 text-accent-text" />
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
          <Switch Icon={Music} label={t('gameMenu.music')} on={ui.musicEnabled} testId="menu-music-toggle" onClick={ui.toggleMusic} />
          <Switch Icon={Volume2} label={t('gameMenu.sfx')} on={ui.soundEnabled} testId="nav-sound-toggle" onClick={ui.toggleSound} />
          <Switch Icon={CloudRain} label={t('gameMenu.ambient')} on={ui.ambientEnabled} testId="menu-ambient-toggle" onClick={ui.toggleAmbient} />
        </div>
        <div>
          <Choice
            Icon={MoonStar}
            label={t('gameMenu.theme')}
            values={[t('gameMenu.night'), t('gameMenu.day')]}
            picked={ui.theme === 'night' ? 0 : 1}
            testId="nav-theme-toggle"
            onClick={ui.toggleTheme}
          />
          {/* Named in the language being read, which therefore always comes first. */}
          <Choice
            Icon={Languages}
            label={t('gameMenu.language')}
            values={[t('language.this'), t('language.other')]}
            picked={0}
            testId="nav-lang-toggle"
            onClick={() => changeLocale(ui.locale === 'ko' ? 'en' : 'ko')}
          />
          <Switch Icon={Video} label={t('gameMenu.autoCamera')} on={ui.autoCameraEnabled} testId="menu-camera-toggle" onClick={ui.toggleAutoCamera} />
          {table.mode === 'hotseat' && (
            <Switch
              Icon={EyeOff}
              label={t('gameMenu.curtain')}
              on={ui.hotseatCurtainEnabled}
              testId="btn-toggle-curtain"
              onClick={() => ui.setCurtain(!ui.hotseatCurtainEnabled)}
            />
          )}
        </div>
      </section>
      {isCasualSeat && !table.state.gameOver && (
        <div className="menu-votes">
          <button type="button" className="btn" data-testid="btn-request-undo"
            disabled={room.undo !== null || online.game?.seq === 0 || room.status !== 'playing'} onClick={request('undo:request')}>
            <Undo2 size={16} aria-hidden />{t('table.requestUndo')}
          </button>
          {room.status === 'paused' ? (
            <button type="button" className="btn" data-testid="btn-resume" onClick={request('game:resume')}>
              <Play size={16} aria-hidden />{t('table.resume')}
            </button>
          ) : (
            <button type="button" className="btn" data-testid="btn-pause" onClick={request('game:pause')}>
              <Pause size={16} aria-hidden />{t('table.pause')}
            </button>
          )}
        </div>
      )}
      {table.state.gameOver && (
        <button type="button" className="steam-pill menu-pill menu-score" data-testid="btn-show-score" onClick={leaving(() => showScoreboard('final'))}>
          <Trophy size={16} aria-hidden />{t('score.show')}
        </button>
      )}
      <button
        type="button"
        className="steam-pill steam-pill-red menu-pill"
        data-testid="btn-leave-table"
        onClick={() => { disconnect(); onClose(); ui.navigate({ view: 'hub' }); }}
      >
        <LogOut size={16} aria-hidden />{t('gameMenu.leaveTitle')}
      </button>
    </SteamModal>
  );
}

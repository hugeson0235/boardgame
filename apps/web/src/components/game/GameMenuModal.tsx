import { useEffect, useRef } from 'react';
import { CloudRain, Download, EyeOff, FlaskConical, Languages, LogOut, MoonStar, Music, Play, Sparkles, Video, Volume2, type LucideIcon } from 'lucide-react';
import { useT } from '../../i18n';
import { toastError, useAuthStore } from '../../store/authStore';
import { useGameStore, type Table } from '../../store/gameStore';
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

interface Props {
  open: boolean;
  onClose(): void;
  table: Table;
}

/** The pause menu at the table: everything the hidden site header used to hold, plus the way out. */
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
  const { local, online, branchToSandbox, exportReplay, disconnect } = useGameStore();
  const isHotseat = table.mode === 'hotseat';
  const casualSeat = online?.room?.mode === 'casual' && online.you?.role === 'player';
  const canExport = local !== null || table.state.gameOver || casualSeat;
  const percent = `${Math.round(ui.masterVolume * 100)}%`;

  return (
    <Modal title={t('gameMenu.title')} onClose={onClose} width="28rem" testId="game-menu-modal">
      <div className="brass-dialog grid gap-5">
        <button ref={resume} type="button" className="btn btn-primary min-h-12 w-full text-base" data-testid="btn-menu-resume" onClick={onClose}>
          <Play size={17} />{t('gameMenu.resume')}
        </button>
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
        {(isHotseat || canExport) && (
          <section>
            <h3 className="dialog-heading">{t('gameMenu.tableTools')}</h3>
            {isHotseat && (
              <Switch
                Icon={EyeOff}
                label={t('gameMenu.curtain')}
                on={ui.hotseatCurtainEnabled}
                testId="btn-toggle-curtain"
                onClick={() => ui.setCurtain(!ui.hotseatCurtainEnabled)}
              />
            )}
            {isHotseat && (
              <button type="button" className="menu-row" data-testid="btn-open-in-sandbox" onClick={() => { branchToSandbox(); onClose(); }}>
                <FlaskConical size={17} aria-hidden className="shrink-0 text-accent-text" />{t('table.openSandbox')}
              </button>
            )}
            {canExport && (
              <button type="button" className="menu-row" data-testid="btn-export-table" onClick={() => exportReplay().catch(toastError)}>
                <Download size={17} aria-hidden className="shrink-0 text-accent-text" />{t('table.exportJson')}
              </button>
            )}
          </section>
        )}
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

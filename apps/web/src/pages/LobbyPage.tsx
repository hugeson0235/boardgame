import { useState, type ReactNode } from 'react';
import { BRASS_BIRMINGHAM_METADATA } from '@boardgame/game-brass-birmingham';
import { FlaskConical, Globe, RotateCcw, ScrollText, Trophy, Users, type LucideIcon } from 'lucide-react';
import { portraitUrl } from '../components/ui/PlayerChip';
import { LocalSetupModal, OnlineMultiplayerModal, SandboxReplayModal, useRooms } from '../components/ui/TitleModals';
import { UtilityControls } from '../components/ui/TopNav';
import { useLocale, useT } from '../i18n';
import { playerColor } from '../lib/colors';
import { loadSession } from '../lib/session';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import '../styles/title.css';

const FAN = [
  { x: 74, angle: -14 }, { x: 214, angle: 14 }, { x: 144, angle: 0 },
];
const FACES = [
  { id: 'arkwright', color: 'red', x: 58, y: 118 }, { id: 'tinsley', color: 'yellow', x: 116, y: 136 },
  { id: 'watt', color: 'purple', x: 174, y: 136 }, { id: 'coade', color: 'white', x: 232, y: 118 },
];

/** Three card backs fanned behind four of the industrialists. */
function GameArt() {
  return (
    <svg viewBox="0 0 290 168" className="h-full w-full" preserveAspectRatio="xMidYMid meet" aria-hidden>
      <defs><clipPath id="face"><circle r="25" /></clipPath></defs>
      {FAN.map(({ x, angle }) => (
        <g key={x} transform={`translate(${x} 82) rotate(${angle})`}>
          <rect x="-48" y="-62" width="99" height="132" rx="6" fill="#000" opacity="0.45" />
          <image href="/assets/card-back.webp" x="-49.5" y="-66" width="99" height="132" />
        </g>
      ))}
      {FACES.map(({ id, color, x, y }) => (
        <g key={id} transform={`translate(${x} ${y})`}>
          <circle cy="2" r="30" fill="#000" opacity="0.4" />
          <circle r="29.5" fill="var(--brass-hi)" stroke="var(--brass-lo)" strokeWidth="1.5" />
          <circle r="26.8" fill={playerColor(color)} />
          <image href={portraitUrl(id)} x="-25" y="-25" width="50" height="50" clipPath="url(#face)" />
        </g>
      ))}
    </svg>
  );
}

const TEETH = Array.from({ length: 20 }, (_, i) => i * 18);

/** The maker's mark: a brass cog around the initial. */
function Crest() {
  return (
    <svg viewBox="-50 -50 100 100" className="title-crest" aria-hidden>
      <defs>
        <linearGradient id="crest-brass" x2="0.6" y2="1">
          <stop stopColor="#f6e2ac" /><stop offset="0.45" stopColor="#c59b52" /><stop offset="1" stopColor="#6f5023" />
        </linearGradient>
      </defs>
      {TEETH.map((angle) => <rect key={angle} x="-4.5" y="-49" width="9" height="12" rx="1.5" fill="url(#crest-brass)" transform={`rotate(${angle})`} />)}
      <circle r="41" fill="url(#crest-brass)" />
      <circle r="34" fill="#14171c" stroke="#3a270a" strokeWidth="1.5" />
      <circle r="30" fill="none" stroke="#c59b52" strokeWidth="1" />
      <path d="M-27-13h54M-27 13h54" stroke="#c59b52" strokeWidth="0.8" opacity="0.55" />
      <text y="13.5" textAnchor="middle" fontSize="38" className="display" fill="url(#crest-brass)">B</text>
    </svg>
  );
}

function Filigree() {
  return (
    <svg viewBox="0 0 360 18" className="title-filigree" fill="none" stroke="currentColor" aria-hidden>
      <path d="M0 9h142M218 9h142" strokeWidth="1.5" />
      <path d="M22 13h112M226 13h112" strokeWidth="0.75" />
      <path d="M142 9c8-9 18-8 18-2s-9 5-8 1M218 9c-8-9-18-8-18-2s9 5 8 1" strokeWidth="1.25" />
      <path d="M180 1.5l8 7.5-8 7.5-8-7.5z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** One corner of the double-rule frame: two brass rules crossing in a square knot. */
function Corner({ at }: { at: 'tl' | 'tr' | 'bl' | 'br' }) {
  return (
    <svg viewBox="0 0 72 72" className={`title-corner title-corner-${at}`} fill="none" stroke="currentColor" aria-hidden>
      <path d="M1 71V1h70" strokeWidth="2" />
      <path d="M7 71V22H22V7h49" strokeWidth="1" />
      <path d="M1 15h14V1" strokeWidth="1.5" />
    </svg>
  );
}

interface ItemProps {
  testId: string;
  Icon: LucideIcon;
  label: string;
  detail?: string;
  badge?: string | null;
  variant?: 'primary' | 'minor';
  opensDialog?: boolean;
  onClick(): void;
}
function MenuItem({ testId, Icon, label, detail, badge, variant, opensDialog, onClick }: ItemProps) {
  return (
    <li>
      <button type="button" className="title-item" data-variant={variant} data-testid={testId} aria-haspopup={opensDialog ? 'dialog' : undefined} onClick={onClick}>
        <Icon size={variant === 'minor' ? 18 : 22} aria-hidden className="title-item-icon" />
        <span className="min-w-0 flex-1">
          <span className="title-item-label">{label}</span>
          {detail && <span className="title-item-detail">{detail}</span>}
        </span>
        {badge && <span className="title-item-badge" data-testid="menu-online-badge">{badge}</span>}
      </button>
    </li>
  );
}

type Dialog = 'local' | 'online' | 'sandbox';

/** The title screen. `ambientSlot` sits between the painted map and the menu, and never takes the pointer. */
export function LobbyPage({ ambientSlot }: { ambientSlot?: ReactNode } = {}) {
  const t = useT();
  const locale = useLocale();
  const navigate = useUiStore((s) => s.navigate);
  const resumeLocal = useGameStore((s) => s.resumeLocal);
  const [saved] = useState(loadSession);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const roomCount = useRooms(dialog === 'online').data?.rooms.length ?? 0;
  const close = () => setDialog(null);
  const { name, minPlayers, maxPlayers, estimatedMinutes } = BRASS_BIRMINGHAM_METADATA;

  return (
    <main className="title-screen" data-testid="page-hub">
      <div className="title-stage" aria-hidden>
        <div className="title-map"><div className="title-lights" /></div>
        <div className="title-scrim" />
        {ambientSlot && <div className="title-ambient">{ambientSlot}</div>}
      </div>
      <div className="title-scroll">
        <div className="title-utilities table-tones"><UtilityControls /></div>
        <div className="title-column">
          <header>
            <Crest />
            <h1 className="title-name" lang={locale}>{name[locale]}</h1>
            <Filigree />
            <p className="title-subtitle">{t('menu.subtitle')}</p>
          </header>
          <nav aria-label={t('menu.label')}>
            <ul className="title-menu">
              {saved && (
                <MenuItem
                  testId="btn-resume-local"
                  Icon={RotateCcw}
                  variant="primary"
                  label={t('menu.resume')}
                  detail={t('hub.resumeDetail', { mode: t(`mode.${saved.mode}`), n: saved.step })}
                  onClick={() => { if (resumeLocal()) navigate({ view: 'play' }); }}
                />
              )}
              <MenuItem testId="menu-local" Icon={Users} label={t('menu.local')} detail={t('menu.localDesc')} opensDialog onClick={() => setDialog('local')} />
              <MenuItem
                testId="menu-online"
                Icon={Globe}
                label={t('menu.online')}
                detail={t('menu.onlineDesc')}
                badge={roomCount > 0 ? t('menu.roomsActive', { n: roomCount }) : null}
                opensDialog
                onClick={() => setDialog('online')}
              />
              <MenuItem testId="menu-sandbox" Icon={FlaskConical} label={t('menu.sandbox')} detail={t('menu.sandboxDesc')} opensDialog onClick={() => setDialog('sandbox')} />
              <MenuItem testId="nav-history" Icon={ScrollText} variant="minor" label={t('menu.history')} onClick={() => navigate({ view: 'history' })} />
              <MenuItem testId="nav-leaderboard" Icon={Trophy} variant="minor" label={t('menu.leaderboard')} onClick={() => navigate({ view: 'leaderboard' })} />
            </ul>
          </nav>
        </div>
        <figure className="title-showcase" data-testid={`game-card-${BRASS_BIRMINGHAM_METADATA.id}`}>
          <GameArt />
          <figcaption>
            {t('hub.playerRange', { a: minPlayers, b: maxPlayers })}
            <span aria-hidden className="mx-2">·</span>
            {t('hub.minutes', { a: estimatedMinutes[0], b: estimatedMinutes[1] })}
          </figcaption>
        </figure>
      </div>
      <div className="title-frame" aria-hidden>
        <Corner at="tl" /><Corner at="tr" /><Corner at="bl" /><Corner at="br" />
      </div>
      <LocalSetupModal open={dialog === 'local'} onClose={close} />
      <OnlineMultiplayerModal open={dialog === 'online'} onClose={close} />
      <SandboxReplayModal open={dialog === 'sandbox'} onClose={close} />
    </main>
  );
}

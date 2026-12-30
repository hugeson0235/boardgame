import { useState, type ReactNode } from 'react';
import { BRASS_BIRMINGHAM_METADATA } from '@boardgame/game-brass-birmingham';
import { FlaskConical, Globe, RotateCcw, ScrollText, Trophy, Users, type LucideIcon } from 'lucide-react';
import { LocalSetupModal, OnlineMultiplayerModal, SandboxReplayModal, useRooms } from '../components/ui/TitleModals';
import { UtilityControls } from '../components/ui/TopNav';
import { useLocale, useT } from '../i18n';
import { loadSession } from '../lib/session';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import '../styles/title.css';

const TEETH = Array.from({ length: 20 }, (_, i) => i * 18);

/** The maker's mark: a brass cog around the initial. */
function Crest({ initial }: { initial: string }) {
  return (
    <svg viewBox="-50 -50 100 100" className="title-crest" aria-hidden>
      <defs>
        <linearGradient id="crest-brass" x2="0.6" y2="1">
          <stop stopColor="#d9c08a" /><stop offset="0.45" stopColor="#94743f" /><stop offset="1" stopColor="#4a3821" />
        </linearGradient>
      </defs>
      {TEETH.map((angle) => <rect key={angle} x="-4.5" y="-49" width="9" height="12" rx="1.5" fill="url(#crest-brass)" transform={`rotate(${angle})`} />)}
      <circle r="41" fill="url(#crest-brass)" />
      <circle r="34" fill="#14171c" stroke="#3a270a" strokeWidth="1.5" />
      <circle r="30" fill="none" stroke="#94743f" strokeWidth="1" />
      <path d="M-27-13h54M-27 13h54" stroke="#94743f" strokeWidth="0.8" opacity="0.55" />
      <text y="13.5" textAnchor="middle" fontSize="38" className="display" fill="url(#crest-brass)">{initial}</text>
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
  opensDialog?: boolean;
  onClick(): void;
}
function MenuItem({ testId, Icon, label, detail, badge, opensDialog, onClick }: ItemProps) {
  return (
    <li>
      <button type="button" className="title-pill" data-testid={testId} aria-haspopup={opensDialog ? 'dialog' : undefined} onClick={onClick}>
        <Icon size={18} aria-hidden className="title-pill-icon" />
        <span className="min-w-0">
          <span className="title-pill-label">{label}</span>
          {detail && <span className="title-pill-detail">{detail}</span>}
        </span>
        {badge && <span className="title-pill-badge" data-testid="menu-online-badge">{badge}</span>}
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
  const name = BRASS_BIRMINGHAM_METADATA.name[locale];
  const [brand, place] = name.split(': ');

  return (
    <main className="title-screen" data-testid="page-hub">
      <div className="title-stage" aria-hidden>
        <div className="title-map"><div className="title-lights" /></div>
        <div className="title-scrim" />
        {ambientSlot && <div className="title-ambient">{ambientSlot}</div>}
        <div className="title-mist" />
      </div>
      <div className="title-scroll">
        <div className="title-utilities table-tones"><UtilityControls /></div>
        <div className="title-column">
          <header>
            <div className="title-emblem" data-testid={`game-card-${BRASS_BIRMINGHAM_METADATA.id}`}>
              <Crest initial={name[0]!} />
              {/* One name, set on two lines as on the box: the colon is only spoken. */}
              <h1 className="title-name" lang={locale}>
                <span className="title-brand">{brand}</span>
                {place && <><span className="sr-only">: </span><span className="title-place"><span>{place}</span></span></>}
              </h1>
            </div>
            <Filigree />
            <p className="title-subtitle">{t('menu.subtitle')}</p>
          </header>
          <nav aria-label={t('menu.label')}>
            <ul className="title-menu">
              {saved && (
                <MenuItem
                  testId="btn-resume-local"
                  Icon={RotateCcw}
                  label={t('menu.resume')}
                  detail={t('hub.resumeDetail', { mode: t(`mode.${saved.mode}`), n: saved.step })}
                  onClick={() => { if (resumeLocal()) navigate({ view: 'play' }); }}
                />
              )}
              <MenuItem testId="menu-local" Icon={Users} label={t('menu.local')} opensDialog onClick={() => setDialog('local')} />
              <MenuItem
                testId="menu-online"
                Icon={Globe}
                label={t('menu.online')}
                badge={roomCount > 0 ? t('menu.roomsActive', { n: roomCount }) : null}
                opensDialog
                onClick={() => setDialog('online')}
              />
              <MenuItem testId="menu-sandbox" Icon={FlaskConical} label={t('menu.sandbox')} opensDialog onClick={() => setDialog('sandbox')} />
              <MenuItem testId="nav-history" Icon={ScrollText} label={t('menu.history')} onClick={() => navigate({ view: 'history' })} />
              <MenuItem testId="nav-leaderboard" Icon={Trophy} label={t('menu.leaderboard')} onClick={() => navigate({ view: 'leaderboard' })} />
            </ul>
          </nav>
        </div>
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

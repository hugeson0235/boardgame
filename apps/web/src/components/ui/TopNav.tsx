import { LogOut, Moon, Sun, User as UserIcon, Volume2, VolumeX } from 'lucide-react';
import { useT, type StringKey } from '../../i18n';
import { toastError, useAuthStore } from '../../store/authStore';
import { useGameStore } from '../../store/gameStore';
import { useUiStore, type Route } from '../../store/uiStore';

const LINKS: { view: 'hub' | 'history' | 'leaderboard'; label: StringKey }[] = [
  { view: 'hub', label: 'nav.play' },
  { view: 'history', label: 'nav.history' },
  { view: 'leaderboard', label: 'nav.leaderboard' },
];

export function TopNav() {
  const t = useT();
  const { theme, toggleTheme, locale, route, navigate, soundEnabled, toggleSound } = useUiStore();
  const { user, guest, changeLocale, logout, requireIdentity } = useAuthStore();
  const identity = user ?? guest;
  const onlineTable = useGameStore((s) => s.online?.game != null);
  const atTable = route.view === 'play' || route.view === 'replay' || onlineTable;
  const themeLabel = t(theme === 'night' ? 'nav.toDay' : 'nav.toNight');
  const soundLabel = t(soundEnabled ? 'nav.soundOff' : 'nav.soundOn');
  return (
    <header className={`rail z-[7] flex shrink-0 items-center gap-1 border-b px-3 sm:px-4 ${atTable ? 'table-tones h-10' : 'h-12'}`}>
      <button
        type="button"
        data-testid="nav-home"
        className="display mr-2 whitespace-nowrap text-[17px] tracking-wide text-accent-text"
        aria-label={t('nav.hub')}
        onClick={() => navigate({ view: 'hub' })}
      >
        BRASS<span className="hidden text-ink sm:inline">{locale === 'ko' ? ' 버밍엄' : ' Birmingham'}</span>
      </button>
      <nav className="flex h-full min-w-0 flex-1 gap-1 overflow-x-auto">
        {LINKS.map(({ view, label }) => (
          <button
            key={view}
            type="button"
            data-testid={`nav-${view}`}
            aria-current={route.view === view ? 'page' : undefined}
            className="h-full whitespace-nowrap border-b-2 border-transparent px-2 text-sm text-muted hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink"
            onClick={() => navigate({ view } as Route)}
          >
            {t(label)}
          </button>
        ))}
      </nav>
      <button type="button" className="btn btn-quiet btn-icon" aria-label={soundLabel} title={soundLabel} data-testid="nav-sound-toggle" onClick={toggleSound}>
        {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
      <button type="button" className="btn btn-quiet btn-icon" aria-label={themeLabel} title={themeLabel} data-testid="nav-theme-toggle" onClick={toggleTheme}>
        {theme === 'night' ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      <button
        type="button"
        className="btn btn-quiet px-2"
        aria-label={t('nav.language')}
        title={t('nav.language')}
        data-testid="nav-lang-toggle"
        onClick={() => changeLocale(locale === 'ko' ? 'en' : 'ko')}
      >
        <span className={locale === 'ko' ? 'text-accent-text' : 'text-muted'}>KR</span>
        <span className={locale === 'en' ? 'text-accent-text' : 'text-muted'}>EN</span>
      </button>
      {identity && (
        <span className="hidden max-w-40 items-center gap-1.5 truncate px-2 text-sm md:flex" data-testid="nav-user">
          <UserIcon size={15} className="shrink-0 text-muted" />
          <span className="truncate">{identity.displayName}</span>
          {!user && <span className="text-muted">({t('nav.guest')})</span>}
        </span>
      )}
      {!user && (
        <button type="button" className="btn whitespace-nowrap" data-testid="btn-auth-open" onClick={() => void requireIdentity('sign-in')}>
          {t('nav.signIn')}
        </button>
      )}
      {identity && (
        <button
          type="button"
          className="btn btn-quiet btn-icon"
          aria-label={t('nav.signOut')}
          title={t('nav.signOut')}
          data-testid="btn-logout"
          onClick={() => logout().catch(toastError)}
        >
          <LogOut size={17} />
        </button>
      )}
    </header>
  );
}

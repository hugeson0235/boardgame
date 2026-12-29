import { ArrowLeft, CloudOff, CloudRain, LogOut, Moon, Music, Sun, User as UserIcon, Volume2, VolumeX } from 'lucide-react';
import { useT } from '../../i18n';
import { toastError, useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import '../../styles/title.css';

/** Sound, music, theme, language and account. The title screen floats these; the sub-pages keep them in their header. */
export function UtilityControls() {
  const t = useT();
  const { theme, toggleTheme, locale, soundEnabled, toggleSound, ambientEnabled, toggleAmbient, musicEnabled, toggleMusic } = useUiStore();
  const { user, guest, changeLocale, logout, requireIdentity } = useAuthStore();
  const identity = user ?? guest;
  const themeLabel = t(theme === 'night' ? 'nav.toDay' : 'nav.toNight');
  const soundLabel = t(soundEnabled ? 'nav.soundOff' : 'nav.soundOn');
  const ambientLabel = t(ambientEnabled ? 'nav.ambientOff' : 'nav.ambientOn');
  return (
    <>
      <button type="button" className="btn btn-quiet btn-icon" aria-label={soundLabel} title={soundLabel} data-testid="nav-sound-toggle" onClick={toggleSound}>
        {soundEnabled ? <Volume2 size={18} className="text-accent-text" /> : <VolumeX size={18} />}
      </button>
      <button type="button" className="btn btn-quiet btn-icon" aria-label={ambientLabel} title={ambientLabel} data-testid="nav-ambient-toggle" onClick={toggleAmbient}>
        {ambientEnabled ? <CloudRain size={18} className="text-accent-text" /> : <CloudOff size={18} />}
      </button>
      <button
        type="button"
        className="btn btn-quiet btn-icon aria-pressed:border-transparent aria-pressed:shadow-none"
        aria-label={t('gameMenu.music')}
        aria-pressed={musicEnabled}
        title={t(musicEnabled ? 'nav.musicOff' : 'nav.musicOn')}
        data-testid="nav-music-toggle"
        onClick={toggleMusic}
      >
        <span className="relative">
          <Music size={18} className={musicEnabled ? 'text-accent-text' : undefined} />
          {/* The icon set has no crossed-out note to match the muted speaker and cloud. */}
          {!musicEnabled && <span aria-hidden className="absolute top-1/2 -left-0.5 h-0.5 w-5.5 rotate-45 bg-current" />}
        </span>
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
        <span className={locale === 'ko' ? 'text-accent-text' : 'text-muted'}>한</span>
        <span aria-hidden className="text-muted">/</span>
        <span className={locale === 'en' ? 'text-accent-text' : 'text-muted'}>EN</span>
      </button>
      {identity && (
        <span className="hidden max-w-40 items-center gap-1.5 truncate px-2 text-sm md:flex" data-testid="nav-user">
          <UserIcon size={15} className="shrink-0 text-muted" />
          <span className="truncate">{identity.displayName}</span>
          {!user && <span className="shrink-0 text-muted">({t('nav.guest')})</span>}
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
    </>
  );
}

/** The header of the screens reached from the title: the way back, the two record books and the utilities. */
export function TopNav() {
  const t = useT();
  const { route, navigate } = useUiStore();
  return (
    <header className="rail table-tones subheader">
      <button type="button" data-testid="nav-home" className="btn subheader-back" aria-label={t('menu.backToTitle')} onClick={() => navigate({ view: 'hub' })}>
        <ArrowLeft size={17} />{t('menu.back')}
      </button>
      <nav aria-label={t('menu.sections')} className="flex self-stretch">
        {(['history', 'leaderboard'] as const).map((view) => (
          <button
            key={view}
            type="button"
            data-testid={`nav-${view}`}
            aria-current={route.view === view ? 'page' : undefined}
            className="subheader-tab"
            onClick={() => navigate({ view })}
          >
            {t(`menu.${view}`)}
          </button>
        ))}
      </nav>
      <div className="ml-auto flex items-center">
        <UtilityControls />
      </div>
    </header>
  );
}

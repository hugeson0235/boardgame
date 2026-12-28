import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from './api/client';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { Toasts } from './components/ui/Toasts';
import { TopNav } from './components/ui/TopNav';
import { errorText } from './i18n/errors';
import { useLocale, useT } from './i18n';
import { AuthModal } from './pages/AuthModal';
import { HistoryPage } from './pages/HistoryPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LobbyPage } from './pages/LobbyPage';
import { PlayPage } from './pages/PlayPage';
import { RoomLobbyPage } from './pages/RoomLobbyPage';
import { describeError, useAuthStore } from './store/authStore';
import { useGameStore, useTable } from './store/gameStore';
import { useUiStore } from './store/uiStore';

function Notice({ text, isError = false }: { text: string; isError?: boolean }) {
  const t = useT();
  const navigate = useUiStore((s) => s.navigate);
  return (
    <main className="tabletop subpage flex items-center justify-center p-6" data-testid="notice">
      <div className="plaque w-full max-w-md p-8 text-center">
        <p className={isError ? 'text-danger-text' : 'text-muted'}>{text}</p>
        {isError && <button type="button" className="btn mt-4" onClick={() => navigate({ view: 'hub' })}>{t('menu.backToTitle')}</button>}
      </div>
    </main>
  );
}

/** One address for a room's whole life: lobby first, then the table. */
function RoomPage({ roomId, spectate }: { roomId: string; spectate: boolean }) {
  const t = useT();
  const locale = useLocale();
  const online = useGameStore((s) => s.online);
  const { connect, disconnect } = useGameStore();
  const { loaded, user, guest } = useAuthStore();
  const identityId = (user ?? guest)?.id;
  const table = useTable();

  useEffect(() => {
    if (!loaded) return;
    if (!identityId) {
      void useAuthStore.getState().requireIdentity().then((ok) => {
        if (!ok) useUiStore.getState().navigate({ view: 'hub' });
      });
      return;
    }
    connect(roomId, spectate);
    return disconnect;
  }, [loaded, identityId, roomId, spectate, connect, disconnect]);

  if (online?.fatal) return <Notice isError text={errorText(locale, online.fatal.code, online.fatal.message)} />;
  if (!online?.room || !online.you) return <Notice text={t(online?.status === 'reconnecting' ? 'room.reconnecting' : 'room.connecting')} />;
  if (online.room.status === 'lobby') return <RoomLobbyPage room={online.room} you={online.you} />;
  return table ? <PlayPage key={online.mode} table={table} /> : <Notice text={t('ui.loading')} />;
}

function LocalPage({ matchId, isReplay }: { matchId?: string; isReplay: boolean }) {
  const t = useT();
  const table = useTable();
  const navigate = useUiStore((s) => s.navigate);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const store = useGameStore.getState();
    const isOpen = store.local && (store.local.mode === 'replay') === isReplay;
    // Reached by a link or a reload: fetch the match again, or pick up the saved local game.
    if (isOpen) return;
    if (matchId) {
      let stale = false;
      api.replay(matchId).then(
        (doc) => { if (!stale) store.openReplay(doc); },
        (err: unknown) => { if (!stale) setError(describeError(err)); },
      ).catch((err: unknown) => { if (!stale) setError(describeError(err)); });
      return () => { stale = true; };
    }
    if (isReplay || !store.resumeLocal()) navigate({ view: 'hub' });
  }, [matchId, isReplay, navigate]);

  if (error) return <Notice isError text={error} />;
  const ready = table && (table.mode === 'replay') === isReplay;
  return ready ? <PlayPage key={table.mode} table={table} /> : <Notice text={t('ui.loading')} />;
}

/** The title screen and every table fill the window; only the screens between them carry a header. */
function useImmersive(): boolean {
  const view = useUiStore((s) => s.route.view);
  const onlineTable = useGameStore(({ online }) =>
    online?.game != null && online.room?.status !== 'lobby' && !online.fatal);
  return view === 'hub' || view === 'play' || view === 'replay' || (view === 'room-lobby' && onlineTable);
}

/** Dialogs open in the browser's top layer, so messages have to join it to be seen over them. */
function ToastLayer() {
  const layer = useRef<HTMLDivElement>(null);
  const newest = useUiStore((s) => s.toasts.at(-1)?.id);
  useLayoutEffect(() => {
    const element = layer.current;
    if (!element?.showPopover) return;
    if (element.matches(':popover-open')) element.hidePopover();
    if (newest !== undefined) element.showPopover();
  }, [newest]);
  return <div ref={layer} popover="manual" className="toast-layer"><Toasts /></div>;
}

export function App() {
  const { route, theme, locale } = useUiStore();
  const immersive = useImmersive();
  const init = useAuthStore((s) => s.init);
  useEffect(() => void init(), [init]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = locale;
  }, [theme, locale]);

  return (
    <div className="flex h-full flex-col">
      {!immersive && <TopNav />}
      <ErrorBoundary>
        {route.view === 'hub' && <LobbyPage />}
        {route.view === 'history' && <Scroll><HistoryPage /></Scroll>}
        {route.view === 'leaderboard' && <Scroll><LeaderboardPage /></Scroll>}
        {route.view === 'room-lobby' && <Scroll><RoomPage key={route.roomId} roomId={route.roomId} spectate={route.spectate} /></Scroll>}
        {route.view === 'play' && <LocalPage key="play" isReplay={false} />}
        {route.view === 'replay' && <LocalPage key={`replay-${route.matchId}`} isReplay {...(route.matchId ? { matchId: route.matchId } : {})} />}
      </ErrorBoundary>
      <AuthModal />
      <ToastLayer />
    </div>
  );
}

function Scroll({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>;
}

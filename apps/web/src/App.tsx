import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BRASS_BIRMINGHAM_METADATA } from '@boardgame/game-brass-birmingham';
import { api } from './api/client';
import { NetworkOverlay } from './components/board/NetworkOverlay';
import type { CameraHandle } from './components/board/usePanZoom';
import { AmbientCanvas } from './components/fx/AmbientCanvas';
import { CinematicBanner } from './components/fx/CinematicBanner';
import { LoanLedgerOverlay } from './components/fx/LoanLedgerOverlay';
import { TableEffectsLayer } from './components/fx/TableEffectsLayer';
import { GameMenuModal } from './components/game/GameMenuModal';
import { useTurnPlayback } from './components/game/useTurnPlayback';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { Toasts } from './components/ui/Toasts';
import { TopNav } from './components/ui/TopNav';
import { errorText } from './i18n/errors';
import { useLocale, useT } from './i18n';
import { stopAmbientAudio, syncAmbientAudio } from './lib/ambientAudio';
import { assetUrl } from './lib/assets';
import { stopMusic, syncMusic, type MusicMood } from './lib/musicEngine';
import type { NetworkOverlayMode } from './lib/networkReach';
import { AuthModal } from './pages/AuthModal';
import { HistoryPage } from './pages/HistoryPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LobbyPage } from './pages/LobbyPage';
import { PlayPage } from './pages/PlayPage';
import { RoomLobbyPage } from './pages/RoomLobbyPage';
import { describeError, useAuthStore } from './store/authStore';
import { useGameStore, useLogEntries, useTable, type Table } from './store/gameStore';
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

const NETWORK_MODES: NetworkOverlayMode[] = ['off', 'network', 'coal'];

function WiredPlayPage({ table }: { table: Table }) {
  const theme = useUiStore((s) => s.theme);
  const curtained = useGameStore((s) => s.awaitingRevealForPlayerId !== null);
  const entries = useLogEntries();
  const [networkMode, setNetworkMode] = useState<NetworkOverlayMode>('off');
  const cameraRef = useRef<CameraHandle>(null);
  const { activeStep, hasLastTurn, replayLastTurn } = useTurnPlayback({ table, entries, curtained, cameraRef });
  const cycleNetwork = useCallback(() => {
    setNetworkMode((current) => NETWORK_MODES[(NETWORK_MODES.indexOf(current) + 1) % NETWORK_MODES.length]!);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey || curtained) return;
      if (event.code !== 'KeyN') return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')) return;
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      cycleNetwork();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [curtained, cycleNetwork]);

  const slots = useMemo(() => ({
    renderAmbient: ({ state, svgRef }: Parameters<NonNullable<Parameters<typeof PlayPage>[0]['renderAmbient']>>[0]) => (
      <AmbientCanvas mode="board" theme={theme} state={state} svgRef={svgRef} />
    ),
    renderEffects: (props: Parameters<NonNullable<Parameters<typeof PlayPage>[0]['renderEffects']>>[0]) => (
      <TableEffectsLayer {...props} />
    ),
    renderBanner: (props: Parameters<NonNullable<Parameters<typeof PlayPage>[0]['renderBanner']>>[0]) => (
      <><CinematicBanner {...props} /><LoanLedgerOverlay {...props} /></>
    ),
    renderGameMenu: (props: Parameters<NonNullable<Parameters<typeof PlayPage>[0]['renderGameMenu']>>[0]) => (
      <GameMenuModal {...props} />
    ),
    renderNetworkOverlay: ({ state, playerId }: Parameters<NonNullable<Parameters<typeof PlayPage>[0]['renderNetworkOverlay']>>[0]) => (
      <NetworkOverlay state={state} playerId={playerId} mode={networkMode} focusTarget={activeStep?.target ?? null} />
    ),
    logTools: { networkMode, onCycleNetwork: cycleNetwork, onReplayTurn: hasLastTurn ? replayLastTurn : null },
  }), [theme, networkMode, cycleNetwork, activeStep, hasLastTurn, replayLastTurn]);

  return <PlayPage table={table} cameraRef={cameraRef} {...slots} />;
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
  if (online.room.status === 'lobby') return <Scroll><RoomLobbyPage room={online.room} you={online.you} /></Scroll>;
  return table ? <WiredPlayPage key={online.mode} table={table} /> : <Notice text={t('ui.loading')} />;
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
  return ready ? <WiredPlayPage key={table.mode} table={table} /> : <Notice text={t('ui.loading')} />;
}

/** Both maps with their clouds, and the player mat, held ready so that opening either never shows an empty background. */
const paintings: HTMLImageElement[] = [];
function preloadPaintings() {
  if (paintings.length) return;
  for (const name of ['county-night', 'county-day', 'mist-night', 'mist-day', 'player-mat-bg']) {
    const image = new Image();
    image.src = assetUrl(`assets/${name}.webp`);
    paintings.push(image);
  }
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
  const { route, theme, locale, musicEnabled, ambientEnabled, masterVolume } = useUiStore();
  const activeEra = useGameStore((s) => s.online?.state?.era ?? s.local?.states[s.local.step]?.era);
  const immersive = useImmersive();
  const init = useAuthStore((s) => s.init);
  useEffect(() => void init(), [init]);
  useEffect(preloadPaintings, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = locale;
    document.title = BRASS_BIRMINGHAM_METADATA.name[locale];
  }, [theme, locale]);
  useEffect(() => {
    syncAmbientAudio(ambientEnabled, masterVolume);
  }, [ambientEnabled, masterVolume]);
  useEffect(() => () => stopAmbientAudio(), []);
  const musicMood: MusicMood =
    route.view === 'hub' || !activeEra ? 'title' : activeEra === 'rail' ? 'rail' : 'canal';
  useEffect(() => {
    syncMusic(musicEnabled, musicMood, masterVolume);
  }, [musicEnabled, musicMood, masterVolume]);
  useEffect(() => () => stopMusic(), []);

  return (
    <div className="flex h-full flex-col">
      {!immersive && <TopNav />}
      <ErrorBoundary>
        {route.view === 'hub' && <LobbyPage ambientSlot={<AmbientCanvas mode="title" theme={theme} />} />}
        {route.view === 'history' && <Scroll><HistoryPage /></Scroll>}
        {route.view === 'leaderboard' && <Scroll><LeaderboardPage /></Scroll>}
        {route.view === 'room-lobby' && <RoomPage key={route.roomId} roomId={route.roomId} spectate={route.spectate} />}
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

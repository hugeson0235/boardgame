import { useCallback, useEffect, useState } from 'react';
import { BRASS_BIRMINGHAM_METADATA } from '@boardgame/game-brass-birmingham';
import { Eye, Play, RefreshCw, RotateCcw } from 'lucide-react';
import { api } from '../api/client';
import type { GameMetadata, RoomMode, RoomView } from '../api/types';
import { ImportButton } from '../components/ui/ImportButton';
import { SeatPicker } from '../components/ui/SeatPicker';
import { Segmented } from '../components/ui/Segmented';
import { useLocale, useT } from '../i18n';
import { COLOR_IDS } from '../lib/colors';
import { loadSession } from '../lib/session';
import { useAsync } from '../lib/useAsync';
import { toastError, useAuthStore } from '../store/authStore';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';

type Variant = 'standard' | 'introductory';
const ROOM_POLL_MS = 8000;
const COUNTS = [2, 3, 4];

function useVariantOptions() {
  const t = useT();
  return [
    { value: 'standard' as Variant, label: t('setup.standard') },
    { value: 'introductory' as Variant, label: t('setup.introductory') },
  ];
}
function useCountOptions() {
  const t = useT();
  return COUNTS.map((n) => ({ value: n, label: t('ui.players', { n }) }));
}

/** Canal-side works under gaslight, in theme colors. */
function GameArt() {
  return (
    <svg viewBox="0 0 240 120" className="h-full w-full" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <rect width="240" height="120" fill="var(--land-high)" />
      <circle cx="186" cy="34" r="15" fill="var(--accent)" opacity="0.85" />
      <path d="M0 78 40 60l38 14 44-24 46 22 72-20v68H0z" fill="var(--contour)" />
      <g fill="var(--plate)" stroke="var(--brass)" strokeWidth="1.5">
        <path d="M22 96V34h9v62M46 96V46h8v50" />
        <path d="M14 96V70l18 10V70l18 10V70l18 10v16z" />
        <path d="M104 96V58q0-14 14-14t14 14v38M132 96V64h34v32" />
      </g>
      <g fill="var(--accent)"><path d="M22 86h5v6h-5zM36 86h5v6h-5zM50 86h5v6h-5zM140 72h5v7h-5zM152 72h5v7h-5zM115 74h6v9h-6z" /></g>
      <path d="M0 96h240v24H0z" fill="var(--river)" />
      <path d="M176 100h44l-6 8h-32z" fill="var(--rust)" />
      <path d="M8 104h40M70 110h52M136 104h26" stroke="var(--route-canal)" strokeWidth="1.5" />
    </svg>
  );
}

function GameCatalog() {
  const t = useT();
  const locale = useLocale();
  // The local module keeps the hub useful while the server is down.
  const games = useAsync(useCallback(() => api.games(), [])).data?.games ?? [BRASS_BIRMINGHAM_METADATA as GameMetadata];
  const [selected, setSelected] = useState(BRASS_BIRMINGHAM_METADATA.id);
  return (
    <section aria-label={t('hub.games')} className="grid gap-3">
      {games.map((game) => (
        <button
          key={game.id}
          type="button"
          aria-pressed={game.id === selected}
          data-testid={`game-card-${game.id}`}
          className="panel grid overflow-hidden text-left aria-pressed:border-brass sm:grid-cols-[15rem_1fr]"
          onClick={() => setSelected(game.id)}
        >
          <span className="block h-24 sm:h-auto"><GameArt /></span>
          <span className="block p-4">
            <span className="display block text-xl">{game.name[locale]}</span>
            <span className="mt-0.5 block text-muted">{game.subtitle[locale]}</span>
            <span className="mt-2 block text-sm">
              {t('hub.playerRange', { a: game.minPlayers, b: game.maxPlayers })}
              <span className="mx-2 text-muted">·</span>
              {t('hub.minutes', { a: game.estimatedMinutes[0], b: game.estimatedMinutes[1] })}
            </span>
          </span>
        </button>
      ))}
    </section>
  );
}

interface SeatDraft {
  name: string;
  color: string;
  characterId: string | null;
}
const DEFAULT_CHARACTERS = ['arkwright', 'tinsley', 'watt', 'owen'];

function HotseatPanel() {
  const t = useT();
  const { hotseatCurtainEnabled, setCurtain, navigate } = useUiStore();
  const startLocal = useGameStore((s) => s.startLocal);
  const [count, setCount] = useState(2);
  const [variant, setVariant] = useState<Variant>('standard');
  const [seed, setSeed] = useState('');
  const [seats, setSeats] = useState<SeatDraft[]>(
    COLOR_IDS.map((color, i) => ({ name: '', color, characterId: DEFAULT_CHARACTERS[i]! })),
  );
  const active = seats.slice(0, count);

  function change(index: number, patch: Partial<SeatDraft>) {
    setSeats((all) => all.map((seat, i) => {
      if (i === index) return { ...seat, ...patch };
      // Trade instead of blocking: unused seats still hold a color or character.
      if (patch.color && seat.color === patch.color) return { ...seat, color: all[index]!.color };
      if (patch.characterId && seat.characterId === patch.characterId) return { ...seat, characterId: all[index]!.characterId };
      return seat;
    }));
  }
  function start() {
    startLocal('hotseat', {
      variant, seed,
      players: active.map((seat, i) => ({
        id: `p${i + 1}`,
        displayName: seat.name.trim() || t('setup.defaultName', { n: i + 1 }),
        color: seat.color,
        ...(seat.characterId ? { characterId: seat.characterId } : {}),
      })),
    });
    navigate({ view: 'play' });
  }
  return (
    <section className="panel p-4" aria-labelledby="hotseat-title">
      <h2 id="hotseat-title" className="display text-lg">{t('hub.hotseat')}</h2>
      <p className="mb-3 text-muted">{t('hub.hotseatHint')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Segmented label={t('setup.players')} value={count} options={useCountOptions()} onChange={setCount} testId="hotseat-count" />
        <Segmented label={t('setup.variant')} value={variant} options={useVariantOptions()} onChange={setVariant} testId="hotseat-variant" />
      </div>
      <ol className="my-4 space-y-2">
        {active.map((seat, i) => (
          <li key={i} className="grid items-center gap-2 border-t border-line pt-2 md:grid-cols-[1fr_1.4fr]">
            <input
              className="field"
              value={seat.name}
              maxLength={40}
              placeholder={t('setup.defaultName', { n: i + 1 })}
              aria-label={t('setup.name', { n: i + 1 })}
              data-testid={`hotseat-name-${i}`}
              onChange={(e) => change(i, { name: e.target.value })}
            />
            <SeatPicker
              color={seat.color}
              characterId={seat.characterId}
              takenColors={[]}
              takenCharacters={[]}
              testId={`hotseat-seat-${i}`}
              onColor={(color) => change(i, { color })}
              onCharacter={(characterId) => change(i, { characterId })}
            />
          </li>
        ))}
      </ol>
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className="flex min-h-9 items-center gap-2">
          <input
            type="checkbox"
            className="size-4 accent-[var(--accent)]"
            checked={hotseatCurtainEnabled}
            data-testid="hotseat-curtain-toggle"
            onChange={(e) => setCurtain(e.target.checked)}
          />
          {t('setup.curtain')}
        </label>
        <input
          className="field"
          value={seed}
          maxLength={120}
          placeholder={t('setup.seed')}
          title={t('setup.seedHint')}
          aria-label={t('setup.seed')}
          data-testid="hotseat-seed"
          onChange={(e) => setSeed(e.target.value)}
        />
        <button type="button" className="btn btn-primary" data-testid="btn-start-hotseat" onClick={start}>
          <Play size={15} />{t('hub.startHotseat')}
        </button>
      </div>
    </section>
  );
}

function SandboxPanel() {
  const t = useT();
  const navigate = useUiStore((s) => s.navigate);
  const startLocal = useGameStore((s) => s.startLocal);
  const [count, setCount] = useState(2);
  function start() {
    startLocal('sandbox', {
      variant: 'standard',
      players: COLOR_IDS.slice(0, count).map((color, i) => ({
        id: `p${i + 1}`, displayName: t('setup.defaultName', { n: i + 1 }), color, characterId: DEFAULT_CHARACTERS[i]!,
      })),
    });
    navigate({ view: 'play' });
  }
  return (
    <section className="panel p-4" aria-labelledby="sandbox-title">
      <h2 id="sandbox-title" className="display text-lg">{t('hub.sandbox')}</h2>
      <p className="mb-3 text-muted">{t('hub.sandboxHint')}</p>
      <Segmented label={t('setup.players')} value={count} options={useCountOptions()} onChange={setCount} testId="sandbox-count" />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary flex-1 whitespace-nowrap" data-testid="btn-start-sandbox" onClick={start}>{t('hub.startSandbox')}</button>
        <ImportButton className="btn flex-1 whitespace-nowrap" />
      </div>
    </section>
  );
}

function OnlinePanel() {
  const t = useT();
  const navigate = useUiStore((s) => s.navigate);
  const { user, requireIdentity } = useAuthStore();
  const [mode, setMode] = useState<RoomMode>('casual');
  const [variant, setVariant] = useState<Variant>('standard');
  const [count, setCount] = useState(4);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  async function enter(action: 'create' | 'join') {
    setBusy(true);
    try {
      const invite = code.trim().toUpperCase();
      let roomMode = action === 'create' ? mode : undefined;
      // A code can target a ranked room even when the creation form says Casual.
      if (action === 'join' && !user) {
        const { rooms } = await api.rooms();
        roomMode = rooms.find((room) => room.code === invite)?.mode;
      }
      if (!(await requireIdentity(roomMode))) return;
      const { room } = action === 'create'
        ? await api.createRoom({ gameId: BRASS_BIRMINGHAM_METADATA.id, mode, variant, maxPlayers: count })
        : await api.joinRoom(invite);
      navigate({ view: 'room-lobby', roomId: room.id, spectate: false });
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel p-4" aria-labelledby="online-title">
      <h2 id="online-title" className="display text-lg">{t('hub.online')}</h2>
      <p className="mb-3 text-muted">{t('hub.onlineHint')}</p>
      <div className="space-y-3">
        <Segmented
          label={t('setup.mode')}
          value={mode}
          options={[
            { value: 'casual', label: t('setup.casual'), hint: t('setup.casualHint') },
            { value: 'ranked', label: t('setup.ranked'), hint: t('setup.rankedHint') },
          ]}
          onChange={setMode}
          testId="room-mode"
        />
        <Segmented label={t('setup.variant')} value={variant} options={useVariantOptions()} onChange={setVariant} testId="room-variant" />
        <Segmented label={t('setup.maxPlayers')} value={count} options={useCountOptions()} onChange={setCount} testId="room-count" />
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={busy}
          data-testid="btn-create-room"
          onClick={() => void enter('create')}
        >
          {t('hub.createRoom')}
        </button>
      </div>
      <form
        className="mt-4 flex gap-2 border-t border-line pt-4"
        onSubmit={(e) => { e.preventDefault(); void enter('join'); }}
      >
        <input
          className="field uppercase placeholder:normal-case"
          value={code}
          maxLength={6}
          placeholder={t('hub.joinCode')}
          aria-label={t('hub.joinCode')}
          autoComplete="off"
          data-testid="input-room-code"
          onChange={(e) => setCode(e.target.value)}
        />
        <button type="submit" className="btn whitespace-nowrap" disabled={busy || code.trim().length !== 6} data-testid="btn-join-code">
          {t('hub.join')}
        </button>
      </form>
    </section>
  );
}

function LiveRooms() {
  const t = useT();
  const navigate = useUiStore((s) => s.navigate);
  const { user, guest, requireIdentity, startGuest } = useAuthStore();
  const { data, error, reload } = useAsync(useCallback(() => api.rooms(), []));
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) reload(); }, ROOM_POLL_MS);
    return () => window.clearInterval(timer);
  }, [reload]);
  const me = (user ?? guest)?.id;

  async function join(room: RoomView) {
    if (!(await requireIdentity(room.mode))) return;
    try {
      await api.joinRoom(room.code);
      navigate({ view: 'room-lobby', roomId: room.id, spectate: false });
    } catch (err) {
      toastError(err);
    }
  }
  async function spectate(room: RoomView) {
    try {
      // The server identifies every socket, but watching should not ask for a sign-up.
      if (!me) await startGuest(t('mode.spectator'));
      navigate({ view: 'room-lobby', roomId: room.id, spectate: true });
    } catch (err) {
      toastError(err);
    }
  }
  return (
    <section className="panel" aria-labelledby="rooms-title" data-testid="live-rooms">
      <header className="flex items-center justify-between px-4 py-3">
        <h2 id="rooms-title" className="display text-lg">{t('hub.liveRooms')}</h2>
        <button type="button" className="btn btn-quiet btn-icon" aria-label={t('hub.refresh')} title={t('hub.refresh')} onClick={reload}>
          <RefreshCw size={16} />
        </button>
      </header>
      {error ? (
        <p className="border-t border-line px-4 py-6 text-muted" data-testid="rooms-error">{t('hub.serverDown')}</p>
      ) : !data ? (
        <p className="border-t border-line px-4 py-6 text-muted">{t('ui.loading')}</p>
      ) : data.rooms.length === 0 ? (
        <p className="border-t border-line px-4 py-6 text-muted">{t('hub.noRooms')}</p>
      ) : (
        <ul>
          {data.rooms.map((room) => {
            const seated = room.seats.some((s) => s.playerId === me);
            const canJoin = seated || (room.status === 'lobby' && room.playerCount < room.maxPlayers);
            const host = room.seats.find((s) => s.playerId === room.hostId)?.displayName ?? '';
            return (
              <li key={room.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-4 py-3" data-testid={`room-row-${room.code}`}>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{t('hub.host', { name: host })}</div>
                  <div className="text-[13px] text-muted">
                    {t(room.mode === 'ranked' ? 'setup.ranked' : 'setup.casual')} · {t(room.variant === 'introductory' ? 'setup.introductory' : 'setup.standard')} · {t(`room.status.${room.status}`)}
                  </div>
                </div>
                <span>{room.playerCount} / {room.maxPlayers}</span>
                <div className="flex gap-2">
                  {canJoin && (
                    <button type="button" className="btn" data-testid="btn-room-join" onClick={() => void join(room)}>
                      {t(seated ? 'hub.return' : 'hub.join')}
                    </button>
                  )}
                  <button type="button" className="btn" data-testid="btn-room-spectate" onClick={() => void spectate(room)}>
                    <Eye size={15} />{t('hub.spectate')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ResumeBar() {
  const t = useT();
  const navigate = useUiStore((s) => s.navigate);
  const resumeLocal = useGameStore((s) => s.resumeLocal);
  const [saved] = useState(loadSession);
  if (!saved) return null;
  return (
    <button
      type="button"
      className="panel flex items-center gap-3 px-4 py-3 text-left hover:border-brass"
      data-testid="btn-resume-local"
      onClick={() => { if (resumeLocal()) navigate({ view: 'play' }); }}
    >
      <RotateCcw size={18} className="text-accent-text" />
      <span className="font-medium">{t('hub.resume')}</span>
      <span className="text-muted">{t('hub.resumeDetail', { mode: t(`mode.${saved.mode}`), n: saved.step })}</span>
    </button>
  );
}

export function LobbyPage() {
  return (
    <main className="mx-auto grid max-w-6xl gap-4 p-4 lg:grid-cols-[1fr_22rem]" data-testid="page-hub">
      <div className="grid content-start gap-4">
        <GameCatalog />
        <ResumeBar />
        <HotseatPanel />
        <LiveRooms />
      </div>
      <div className="grid content-start gap-4">
        <OnlinePanel />
        <SandboxPanel />
      </div>
    </main>
  );
}

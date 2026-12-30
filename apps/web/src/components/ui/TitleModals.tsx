import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { BRASS_BIRMINGHAM_METADATA } from '@boardgame/game-brass-birmingham';
import { Eye, FlaskConical, Play, RefreshCw, RotateCcw } from 'lucide-react';
import { api } from '../../api/client';
import type { RoomMode, RoomView } from '../../api/types';
import { useT } from '../../i18n';
import { COLOR_IDS } from '../../lib/colors';
import { loadSession, type SavedSession } from '../../lib/session';
import { useAsync } from '../../lib/useAsync';
import { toastError, useAuthStore } from '../../store/authStore';
import { useGameStore } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { ImportButton } from './ImportButton';
import { Medallion } from './PlayerChip';
import { SeatPicker } from './SeatPicker';
import { Segmented } from './Segmented';
import { SteamModal } from './SteamModal';
import '../../styles/title.css';

interface TitleModalProps {
  open: boolean;
  onClose(): void;
}
const ROOM_POLL_MS = 8000;
const COUNTS = [2, 3, 4];

function useCountOptions() {
  const t = useT();
  return COUNTS.map((n) => ({ value: n, label: t('ui.players', { n }) }));
}

/** The game kept on this device, offered in the window of its own kind. */
function ResumeRow({ mode, onClose }: { mode: SavedSession['mode']; onClose(): void }) {
  const t = useT();
  const navigate = useUiStore((s) => s.navigate);
  const resumeLocal = useGameStore((s) => s.resumeLocal);
  const [saved] = useState(loadSession);
  if (saved?.mode !== mode) return null;
  return (
    <button type="button" className="btn resume-row" data-testid="btn-resume-local" onClick={() => {
      if (!resumeLocal()) return;
      onClose();
      navigate({ view: 'play' });
    }}>
      <RotateCcw size={18} aria-hidden />
      <span className="flex-1">{t('menu.resume')}</span>
      <span className="text-muted">{t('hub.resumeDetail', { n: saved.step })}</span>
    </button>
  );
}

const NARROW = '(width < 48rem)';
/** One column, where what is most often wanted comes first. */
const useNarrow = () => useSyncExternalStore(
  (onChange) => {
    const query = window.matchMedia(NARROW);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  },
  () => window.matchMedia(NARROW).matches,
);

interface SeatDraft {
  name: string;
  color: string;
  characterId: string | null;
}
const DEFAULT_CHARACTERS = ['arkwright', 'tinsley', 'watt', 'owen'];

/** Seats and seed for a game on this device. The draft survives closing the window. */
export function LocalSetupModal({ open, onClose }: TitleModalProps) {
  const t = useT();
  const { hotseatCurtainEnabled, setCurtain, navigate } = useUiStore();
  const startLocal = useGameStore((s) => s.startLocal);
  const [count, setCount] = useState(2);
  const [seed, setSeed] = useState('');
  const [seats, setSeats] = useState<SeatDraft[]>(
    COLOR_IDS.map((color, i) => ({ name: '', color, characterId: DEFAULT_CHARACTERS[i]! })),
  );
  const counts = useCountOptions();
  if (!open) return null;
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
      variant: 'standard', seed,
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
    <SteamModal title={t('menu.local')} onClose={onClose} surface="iron" width="46rem" testId="modal-local-setup">
      <ResumeRow mode="hotseat" onClose={onClose} />
      <Segmented label={t('setup.players')} value={count} options={counts} onChange={setCount} testId="hotseat-count" />
      <ol className="seat-list">
        {active.map((seat, i) => (
          <li key={i}>
            <Medallion color={seat.color} name={seat.name || String(i + 1)} characterId={seat.characterId} size={40} />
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
      <div className="grid items-center gap-x-7 gap-y-3 sm:grid-cols-2">
        <label className="flex min-h-11 items-center gap-2.5">
          <input
            type="checkbox"
            className="size-5 accent-[#cfa662]"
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
          aria-label={t('setup.seed')}
          data-testid="hotseat-seed"
          onChange={(e) => setSeed(e.target.value)}
        />
      </div>
      <button type="button" className="steam-pill form-submit form-submit-lone" data-testid="btn-start-hotseat" onClick={start}>
        <Play size={16} aria-hidden />{t('room.start')}
      </button>
    </SteamModal>
  );
}

/** Host or join on the left, everything already running on the right. */
export function OnlineMultiplayerModal({ open, onClose }: TitleModalProps) {
  const t = useT();
  const navigate = useUiStore((s) => s.navigate);
  const { user, requireIdentity } = useAuthStore();
  const [mode, setMode] = useState<RoomMode>('casual');
  const [count, setCount] = useState(4);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const counts = useCountOptions();
  const isNarrow = useNarrow();
  if (!open) return null;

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
        ? await api.createRoom({ gameId: BRASS_BIRMINGHAM_METADATA.id, mode, variant: 'standard', maxPlayers: count })
        : await api.joinRoom(invite);
      navigate({ view: 'room-lobby', roomId: room.id, spectate: false });
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  }
  const create = (
    <section key="create" aria-labelledby="online-title">
      <h3 id="online-title" className="dialog-heading">{t('menu.newRoom')}</h3>
      <div className="space-y-3">
        <Segmented
          label={t('setup.mode')}
          value={mode}
          options={[{ value: 'casual', label: t('setup.casual') }, { value: 'ranked', label: t('setup.ranked') }]}
          onChange={setMode}
          testId="room-mode"
        />
        <Segmented label={t('setup.maxPlayers')} value={count} options={counts} onChange={setCount} testId="room-count" />
        <button type="button" className="steam-pill form-submit" disabled={busy} data-testid="btn-create-room" onClick={() => void enter('create')}>
          {t('hub.createRoom')}
        </button>
      </div>
    </section>
  );
  const join = (
    <form key="join" onSubmit={(e) => { e.preventDefault(); void enter('join'); }}>
      <label className="form-label" htmlFor="room-code">{t('menu.inviteCode')}</label>
      <div className="flex gap-2">
        <input
          id="room-code"
          className="field uppercase"
          value={code}
          maxLength={6}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          data-testid="input-room-code"
          onChange={(e) => setCode(e.target.value)}
        />
        <button type="submit" className="btn whitespace-nowrap" disabled={busy || code.trim().length !== 6} data-testid="btn-join-code">
          {t('hub.join')}
        </button>
      </div>
    </form>
  );
  return (
    <SteamModal title={t('menu.online')} onClose={onClose} surface="iron" width="57rem" testId="modal-online">
      <div className="online-pages">
        <div className="online-entry">{isNarrow ? [join, create] : [create, join]}</div>
        <LiveRooms />
      </div>
    </SteamModal>
  );
}

function LiveRooms() {
  const t = useT();
  const navigate = useUiStore((s) => s.navigate);
  const { user, guest, requireIdentity, startGuest } = useAuthStore();
  const { data, error, reload } = useAsync(useCallback(() => api.rooms(), []));
  // The list stays fresh for as long as someone is looking at it.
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
    <section className="flex min-w-0 flex-col" aria-labelledby="rooms-title" data-testid="live-rooms">
      <header className="flex items-center gap-2">
        <h3 id="rooms-title" className="dialog-heading min-w-0 flex-1">
          {t('hub.liveRooms')}
          {data && data.rooms.length > 0 && <span className="room-count" data-testid="room-total">{data.rooms.length}</span>}
        </h3>
        <button type="button" className="btn btn-quiet btn-icon" aria-label={t('hub.refresh')} title={t('hub.refresh')} onClick={reload}>
          <RefreshCw size={16} />
        </button>
      </header>
      {error ? (
        <p className="rooms-note" data-testid="rooms-error">{t('hub.serverDown')}</p>
      ) : !data ? (
        <p className="rooms-note">{t('ui.loading')}</p>
      ) : data.rooms.length === 0 ? (
        <p className="rooms-note">{t('hub.noRooms')}</p>
      ) : (
        <ul className="room-list">
          {data.rooms.map((room) => {
            const seated = room.seats.some((s) => s.playerId === me);
            const canJoin = seated || (room.status === 'lobby' && room.playerCount < room.maxPlayers);
            const host = room.seats.find((s) => s.playerId === room.hostId)?.displayName ?? '';
            return (
              <li key={room.id} data-testid={`room-row-${room.code}`}>
                <div className="room-who">
                  <div className="truncate font-semibold">{t('hub.host', { name: host })}</div>
                  <div className="text-[13px] text-muted">
                    {t(room.mode === 'ranked' ? 'setup.ranked' : 'setup.casual')} · {t(`room.status.${room.status}`)}
                  </div>
                </div>
                <span>{room.playerCount} / {room.maxPlayers}</span>
                <div className="room-actions">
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

const stopPropagation = (event: Event) => event.stopPropagation();
/** Dismissing a file picker fires a bubbling `cancel`, which the dialog would take for its own and close. */
const keepCancelInside = (element: HTMLElement | null) => element?.addEventListener('cancel', stopPropagation);

/** A free table to edit, or a saved file to open. */
export function SandboxReplayModal({ open, onClose }: TitleModalProps) {
  const t = useT();
  const navigate = useUiStore((s) => s.navigate);
  const startLocal = useGameStore((s) => s.startLocal);
  const [count, setCount] = useState(2);
  const counts = useCountOptions();
  if (!open) return null;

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
    <SteamModal title={t('menu.sandbox')} onClose={onClose} surface="iron" width="32rem" testId="modal-sandbox">
      <ResumeRow mode="sandbox" onClose={onClose} />
      <section className="space-y-3" aria-label={t('hub.sandbox')}>
        <Segmented label={t('setup.players')} value={count} options={counts} onChange={setCount} testId="sandbox-count" />
        <button type="button" className="steam-pill form-submit" data-testid="btn-start-sandbox" onClick={start}>
          <FlaskConical size={16} aria-hidden />{t('hub.startSandbox')}
        </button>
      </section>
      <section className="form-part" aria-label={t('hub.importJson')} ref={keepCancelInside}>
        <ImportButton className="btn w-full" />
      </section>
    </SteamModal>
  );
}

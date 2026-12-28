import { useCallback, useEffect, useState } from 'react';
import { BRASS_BIRMINGHAM_METADATA } from '@boardgame/game-brass-birmingham';
import { Eye, FlaskConical, Play, RefreshCw } from 'lucide-react';
import { api } from '../../api/client';
import type { RoomMode, RoomView } from '../../api/types';
import { useT } from '../../i18n';
import { COLOR_IDS } from '../../lib/colors';
import { useAsync } from '../../lib/useAsync';
import { toastError, useAuthStore } from '../../store/authStore';
import { useGameStore } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { ImportButton } from './ImportButton';
import { Modal } from './Modal';
import { Medallion } from './PlayerChip';
import { SeatPicker } from './SeatPicker';
import { Segmented } from './Segmented';
import '../../styles/title.css';

interface TitleModalProps {
  open: boolean;
  onClose(): void;
}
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

/** The public room list, refreshed while its reader is on screen and the tab is visible. */
export function useRooms(paused = false) {
  const { data, error, reload } = useAsync(useCallback(() => api.rooms(), []));
  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => { if (!document.hidden) reload(); }, ROOM_POLL_MS);
    return () => window.clearInterval(timer);
  }, [reload, paused]);
  return { data, error, reload };
}

interface SeatDraft {
  name: string;
  color: string;
  characterId: string | null;
}
const DEFAULT_CHARACTERS = ['arkwright', 'tinsley', 'watt', 'owen'];

/** Seats, variant and seed for a game on this device. The draft survives closing the window. */
export function LocalSetupModal({ open, onClose }: TitleModalProps) {
  const t = useT();
  const { hotseatCurtainEnabled, setCurtain, navigate } = useUiStore();
  const startLocal = useGameStore((s) => s.startLocal);
  const [count, setCount] = useState(2);
  const [variant, setVariant] = useState<Variant>('standard');
  const [seed, setSeed] = useState('');
  const [seats, setSeats] = useState<SeatDraft[]>(
    COLOR_IDS.map((color, i) => ({ name: '', color, characterId: DEFAULT_CHARACTERS[i]! })),
  );
  const counts = useCountOptions();
  const variants = useVariantOptions();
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
    <Modal title={t('menu.local')} onClose={onClose} width="46rem" testId="modal-local-setup">
      <p className="brass-dialog mb-4 text-muted">{t('hub.hotseatHint')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Segmented label={t('setup.players')} value={count} options={counts} onChange={setCount} testId="hotseat-count" />
        <Segmented label={t('setup.variant')} value={variant} options={variants} onChange={setVariant} testId="hotseat-variant" />
      </div>
      <ol className="my-4 space-y-2">
        {active.map((seat, i) => (
          <li key={i} className="grid items-center gap-2 border-t border-line pt-2 grid-cols-[auto_1fr] md:grid-cols-[auto_1fr_1.5fr]">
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
            <div className="col-span-full md:col-span-1"><SeatPicker
              color={seat.color}
              characterId={seat.characterId}
              takenColors={[]}
              takenCharacters={[]}
              testId={`hotseat-seat-${i}`}
              onColor={(color) => change(i, { color })}
              onCharacter={(characterId) => change(i, { characterId })}
            /></div>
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
        <button type="button" className="btn btn-primary min-h-11 px-6" data-testid="btn-start-hotseat" onClick={start}>
          <Play size={15} />{t('hub.startHotseat')}
        </button>
      </div>
    </Modal>
  );
}

/** Host or join on the left, everything already running on the right. */
export function OnlineMultiplayerModal({ open, onClose }: TitleModalProps) {
  const t = useT();
  const navigate = useUiStore((s) => s.navigate);
  const { user, requireIdentity } = useAuthStore();
  const [mode, setMode] = useState<RoomMode>('casual');
  const [variant, setVariant] = useState<Variant>('standard');
  const [count, setCount] = useState(4);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const counts = useCountOptions();
  const variants = useVariantOptions();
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
    <Modal title={t('menu.online')} onClose={onClose} width="54rem" testId="modal-online">
      <p className="brass-dialog mb-4 text-muted">{t('hub.onlineHint')}</p>
      <div className="grid gap-6 md:grid-cols-[22rem_1fr]">
        <section aria-labelledby="online-title">
          <h3 id="online-title" className="dialog-heading">{t('menu.newRoom')}</h3>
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
            <Segmented label={t('setup.variant')} value={variant} options={variants} onChange={setVariant} testId="room-variant" />
            <Segmented label={t('setup.maxPlayers')} value={count} options={counts} onChange={setCount} testId="room-count" />
            <button
              type="button"
              className="btn btn-primary min-h-11 w-full"
              disabled={busy}
              data-testid="btn-create-room"
              onClick={() => void enter('create')}
            >
              {t('hub.createRoom')}
            </button>
          </div>
          <h3 className="dialog-heading mt-6">{t('menu.inviteCode')}</h3>
          <form
            className="flex gap-2"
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
        <LiveRooms />
      </div>
    </Modal>
  );
}

function LiveRooms() {
  const t = useT();
  const navigate = useUiStore((s) => s.navigate);
  const { user, guest, requireIdentity, startGuest } = useAuthStore();
  const { data, error, reload } = useRooms();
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
      <header className="flex items-start gap-2">
        <h3 id="rooms-title" className="dialog-heading min-w-0 flex-1">{t('hub.liveRooms')}</h3>
        <button type="button" className="btn btn-quiet btn-icon -mt-1.5" aria-label={t('hub.refresh')} title={t('hub.refresh')} onClick={reload}>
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
              <li key={room.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3" data-testid={`room-row-${room.code}`}>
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
    <Modal title={t('menu.sandbox')} onClose={onClose} width="32rem" testId="modal-sandbox">
      <section className="brass-dialog" aria-labelledby="sandbox-title">
        <h3 id="sandbox-title" className="dialog-heading">{t('hub.sandbox')}</h3>
        <p className="mb-3 text-muted">{t('hub.sandboxHint')}</p>
        <Segmented label={t('setup.players')} value={count} options={counts} onChange={setCount} testId="sandbox-count" />
        <button type="button" className="btn btn-primary mt-3 min-h-11 w-full" data-testid="btn-start-sandbox" onClick={start}>
          <FlaskConical size={16} />{t('hub.startSandbox')}
        </button>
      </section>
      <section className="mt-6" aria-labelledby="replay-title" ref={keepCancelInside}>
        <h3 id="replay-title" className="dialog-heading">{t('menu.replayFile')}</h3>
        <p className="mb-3 text-muted">{t('menu.replayFileHint')}</p>
        <ImportButton className="btn min-h-11 w-full" />
      </section>
    </Modal>
  );
}

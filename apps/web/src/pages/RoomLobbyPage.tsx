import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { api } from '../api/client';
import type { RoomView, SeatUpdate, You } from '../api/types';
import { ChatPanel } from '../components/ui/ChatPanel';
import { Medallion } from '../components/ui/PlayerChip';
import { SeatPicker } from '../components/ui/SeatPicker';
import { characterName, useLocale, useT } from '../i18n';
import { toastError, useAuthStore } from '../store/authStore';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';

export function RoomLobbyPage({ room, you }: { room: RoomView; you: You }) {
  const t = useT();
  const locale = useLocale();
  const { navigate, toast } = useUiStore();
  const { send, disconnect } = useGameStore();
  const requireIdentity = useAuthStore((s) => s.requireIdentity);
  const [copied, setCopied] = useState(false);
  const mine = you.role === 'player' ? room.seats.find((s) => s.playerId === you.id) : undefined;
  const everyoneReady = room.seats.every((s) => s.ready || s.playerId === room.hostId);
  const blocked = room.playerCount < 2 ? t('room.waitPlayers') : !everyoneReady ? t('room.waitReady') : null;

  async function act(request: ReturnType<typeof send>) {
    const outcome = await request;
    if (!outcome.ok) toast(outcome.error, 'error');
  }
  const update = (patch: SeatUpdate) => void act(send('seat:update', patch));

  async function copy() {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      toastError(err);
    }
  }
  async function leave() {
    try {
      if (mine) await api.leaveRoom(room.id);
      disconnect();
      navigate({ view: 'hub' });
    } catch (err) {
      toastError(err);
    }
  }
  async function takeSeat() {
    if (!(await requireIdentity(room.mode))) return;
    try {
      await api.joinRoom(room.code);
      navigate({ view: 'room-lobby', roomId: room.id, spectate: false });
    } catch (err) {
      toastError(err);
    }
  }

  return (
    <main className="tabletop subpage" data-testid="page-room-lobby">
      <div className="subpage-body max-w-5xl lg:grid-cols-[1fr_20rem]">
        <section className="plaque p-5">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-brass/50 pb-4">
            <div>
              <h1 className="display text-2xl">{t('room.title')}</h1>
              <p className="mt-1 text-muted">
                {t(room.mode === 'ranked' ? 'setup.ranked' : 'setup.casual')} · {t(room.variant === 'introductory' ? 'setup.introductory' : 'setup.standard')} · {t('room.spectators', { n: room.spectatorCount })}
              </p>
            </div>
            <button type="button" className="btn gap-3 px-4 py-2" aria-label={`${t('room.code')} ${room.code} ${t('ui.copy')}`} data-testid="btn-copy-code" onClick={() => void copy()}>
              <span className="text-[13px] text-muted">{t('room.code')}</span>
              <span className="text-xl font-bold tracking-[0.2em] text-accent-text" data-testid="room-code">{room.code}</span>
              {copied ? <Check size={17} /> : <Copy size={17} />}
            </button>
          </div>
          <h2 className="mt-4 mb-1 font-semibold">{t('room.seats')}</h2>
          <ol>
            {Array.from({ length: room.maxPlayers }, (_, i) => {
              const seat = room.seats.find((s) => s.seatIndex === i);
              if (!seat) return <li key={i} className="border-t border-line py-4 text-muted first:border-0">{t('room.empty')}</li>;
              const others = room.seats.filter((s) => s !== seat);
              const notes = [
                seat.playerId === room.hostId && t('room.host'),
                seat.playerId === you.id && t('room.you'),
                !seat.connected && t('room.disconnected'),
              ].filter(Boolean).join(' · ');
              return (
                <li key={i} className="flex flex-wrap items-center gap-3 border-t border-line py-3 first:border-0" data-testid={`seat-${i}`}>
                  <Medallion color={seat.color} name={seat.displayName} characterId={seat.characterId} size={46} />
                  <div className="min-w-32 flex-1">
                    <div className="font-medium">{seat.displayName} <span className="text-[13px] font-normal text-muted">{notes}</span></div>
                    {seat !== mine && <div className="text-[13px] text-muted">{characterName(seat.characterId, locale) ?? t('setup.anyCharacter')}</div>}
                  </div>
                  {seat === mine && (
                    <SeatPicker
                      color={seat.color}
                      characterId={seat.characterId}
                      takenColors={others.map((s) => s.color)}
                      takenCharacters={others.flatMap((s) => s.characterId ?? [])}
                      testId="my-seat"
                      onColor={(color) => update({ color })}
                      onCharacter={(characterId) => update({ characterId })}
                    />
                  )}
                  {seat.playerId !== room.hostId && (
                    <span className={seat.ready ? 'text-good' : 'text-muted'}>{t(seat.ready ? 'room.ready' : 'room.notReady')}</span>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
            <span className="flex-1 text-muted">{you.isHost && mine ? blocked : mine?.ready ? t('room.waitHost') : null}</span>
            <button type="button" className="btn" data-testid="btn-leave-room" onClick={() => void leave()}>{t('room.leave')}</button>
            {!mine && room.playerCount < room.maxPlayers && (
              <button type="button" className="btn btn-primary" data-testid="btn-take-seat" onClick={() => void takeSeat()}>{t('room.takeSeat')}</button>
            )}
            {mine && !you.isHost && (
              <button type="button" className={`btn ${mine.ready ? '' : 'btn-primary'}`} data-testid="btn-ready" onClick={() => update({ ready: !mine.ready })}>
                {t(mine.ready ? 'room.unready' : 'room.setReady')}
              </button>
            )}
            {mine && you.isHost && (
              <button type="button" className="btn btn-primary" disabled={blocked !== null} data-testid="btn-start-game" onClick={() => void act(send('game:start'))}>
                {t('room.start')}
              </button>
            )}
          </div>
        </section>
        <section className="plaque flex h-96 flex-col lg:h-auto lg:min-h-96">
          <h2 className="display border-b border-brass/50 px-4 py-3 text-lg">{t('chat.title')}</h2>
          <div className="min-h-0 flex-1"><ChatPanel /></div>
        </section>
      </div>
    </main>
  );
}

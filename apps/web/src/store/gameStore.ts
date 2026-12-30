import { useMemo } from 'react';
import { create } from 'zustand';
import { branchSandboxAt, createReplayDocument, type GameResultEntry, type PlayerSeatInput } from '@boardgame/platform-core';
import {
  BRASS_BIRMINGHAM_GAME_ID,
  applySandboxPatch,
  brassBirminghamGame as game,
  type BrassAction,
  type BrassLegalHints,
  type BrassState,
  type SandboxPatch,
} from '@boardgame/game-brass-birmingham';
import { api, ApiError } from '../api/client';
import type { ChatView, ClientPayloads, FinalScore, GameView, RoomView, ServerMessage, You } from '../api/types';
import { RoomSocket, type SocketStatus } from '../api/ws';
import { translate } from '../i18n';
import { errorText } from '../i18n/errors';
import { describeAction, inferEvent, type LogEntry } from '../lib/log';
import {
  BadFileError, buildSnapshots, downloadReplay, loadSession, parseReplayFile, ReplayStepError, saveSession, type BrassReplay,
} from '../lib/session';
import { playMoveCues } from '../lib/tabletopAudio';
import { hintsFor, hydrateView, NO_HINTS } from '../lib/view';
import { describeError, useAuthStore } from './authStore';
import { useUiStore } from './uiStore';

export type LocalMode = 'hotseat' | 'sandbox' | 'replay';
export type TableMode = LocalMode | 'online' | 'spectator';

interface Checkpoint {
  doc: BrassReplay;
  states: BrassState[];
  step: number;
}
export interface LocalSession extends Checkpoint {
  mode: LocalMode;
  /** Sandbox edits start a new document; these hold the documents on either side of the current one. */
  past: Checkpoint[];
  future: Checkpoint[];
}
export const canUndo = (local: LocalSession) => local.step > 0 || local.past.length > 0;
export const canRedo = (local: LocalSession) => local.step < local.doc.actions.length || local.future.length > 0;
export interface OnlineSession {
  mode: 'online' | 'spectator';
  roomId: string;
  status: SocketStatus;
  room: RoomView | null;
  you: You | null;
  game: GameView | null;
  state: BrassState | null;
  chat: ChatView[];
  log: LogEntry[];
  finalScores: FinalScore[] | null;
  fatal: ApiError | null;
}
export interface HotseatSetup {
  variant: 'standard' | 'introductory';
  players: PlayerSeatInput[];
  seed?: string;
}
export type ActionOutcome = { ok: true } | { ok: false; error: string };

interface GameStore {
  local: LocalSession | null;
  online: OnlineSession | null;
  /** Whose hand a sandbox or replay shows; null follows the active player. */
  viewerId: string | null;
  awaitingRevealForPlayerId: string | null;
  scoreboard: 'final' | 'canal' | null;

  startLocal(mode: 'hotseat' | 'sandbox', setup: HotseatSetup): void;
  resumeLocal(): boolean;
  openReplay(doc: BrassReplay): void;
  importFile(raw: string): void;
  branchToSandbox(): void;
  watchLocalReplay(): void;
  goToStep(step: number): void;
  undo(): void;
  redo(): void;
  applyPatch(patch: SandboxPatch | SandboxPatch[]): ActionOutcome;
  actAs(playerId: string): void;
  setViewer(playerId: string | null): void;
  reveal(): void;
  showScoreboard(which: 'final' | 'canal' | null): void;
  exportReplay(): Promise<void>;

  submit(action: BrassAction): Promise<ActionOutcome>;

  connect(roomId: string, spectate: boolean): void;
  disconnect(): void;
  send<K extends keyof ClientPayloads>(
    type: K, ...payload: ClientPayloads[K] extends undefined ? [] : [ClientPayloads[K]]
  ): Promise<ActionOutcome>;
}

let socket: RoomSocket | null = null;

const newSeed = () => crypto.randomUUID();
const current = (state: BrassState) => game.getCurrentPlayerIds(state)[0] ?? null;

export const useGameStore = create<GameStore>()((set, get) => {
  /** Hides the next hand whenever the person holding the device has to change. */
  function curtainFor(session: LocalSession, previous: string | null): string | null {
    if (session.mode !== 'hotseat' || !useUiStore.getState().hotseatCurtainEnabled) return null;
    const next = current(session.states[session.step]!);
    if (next === previous) return get().awaitingRevealForPlayerId === next ? next : null;
    return next;
  }

  function open(session: LocalSession): void {
    get().disconnect();
    set({
      local: session, viewerId: null, scoreboard: null,
      awaitingRevealForPlayerId: curtainFor(session, null),
    });
    save(session);
  }
  function update(patch: Partial<LocalSession>, extra: Partial<GameStore> = {}): void {
    const { local } = get();
    if (!local) return;
    const next = { ...local, ...patch };
    set({ local: next, awaitingRevealForPlayerId: curtainFor(next, current(local.states[local.step]!)), ...extra });
    save(next);
  }
  function save({ mode, doc, step }: LocalSession): void {
    if (mode !== 'replay') saveSession({ mode, doc, step });
  }
  function start(mode: LocalMode, doc: BrassReplay, states = buildSnapshots(doc), step = doc.actions.length): void {
    open({ mode, doc, states, step, past: [], future: [] });
  }
  /** Sandbox edits are not game actions, so each begins a fresh document from the edited state. */
  function editState(state: BrassState): void {
    const { local } = get();
    if (!local || local.mode !== 'sandbox') return;
    const { doc, states, step, past } = local;
    const edited = createReplayDocument({
      gameId: doc.gameId, seed: doc.seed, config: doc.config, initialSnapshot: state,
    }) as BrassReplay;
    update({ doc: edited, states: [state], step: 0, past: [...past, { doc, states, step }], future: [] });
  }

  function patchOnline(patch: Partial<OnlineSession>): void {
    set((s) => (s.online ? { online: { ...s.online, ...patch } } : s));
  }
  function receiveGame(view: GameView): void {
    const { online } = get();
    if (!online) return;
    const state = hydrateView(view.view);
    let { log } = online;
    const before = online.game;
    if (view.reason === 'undo') {
      log = log.filter((entry) => entry.seq <= view.seq);
    } else if (view.reason === 'action' && before && online.state && view.seq === before.seq + 1) {
      const playerId = before.currentPlayerIds[0] ?? '';
      const event = inferEvent(online.state, state, playerId);
      log = [...log, { seq: view.seq, playerId, event }];
      const mine = online.you?.role === 'player' && view.currentPlayerIds.includes(online.you.id);
      playMoveCues(online.state, state, event.kind, mine && !before.currentPlayerIds.includes(online.you!.id));
    }
    patchOnline({ game: view, state, log });
    if (view.isGameOver && !before?.isGameOver) set({ scoreboard: 'final' });
    else if (online.state?.era === 'canal' && state.era === 'rail') set({ scoreboard: 'canal' });
  }
  function receive(message: ServerMessage): void {
    const { online } = get();
    if (!online) return;
    const { locale, toast } = useUiStore.getState();
    switch (message.type) {
      case 'room:state': return patchOnline(message.payload);
      case 'game:state': return receiveGame(message.payload);
      case 'game:over': return patchOnline({ finalScores: message.payload.finalScores });
      case 'chat:history': return patchOnline({ chat: message.payload.messages });
      case 'chat:message': return patchOnline({ chat: [...online.chat, message.payload].slice(-100) });
      case 'undo:result':
        if (message.payload.reason === 'voted') {
          toast(translate(locale, message.payload.approved ? 'undo.approved' : 'undo.rejected'));
        }
        return;
      case 'error': return toast(describeError(new ApiError(0, message.payload.code, message.payload.message)), 'error');
    }
  }

  return {
    local: null,
    online: null,
    viewerId: null,
    awaitingRevealForPlayerId: null,
    scoreboard: null,

    startLocal(mode, { variant, players, seed }) {
      start(mode, createReplayDocument({
        gameId: BRASS_BIRMINGHAM_GAME_ID, seed: seed?.trim() || newSeed(), config: { variant, players },
      }) as BrassReplay);
    },
    resumeLocal() {
      const saved = loadSession();
      if (!saved) return false;
      try {
        const states = buildSnapshots(saved.doc);
        start(saved.mode, saved.doc, states, Math.max(0, Math.min(saved.step, saved.doc.actions.length)));
        return true;
      } catch {
        return false;
      }
    },
    openReplay: (doc) => start('replay', doc, buildSnapshots(doc), 0),
    importFile(raw) {
      const { locale } = useUiStore.getState();
      try {
        const { doc, states } = parseReplayFile(raw);
        // A bare snapshot is a saved sandbox. Anything with moves opens on the timeline.
        if (doc.actions.length) start('replay', doc, states, 0);
        else start('sandbox', doc, states);
      } catch (err) {
        if (err instanceof BadFileError) throw new Error(translate(locale, 'table.badFile'));
        if (err instanceof ReplayStepError && locale === 'ko') throw new Error(`#${err.step}: ${errorText(locale, err.code, err.reason)}`);
        throw err;
      }
    },
    branchToSandbox() {
      const { local } = get();
      if (!local) return;
      const doc = branchSandboxAt(game, local.doc, local.step);
      start('sandbox', doc);
    },
    watchLocalReplay() {
      const { local } = get();
      if (local) start('replay', local.doc, local.states, 0);
    },
    goToStep(step) {
      const { local } = get();
      if (local) update({ step: Math.max(0, Math.min(step, local.doc.actions.length)) });
    },
    undo() {
      const { local } = get();
      if (!local || local.mode === 'replay') return;
      if (local.step > 0) return update({ step: local.step - 1 }, { scoreboard: null });
      const previous = local.past.at(-1);
      if (!previous) return;
      const { doc, states, step } = local;
      update({ ...previous, past: local.past.slice(0, -1), future: [{ doc, states, step }, ...local.future] });
    },
    redo() {
      const { local } = get();
      if (!local || local.mode === 'replay') return;
      if (local.step < local.doc.actions.length) return update({ step: local.step + 1 });
      const [next, ...future] = local.future;
      if (!next) return;
      const { doc, states, step } = local;
      update({ ...next, past: [...local.past, { doc, states, step }], future });
    },
    applyPatch(patch) {
      const { local } = get();
      if (!local) return { ok: false, error: '' };
      try {
        editState(applySandboxPatch(local.states[local.step]!, patch));
        return { ok: true };
      } catch (err) {
        const code = (err as { code?: string }).code;
        return { ok: false, error: describeError(code ? new ApiError(0, code, (err as Error).message) : err) };
      }
    },
    actAs(playerId) {
      const { local } = get();
      const state = local?.states[local.step];
      if (!state || state.gameOver || state.pendingDecision || current(state) === playerId) return;
      // Swap places in the turn order, so everyone still gets exactly one turn this round.
      const next = structuredClone(state);
      const from = next.turnOrder.indexOf(playerId);
      const here = next.currentPlayerIndex;
      [next.turnOrder[here], next.turnOrder[from]] = [next.turnOrder[from]!, next.turnOrder[here]!];
      editState(next);
      set({ viewerId: null });
    },
    setViewer: (viewerId) => set({ viewerId }),
    reveal: () => set({ awaitingRevealForPlayerId: null }),
    showScoreboard: (scoreboard) => set({ scoreboard }),
    async exportReplay() {
      const { local, online } = get();
      if (local) {
        // Undone moves are kept for redo but are not part of the game as it stands.
        const doc = local.mode === 'replay' ? local.doc : { ...local.doc, actions: local.doc.actions.slice(0, local.step) };
        downloadReplay(doc, `brass-${local.mode}-${local.step}`);
      } else if (online?.game) {
        downloadReplay(await api.replay(online.game.matchId), `brass-${online.room?.code ?? 'match'}`);
      }
    },

    async submit(action) {
      const { local, online } = get();
      if (online) {
        return get().send('game:action', { action, expectedSeq: online.game?.seq ?? 0 });
      }
      const state = local?.states[local.step];
      const playerId = state && current(state);
      if (!local || !state || !playerId || local.mode === 'replay') return { ok: false, error: '' };
      const check = game.validateAction(state, playerId, action);
      if (!check.ok) return { ok: false, error: describeError(new ApiError(0, check.code, check.message)) };
      const next = game.applyAction(state, playerId, action).state;
      const { step, doc, states } = local;
      const entry = { seq: step + 1, playerId, action, timestamp: new Date().toISOString() };
      const scoreboard = next.gameOver ? 'final' : state.era !== next.era ? 'canal' : null;
      update({
        doc: { ...doc, actions: [...doc.actions.slice(0, step), entry] },
        states: [...states.slice(0, step + 1), next],
        step: step + 1,
        future: [],
      }, { scoreboard, viewerId: null });
      playMoveCues(state, next, action.type, !next.gameOver && current(next) !== playerId);
      return { ok: true };
    },

    connect(roomId, spectate) {
      const mode = spectate ? 'spectator' : 'online';
      const { online } = get();
      if (online?.roomId === roomId && online.mode === mode && !online.fatal) return;
      get().disconnect();
      set({
        local: null, viewerId: null, scoreboard: null, awaitingRevealForPlayerId: null,
        online: {
          mode, roomId, status: 'connecting', room: null, you: null, game: null, state: null,
          chat: [], log: [], finalScores: null, fatal: null,
        },
      });
      socket = new RoomSocket(roomId, {
        spectator: spectate,
        guestToken: useAuthStore.getState().guestToken,
        onMessage: receive,
        onStatus: (status) => patchOnline({ status }),
        onFatal: (fatal) => patchOnline({ fatal }),
      });
    },
    disconnect() {
      const closing = socket;
      socket = null;
      if (get().online) set({ online: null, scoreboard: null });
      closing?.close();
    },
    async send(type, ...payload) {
      if (!socket) return { ok: false, error: describeError(new ApiError(0, 'NETWORK_ERROR', 'Not connected')) };
      try {
        await socket.request(type, ...payload);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: describeError(err) };
      }
    },
  };
});

export interface Table {
  mode: TableMode;
  state: BrassState;
  hints: BrassLegalHints;
  currentId: string | null;
  /** This device may act for the current player right now. */
  canAct: boolean;
  /** Whose hand the bottom bar shows, or null for spectators. */
  handOwnerId: string | null;
  handVisible: boolean;
  results: GameResultEntry[] | null;
  /** Changes whenever the position changes; drafts made for an older position are dropped. */
  positionKey: string;
}

/** The one description of the table every component reads, whatever mode is running. */
export function useTable(): Table | null {
  const { local, online, viewerId, awaitingRevealForPlayerId } = useGameStore();
  return useMemo(() => {
    if (online) {
      const { game: view, state, you, status } = online;
      if (!view || !state) return null;
      const seated = online.mode === 'online' && you?.role === 'player';
      const canAct = seated && status === 'open' && view.hints !== null;
      return {
        mode: online.mode === 'online' && you?.role === 'spectator' ? 'spectator' : online.mode,
        state, canAct,
        hints: canAct ? view.hints! : NO_HINTS,
        currentId: view.currentPlayerIds[0] ?? null,
        handOwnerId: seated ? you.id : null,
        handVisible: seated,
        results: view.results,
        positionKey: `${view.matchId}:${view.seq}:${view.reason === 'undo'}`,
      };
    }
    const state = local?.states[local.step];
    if (!local || !state) return null;
    const currentId = current(state);
    const handOwnerId = (local.mode === 'hotseat' ? null : viewerId) ?? currentId ?? state.turnOrder[0]!;
    const canAct = local.mode !== 'replay' && currentId !== null && handOwnerId === currentId && !awaitingRevealForPlayerId;
    return {
      mode: local.mode, state, currentId, canAct, handOwnerId,
      hints: canAct ? hintsFor(state, currentId) : NO_HINTS,
      handVisible: !awaitingRevealForPlayerId,
      results: state.gameOver ? game.getResults(state) : null,
      positionKey: `${local.past.length}:${local.step}`,
    };
  }, [local, online, viewerId, awaitingRevealForPlayerId]);
}

export function useLogEntries(): LogEntry[] {
  const { local, online } = useGameStore();
  return useMemo(() => {
    if (online) return online.log;
    if (!local) return [];
    const shown = local.mode === 'replay' ? local.doc.actions : local.doc.actions.slice(0, local.step);
    return shown.map(({ playerId, action }, i) => ({
      seq: i + 1, playerId, event: describeAction(local.states[i]!, playerId, action),
    }));
  }, [local, online]);
}

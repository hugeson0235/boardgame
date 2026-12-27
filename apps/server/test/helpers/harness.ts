import type { AddressInfo } from 'node:net';
import { createGameRegistry } from '@boardgame/platform-core';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { WebSocket } from 'ws';
import { buildApp, type BuildAppOptions } from '../../src/app.js';
import type { ClientMessage, GameView, RoomView, ServerMessage } from '../../src/rooms/protocol.js';
import { GAME_ID, secretHandGame, type SecretHandView } from './secret-hand-game.js';

export const PASSWORD = 'correct horse battery';

export function startApp(options: Partial<BuildAppOptions> = {}): Promise<FastifyInstance> {
  return buildApp({
    registry: createGameRegistry().register(secretHandGame),
    sqlitePath: ':memory:',
    ...options,
    config: {
      appOrigin: 'http://localhost:5173',
      sessionSecret: 'test-secret',
      googleClientId: undefined,
      googleClientSecret: undefined,
      ...options.config,
    },
  });
}

/** A browser-like client: keeps cookies between requests. */
export class Browser {
  readonly cookies = new Map<string, string>();
  id = '';

  constructor(readonly app: FastifyInstance) {}

  get cookieHeader(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; ');
  }

  async request(method: InjectOptions['method'], url: string, body?: object) {
    const response = await this.app.inject({
      method: method!,
      url,
      headers: { cookie: this.cookieHeader },
      ...(body ? { payload: body } : {}),
    });
    for (const cookie of response.cookies) {
      if (cookie.value === '') this.cookies.delete(cookie.name);
      else this.cookies.set(cookie.name, cookie.value);
    }
    const isJson = String(response.headers['content-type']).includes('json');
    return {
      status: response.statusCode,
      headers: response.headers,
      cookies: response.cookies,
      body: (isJson ? response.json() : response.body) as any,
    };
  }

  get = (url: string) => this.request('GET', url);
  post = (url: string, body?: object) => this.request('POST', url, body);
}

export async function registerUser(app: FastifyInstance, name: string): Promise<Browser> {
  const browser = new Browser(app);
  const response = await browser.post('/api/auth/register', {
    email: `${name}@example.com`,
    username: name,
    displayName: name.toUpperCase(),
    password: PASSWORD,
  });
  browser.id = response.body.user.id;
  return browser;
}

export async function createGuest(app: FastifyInstance, displayName: string): Promise<Browser> {
  const browser = new Browser(app);
  browser.id = (await browser.post('/api/auth/guest', { displayName })).body.guest.id;
  return browser;
}

type MessageOf<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;
type Reply = { ok: true } | { ok: false; code: string };

export class Socket {
  readonly messages: ServerMessage[] = [];
  /** Exact bytes received, for asserting that secrets never crossed the wire. */
  readonly frames: string[] = [];
  private waiters: (() => void)[] = [];
  private nextRequest = 1;

  private constructor(private readonly ws: WebSocket) {
    ws.on('message', (data) => {
      const raw = data.toString();
      this.frames.push(raw);
      this.messages.push(JSON.parse(raw));
      for (const wake of this.waiters.splice(0)) wake();
    });
  }

  static async open(browser: Browser, roomId: string, query = '', headers = {}): Promise<Socket> {
    const { app } = browser;
    if (!app.server.listening) await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.server.address() as AddressInfo;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/rooms/${roomId}${query}`, {
      headers: { ...(browser.cookies.size > 0 ? { cookie: browser.cookieHeader } : {}), ...headers },
    });
    const socket = new Socket(ws);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('unexpected-response', (_req, res) => {
        reject(new Error(`HTTP ${res.statusCode}`));
        ws.on('error', () => undefined);
        ws.terminate();
      });
      ws.once('error', reject);
    });
    await socket.waitFor('chat:history');
    return socket;
  }

  async waitFor<T extends ServerMessage['type']>(
    type: T,
    matches: (message: MessageOf<T>) => boolean = () => true,
  ): Promise<MessageOf<T>> {
    const deadline = Date.now() + 5000;
    for (;;) {
      const found = this.messages.findLast(
        (m): m is MessageOf<T> => m.type === type && matches(m as MessageOf<T>),
      );
      if (found) return found;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(`Timed out waiting for ${type}; got ${this.messages.map((m) => m.type).join(', ')}`);
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, remaining);
        this.waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  /** Sends a message and resolves with the server's ack or error for it. */
  async request(type: ClientMessage['type'], payload?: unknown): Promise<Reply> {
    const requestId = `r${this.nextRequest++}`;
    this.sendRaw(JSON.stringify({ type, payload, requestId }));
    const reply = await Promise.race([
      this.waitFor('ack', (m) => m.requestId === requestId),
      this.waitFor('error', (m) => m.requestId === requestId),
    ]);
    return reply.type === 'ack' ? { ok: true } : { ok: false, code: reply.payload.code };
  }

  sendRaw(data: string): void {
    this.ws.send(data);
  }

  /** Latest state, after a round trip that flushes everything queued before it. */
  async game(): Promise<Omit<GameView, 'view'> & { view: SecretHandView }> {
    await this.request('ping');
    return (await this.waitFor('game:state')).payload as Omit<GameView, 'view'> & { view: SecretHandView };
  }

  async room(): Promise<RoomView> {
    await this.request('ping');
    return (await this.waitFor('room:state')).payload.room;
  }

  async close(): Promise<void> {
    if (this.ws.readyState === WebSocket.CLOSED) return;
    const closed = new Promise((resolve) => this.ws.once('close', resolve));
    this.ws.close();
    await closed;
  }
}

export interface Table {
  room: RoomView;
  players: Browser[];
  sockets: Socket[];
  matchId: string;
}

/** Seats everyone, readies up and starts; `players[0]` hosts and moves first. */
export async function startGame(
  players: Browser[],
  options: { mode: 'ranked' | 'casual'; variant?: string },
): Promise<Table> {
  const created = await players[0]!.post('/api/rooms', { gameId: GAME_ID, ...options });
  const { id, code } = created.body.room as RoomView;
  for (const player of players.slice(1)) await player.post(`/api/rooms/join/${code}`);
  const sockets: Socket[] = [];
  for (const player of players) sockets.push(await Socket.open(player, id));
  for (const socket of sockets.slice(1)) await socket.request('seat:update', { ready: true });
  const started = await sockets[0]!.request('game:start');
  if (!started.ok) throw new Error(`Could not start: ${started.code}`);
  const room = await sockets[0]!.room();
  return { room, players, sockets, matchId: room.matchId! };
}

/** Plays the first card of whoever's turn it is. */
export async function playTurn(table: Table): Promise<void> {
  const { currentPlayerIds } = await table.sockets[0]!.game();
  const socket = table.sockets[table.players.findIndex((p) => p.id === currentPlayerIds[0])]!;
  const { view } = await socket.game();
  const reply = await socket.request('game:action', { action: { type: 'play', card: view.hand![0] } });
  if (!reply.ok) throw new Error(`Turn rejected: ${reply.code}`);
}

export async function playToEnd(table: Table): Promise<void> {
  while (!(await table.sockets[0]!.game()).isGameOver) await playTurn(table);
}

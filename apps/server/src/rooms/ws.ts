import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { WebSocketServer, type WebSocket } from 'ws';
import type { AppContext } from '../context.js';
import { AppError } from '../lib/errors.js';
import { spectatorsNotSupported, type RoomClient } from './manager.js';
import { clientMessageSchema, type ServerMessage } from './protocol.js';

const MAX_PAYLOAD_BYTES = 64 * 1024;
const HEARTBEAT_MS = 30_000;

export function attachWebSocketServer(app: FastifyInstance, ctx: AppContext): void {
  const { config, rooms, sessions } = ctx;
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
  const alive = new WeakSet<WebSocket>();

  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!alive.delete(socket)) socket.terminate();
      else socket.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  /** Browsers send cookies on WebSocket handshakes without CORS checks, so check Origin here. */
  function isAllowedOrigin(request: IncomingMessage): boolean {
    const { origin, host } = request.headers;
    if (!origin) return true;
    if (origin === config.appOrigin || origin === config.serverOrigin) return true;
    return URL.canParse(origin) && new URL(origin).host === host;
  }

  async function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const roomId = /^\/ws\/rooms\/([\w-]+)\/?$/.exec(url.pathname)?.[1];
    if (!roomId) throw new AppError(404, 'NOT_FOUND', 'Unknown WebSocket path');
    if (!isAllowedOrigin(request)) throw new AppError(403, 'FORBIDDEN_ORIGIN', 'Origin not allowed');

    const identity = await sessions.resolveIdentity(
      request.headers.cookie,
      url.searchParams.get('guestToken') ?? undefined,
    );
    if (!identity) throw new AppError(401, 'UNAUTHENTICATED', 'Log in or continue as a guest first');
    const room = await rooms.open(roomId);
    const forceSpectator = url.searchParams.get('role') === 'spectator';
    if (!room.canSpectate && (forceSpectator || !room.isSeated(identity.id))) throw spectatorsNotSupported();
    if (socket.destroyed) return;

    wss.handleUpgrade(request, socket, head, (ws) => {
      const client: RoomClient = {
        identity,
        forceSpectator,
        send: (message) => send(ws, message),
        close: () => ws.close(1000),
      };
      alive.add(ws);
      ws.on('pong', () => alive.add(ws));
      ws.on('error', (err) => app.log.debug({ err }, 'WebSocket error'));
      ws.on('close', () => {
        room.disconnect(client).catch((err) => app.log.error({ err }, 'WebSocket disconnect failed'));
      });
      room.connect(client).catch((err) => {
        reportError(ws, err);
        ws.close(1011);
      });
      ws.on('message', (data) => {
        void handleFrame(ws, data.toString(), async (message) => {
          if (message.type !== 'ping' && identity.kind === 'user' && identity.sessionTokenHash) {
            const active = await sessions.isSessionActive(identity.sessionTokenHash);
            if (!active) {
              ws.close(4001, 'Session revoked');
              throw new AppError(401, 'SESSION_REVOKED', 'Session has expired or been logged out');
            }
          }
          await room.handle(client, message);
        });
      });
    });
  }

  async function handleFrame(
    ws: WebSocket,
    raw: string,
    handle: (message: ReturnType<typeof clientMessageSchema.parse>) => Promise<void>,
  ): Promise<void> {
    let requestId: string | undefined;
    try {
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        throw new AppError(400, 'INVALID_MESSAGE', 'Message is not valid JSON');
      }
      const candidate = (json as { requestId?: unknown } | null)?.requestId;
      if (typeof candidate === 'string') requestId = candidate.slice(0, 64);
      const parsed = clientMessageSchema.safeParse(json);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new AppError(400, 'INVALID_MESSAGE', `${issue?.path.join('.') || 'message'}: ${issue?.message}`);
      }
      await handle(parsed.data);
      if (requestId !== undefined) send(ws, { type: 'ack', requestId });
    } catch (err) {
      reportError(ws, err, requestId);
    }
  }

  function send(ws: WebSocket, message: ServerMessage): void {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  }

  function reportError(ws: WebSocket, err: unknown, requestId?: string): void {
    const known = err instanceof AppError;
    if (!known) app.log.error({ err }, 'WebSocket message failed');
    send(ws, {
      type: 'error',
      payload: {
        code: known ? err.code : 'INTERNAL_ERROR',
        message: known ? err.message : 'Something went wrong',
      },
      requestId,
    });
  }

  app.server.on('upgrade', (request, socket, head) => {
    const ignoreError = () => socket.destroy();
    socket.on('error', ignoreError);
    upgrade(request, socket, head)
      .catch((err) => {
        const known = err instanceof AppError;
        if (!known) app.log.error({ err }, 'WebSocket upgrade failed');
        const status = known ? err.statusCode : 500;
        const body = JSON.stringify({
          error: { code: known ? err.code : 'INTERNAL_ERROR', message: known ? err.message : 'Upgrade failed' },
        });
        socket.end(
          `HTTP/1.1 ${status} Rejected\r\nContent-Type: application/json\r\n` +
            `Content-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`,
        );
      })
      .finally(() => socket.off('error', ignoreError));
  });

  // Before the HTTP server stops listening, because it waits for upgraded connections to end.
  app.addHook('preClose', async () => {
    clearInterval(heartbeat);
    await rooms.shutdown();
    for (const socket of wss.clients) socket.terminate();
    wss.close();
  });
}

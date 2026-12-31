import { api, API_ORIGIN, ApiError } from './client';
import type { ClientPayloads, ServerMessage } from './types';

export type SocketStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface RoomSocketOptions {
  spectator?: boolean;
  guestToken?: string | null;
  onMessage(message: ServerMessage): void;
  onStatus(status: SocketStatus): void;
  /** The room no longer exists, or this visitor may not enter it. No further retries follow. */
  onFatal(error: ApiError): void;
}

const REQUEST_TIMEOUT_MS = 10_000;
const PING_MS = 20_000;
const PONG_TIMEOUT_MS = 8_000;
const MAX_BACKOFF_MS = 15_000;

interface Pending {
  resolve(): void;
  reject(error: ApiError): void;
  timer: number;
}

const connectionLost = () => new ApiError(0, 'NETWORK_ERROR', 'The connection was lost');

export class RoomSocket {
  private socket: WebSocket | null = null;
  private readonly pending = new Map<string, Pending>();
  private nextRequest = 1;
  private attempts = 0;
  private disposed = false;
  private retryTimer = 0;
  private pingTimer = 0;
  private pongTimer = 0;

  constructor(
    private readonly roomId: string,
    private readonly options: RoomSocketOptions,
  ) {
    window.addEventListener('online', this.retryNow);
    this.open();
  }

  /** Resolves on the server's `ack` and rejects on its `error`, a timeout or a lost connection. */
  request<K extends keyof ClientPayloads>(
    type: K,
    ...[payload]: ClientPayloads[K] extends undefined ? [] : [ClientPayloads[K]]
  ): Promise<void> {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(connectionLost());
    const requestId = `r${this.nextRequest++}`;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(requestId);
        reject(new ApiError(0, 'NETWORK_ERROR', 'The server did not answer in time'));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(requestId, { resolve, reject, timer });
      socket.send(JSON.stringify({ type, payload, requestId }));
    });
  }

  close(): void {
    this.disposed = true;
    window.removeEventListener('online', this.retryNow);
    window.clearTimeout(this.retryTimer);
    this.stopKeepalive();
    this.rejectPending();
    this.socket?.close(1000);
    this.socket = null;
    this.options.onStatus('closed');
  }

  private readonly retryNow = () => {
    if (this.disposed || this.socket) return;
    window.clearTimeout(this.retryTimer);
    this.open();
  };

  private open(): void {
    this.options.onStatus(this.attempts === 0 ? 'connecting' : 'reconnecting');
    const url = new URL(`/ws/rooms/${encodeURIComponent(this.roomId)}`, API_ORIGIN || window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    if (this.options.spectator) url.searchParams.set('role', 'spectator');
    if (this.options.guestToken) url.searchParams.set('guestToken', this.options.guestToken);

    const socket = new WebSocket(url);
    this.socket = socket;
    socket.onopen = () => {
      this.attempts = 0;
      this.options.onStatus('open');
      this.pingTimer = window.setInterval(() => this.ping(socket), PING_MS);
    };
    socket.onmessage = (event) => {
      if (this.socket === socket) this.receive(JSON.parse(String(event.data)) as ServerMessage);
    };
    socket.onclose = () => {
      if (this.socket === socket) this.lost();
    };
  }

  private ping(socket: WebSocket): void {
    socket.send(JSON.stringify({ type: 'ping' }));
    window.clearTimeout(this.pongTimer);
    // A half-open connection never fires `close` by itself, so stop waiting for it.
    this.pongTimer = window.setTimeout(() => {
      if (this.socket !== socket) return;
      socket.close();
      this.lost();
    }, PONG_TIMEOUT_MS);
  }

  private receive(message: ServerMessage): void {
    window.clearTimeout(this.pongTimer);
    if (message.type === 'pong') return;
    if (message.type === 'ack' || (message.type === 'error' && message.requestId)) {
      const entry = this.pending.get(message.requestId!);
      if (!entry) return;
      this.pending.delete(message.requestId!);
      window.clearTimeout(entry.timer);
      if (message.type === 'ack') entry.resolve();
      else entry.reject(new ApiError(0, message.payload.code, message.payload.message));
      return;
    }
    if (message.type === 'room:closed') {
      this.close();
      this.options.onFatal(new ApiError(404, 'ROOM_NOT_FOUND', 'The room was closed'));
      return;
    }
    this.options.onMessage(message);
  }

  private lost(): void {
    this.socket = null;
    this.stopKeepalive();
    this.rejectPending();
    if (this.disposed) return;
    this.attempts++;
    this.options.onStatus('reconnecting');
    const delay = Math.min(MAX_BACKOFF_MS, 500 * 2 ** (this.attempts - 1)) * (0.75 + Math.random() / 2);
    this.retryTimer = window.setTimeout(() => void this.reconnect(), delay);
  }

  /** Browsers hide why a handshake failed, so ask over REST whether another attempt makes sense. */
  private async reconnect(): Promise<void> {
    try {
      await api.room(this.roomId);
    } catch (err) {
      if (this.disposed) return;
      if (err instanceof ApiError && err.status === 404) {
        this.close();
        this.options.onFatal(err);
        return;
      }
    }
    if (!this.disposed && !this.socket) this.open();
  }

  private stopKeepalive(): void {
    window.clearInterval(this.pingTimer);
    window.clearTimeout(this.pongTimer);
  }

  private rejectPending(): void {
    for (const entry of this.pending.values()) {
      window.clearTimeout(entry.timer);
      entry.reject(connectionLost());
    }
    this.pending.clear();
  }
}

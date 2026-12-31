import type { BrassReplay } from '../lib/session';
import type {
  GameMetadata, Guest, LeaderboardEntry, Locale, MatchPage, MatchSummary, Providers, RoomMode, RoomView, User, UserStats,
} from './types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Optional API origin when the static web client is hosted separately from the backend. */
export const API_ORIGIN = (import.meta.env.VITE_API_ORIGIN as string | undefined)?.replace(/\/+$/, '') ?? '';
export const apiUrl = (path: string) => `${API_ORIGIN}${path}`;

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      method,
      credentials: 'include',
      ...(body !== undefined
        ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
        : {}),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server');
  }
  const data = (await response.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  if (!response.ok) {
    // A proxy in front of a stopped server answers with a non-JSON 5xx.
    if (!data?.error) throw new ApiError(response.status, 'NETWORK_ERROR', 'Could not reach the server');
    throw new ApiError(response.status, data.error.code, data.error.message);
  }
  if (data === null) throw new ApiError(response.status, 'NETWORK_ERROR', 'The server sent an unexpected response');
  return data as T;
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) search.set(key, String(value));
  return search.size ? `?${search}` : '';
}
const id = encodeURIComponent;

export interface CreateRoomInput {
  gameId: string;
  mode: RoomMode;
  variant: string;
  maxPlayers: number;
}

export const GOOGLE_LOGIN_URL = apiUrl('/api/auth/google');

export const api = {
  providers: () => request<Providers>('GET', '/api/auth/providers'),
  me: () => request<{ user: User | null; guest: Guest | null }>('GET', '/api/auth/me'),
  register: (input: { email: string; username?: string; displayName: string; password: string }) =>
    request<{ user: User }>('POST', '/api/auth/register', input),
  login: (input: { identifier: string; password: string }) =>
    request<{ user: User }>('POST', '/api/auth/login', input),
  logout: () => request<{ ok: true }>('POST', '/api/auth/logout'),
  guest: (displayName: string) =>
    request<{ guest: Guest; guestToken: string }>('POST', '/api/auth/guest', { displayName }),
  updateMe: (patch: { displayName?: string; preferredLocale?: Locale }) =>
    request<{ user: User }>('PATCH', '/api/auth/me', patch),

  games: () => request<{ games: GameMetadata[] }>('GET', '/api/games'),
  rooms: () => request<{ rooms: RoomView[] }>('GET', '/api/rooms'),
  room: (roomId: string) => request<{ room: RoomView }>('GET', `/api/rooms/${id(roomId)}`),
  createRoom: (input: CreateRoomInput) => request<{ room: RoomView }>('POST', '/api/rooms', input),
  joinRoom: (code: string) => request<{ room: RoomView }>('POST', `/api/rooms/join/${id(code)}`),
  leaveRoom: (roomId: string) =>
    request<{ ok: true; closed: boolean }>('POST', `/api/rooms/${id(roomId)}/leave`),

  matches: (filter: { page?: number; limit?: number; mode?: RoomMode; userId?: string; gameId?: string }) =>
    request<MatchPage>('GET', `/api/matches${query(filter)}`),
  match: (matchId: string) => request<{ match: MatchSummary }>('GET', `/api/matches/${id(matchId)}`),
  replay: (matchId: string) => request<BrassReplay>('GET', `/api/matches/${id(matchId)}/replay`),
  leaderboard: (filter: { page?: number; limit?: number; gameId?: string }) =>
    request<{ gameId: string; page: number; limit: number; entries: LeaderboardEntry[] }>(
      'GET', `/api/leaderboard${query(filter)}`,
    ),
  userStats: (userId: string) => request<UserStats>('GET', `/api/users/${id(userId)}/stats`),
};

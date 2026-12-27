import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { fastifyCookie, type CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ServerConfig } from '../config.js';
import type { Repositories } from '../db/repositories.js';
import type { UserRow } from '../db/schema.js';
import { AppError } from '../lib/errors.js';

export const SESSION_COOKIE = 'bg_session';
export const GUEST_COOKIE = 'bg_guest';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const GUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface GuestIdentity {
  id: string;
  displayName: string;
}

export type Identity =
  | { kind: 'user'; id: string; displayName: string; sessionTokenHash?: string }
  | { kind: 'guest'; id: string; displayName: string };

export function safeEqual(a: string, b: string): boolean {
  const left = createHash('sha256').update(a).digest();
  const right = createHash('sha256').update(b).digest();
  return timingSafeEqual(left, right);
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export type SessionService = ReturnType<typeof createSessionService>;

export function createSessionService(repos: Repositories, config: ServerConfig) {
  const cookieOptions = (maxAgeMs: number): CookieSerializeOptions => ({
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.appOrigin.startsWith('https:') || config.serverOrigin.startsWith('https:'),
    maxAge: Math.floor(maxAgeMs / 1000),
  });

  const sign = (payload: string) =>
    createHmac('sha256', config.sessionSecret).update(`guest:${payload}`).digest('base64url');

  function verifyGuestToken(token: string | undefined): GuestIdentity | null {
    if (!token) return null;
    const [payload, signature, ...rest] = token.split('.');
    if (!payload || !signature || rest.length > 0 || !safeEqual(signature, sign(payload))) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      id: string;
      name: string;
      exp: number;
    };
    return data.exp > Date.now() ? { id: data.id, displayName: data.name } : null;
  }

  async function userFromToken(token: string | undefined): Promise<UserRow | null> {
    return token ? repos.findUserBySessionToken(hashToken(token), new Date()) : null;
  }

  return {
    cookieOptions,

    async startSession(reply: FastifyReply, userId: string): Promise<void> {
      const token = randomBytes(32).toString('base64url');
      const now = new Date();
      await repos.createSession({
        id: `ses_${randomUUID()}`,
        userId,
        tokenHash: hashToken(token),
        createdAt: now,
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      });
      reply.setCookie(SESSION_COOKIE, token, cookieOptions(SESSION_TTL_MS));
    },

    async endSession(
      request: FastifyRequest,
      reply: FastifyReply,
    ): Promise<{ userId: string; tokenHash: string } | null> {
      const token = request.cookies[SESSION_COOKIE];
      let ended: { userId: string; tokenHash: string } | null = null;
      if (token) {
        const tokenHash = hashToken(token);
        const user = await repos.findUserBySessionToken(tokenHash, new Date());
        await repos.deleteSession(tokenHash);
        if (user) ended = { userId: user.id, tokenHash };
      }
      reply.clearCookie(SESSION_COOKIE, { path: '/' });
      reply.clearCookie(GUEST_COOKIE, { path: '/' });
      return ended;
    },

    async isSessionActive(tokenHash: string): Promise<boolean> {
      const user = await repos.findUserBySessionToken(tokenHash, new Date());
      return user !== null;
    },

    startGuest(reply: FastifyReply, displayName: string): { guest: GuestIdentity; guestToken: string } {
      const guest = { id: `guest_${randomUUID()}`, displayName };
      const payload = Buffer.from(
        JSON.stringify({ id: guest.id, name: displayName, exp: Date.now() + GUEST_TTL_MS }),
      ).toString('base64url');
      const guestToken = `${payload}.${sign(payload)}`;
      reply.setCookie(GUEST_COOKIE, guestToken, cookieOptions(GUEST_TTL_MS));
      return { guest, guestToken };
    },

    getAuthenticatedUser(request: FastifyRequest): Promise<UserRow | null> {
      return userFromToken(request.cookies[SESSION_COOKIE]);
    },

    getGuest(request: FastifyRequest): GuestIdentity | null {
      return verifyGuestToken(request.cookies[GUEST_COOKIE]);
    },

    /** Works on raw headers so REST and WebSocket upgrades share one path. Accounts win over guests. */
    async resolveIdentity(cookieHeader: string | undefined, guestToken?: string): Promise<Identity | null> {
      const cookies = fastifyCookie.parse(cookieHeader ?? '');
      const rawSession = cookies[SESSION_COOKIE];
      const user = await userFromToken(rawSession);
      if (user) {
        return {
          kind: 'user',
          id: user.id,
          displayName: user.displayName,
          ...(rawSession ? { sessionTokenHash: hashToken(rawSession) } : {}),
        };
      }
      const guest = verifyGuestToken(cookies[GUEST_COOKIE]) ?? verifyGuestToken(guestToken);
      return guest ? { kind: 'guest', ...guest } : null;
    },

    async requireIdentity(request: FastifyRequest): Promise<Identity> {
      const identity = await this.resolveIdentity(request.headers.cookie);
      if (!identity) throw new AppError(401, 'UNAUTHENTICATED', 'Log in or continue as a guest first');
      return identity;
    },
  };
}

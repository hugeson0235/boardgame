import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import type { UserRow } from '../db/schema.js';
import { AppError, isUniqueViolation } from '../lib/errors.js';
import { registerGoogleRoutes } from './google.js';
import { hashPassword, verifyPassword } from './password.js';
import { USERNAME_ATTEMPTS, generateUsername } from './username.js';

const displayName = z.string().trim().min(1).max(40);
const email = z.string().trim().toLowerCase().email().max(254);

const registerBody = z.object({
  email,
  // No '@', so a username can never be mistaken for an email at login. The sign-up form does not ask for one.
  username: z.string().trim().regex(/^[A-Za-z0-9_-]{3,32}$/, '3-32 letters, digits, "_" or "-"').optional(),
  displayName,
  password: z.string().min(8).max(200),
});

const loginBody = z
  .object({
    identifier: z.string().trim().min(1).max(254).optional(),
    email: z.string().trim().min(1).max(254).optional(),
    username: z.string().trim().min(1).max(254).optional(),
    password: z.string().min(1).max(200),
  })
  .transform((body, zctx) => {
    const identifier = body.identifier ?? body.email ?? body.username;
    if (!identifier) {
      zctx.addIssue({ code: 'custom', message: 'identifier (email or username) is required' });
      return z.NEVER;
    }
    return { identifier, password: body.password };
  });

const guestBody = z.object({ displayName });
const patchBody = z
  .object({ displayName: displayName.optional(), preferredLocale: z.enum(['ko', 'en']).optional() })
  .refine((body) => body.displayName !== undefined || body.preferredLocale !== undefined, {
    message: 'Nothing to update',
  });

/** The account owner's own view; never includes the password hash. */
function toSelfUser(user: UserRow) {
  const { passwordHash, ...rest } = user;
  return { ...rest, hasPassword: passwordHash !== null };
}

export function registerAuthRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { repos, sessions } = ctx;
  registerGoogleRoutes(app, ctx);

  /** The unique constraints have the last word, also between sign-ups that arrive together. */
  async function createLocalUser(
    body: Pick<z.infer<typeof registerBody>, 'email' | 'username' | 'displayName'>,
    passwordHash: string,
  ): Promise<UserRow> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await repos.createUser({
          email: body.email,
          username: body.username ?? generateUsername(),
          displayName: body.displayName,
          passwordHash,
        });
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        if (body.username !== undefined) {
          throw new AppError(409, 'ACCOUNT_EXISTS', 'This email or username is already taken');
        }
        // Only a generated name is worth another try. A taken email stays taken.
        if (await repos.findUserByEmail(body.email)) {
          throw new AppError(409, 'EMAIL_TAKEN', 'This email is already registered');
        }
        if (attempt >= USERNAME_ATTEMPTS) throw err;
      }
    }
  }

  app.post('/api/auth/register', async (request, reply) => {
    const body = registerBody.parse(request.body);
    if (await repos.findUserByEmail(body.email)) {
      throw new AppError(409, 'EMAIL_TAKEN', 'This email is already registered');
    }
    if (body.username !== undefined && (await repos.findUserByUsername(body.username))) {
      throw new AppError(409, 'USERNAME_TAKEN', 'This username is already taken');
    }
    const passwordHash = await hashPassword(body.password);
    const user = await createLocalUser(body, passwordHash);
    await sessions.startSession(reply, user.id);
    return reply.status(201).send({ user: toSelfUser(user) });
  });

  app.post('/api/auth/login', async (request, reply) => {
    const { identifier, password } = loginBody.parse(request.body);
    const user = identifier.includes('@')
      ? await repos.findUserByEmail(identifier.toLowerCase())
      : await repos.findUserByUsername(identifier);
    const isValid = await verifyPassword(password, user?.passwordHash ?? null);
    if (!user || !isValid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
    }
    const latest = await repos.findUserById(user.id);
    if (!latest || latest.passwordHash !== user.passwordHash) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
    }
    await sessions.startSession(reply, latest.id);
    return { user: toSelfUser(latest) };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const ended = await sessions.endSession(request, reply);
    if (ended) ctx.rooms.disconnectUser(ended.userId, ended.tokenHash);
    return { ok: true };
  });

  app.post('/api/auth/guest', async (request, reply) => {
    const body = guestBody.parse(request.body);
    return reply.status(201).send(sessions.startGuest(reply, body.displayName));
  });

  app.get('/api/auth/me', async (request) => {
    const user = await sessions.getAuthenticatedUser(request);
    return { user: user ? toSelfUser(user) : null, guest: sessions.getGuest(request) };
  });

  app.patch('/api/auth/me', async (request) => {
    const user = await sessions.getAuthenticatedUser(request);
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Log in first');
    const updated = await repos.updateUser(user.id, patchBody.parse(request.body));
    return { user: toSelfUser(updated) };
  });
}

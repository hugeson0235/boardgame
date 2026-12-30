import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import type { UserRow } from '../db/schema.js';
import { AppError, isUniqueViolation } from '../lib/errors.js';
import { safeEqual } from './session.js';
import { USERNAME_ATTEMPTS, generateUsername } from './username.js';

const STATE_COOKIE = 'bg_oauth_state';
const STATE_PATH = '/api/auth/google';
const STATE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

const tokenSchema = z.object({ access_token: z.string().min(1) });
const profileSchema = z.object({
  sub: z.string().min(1),
  email: z.string().email().optional(),
  email_verified: z.union([z.boolean(), z.string()]).optional(),
  name: z.string().optional(),
  picture: z.string().url().optional(),
});
type GoogleProfile = z.infer<typeof profileSchema>;

const callbackQuery = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
});

export function registerGoogleRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { config, repos, sessions, fetchImpl } = ctx;

  app.get('/api/auth/providers', async () => ({
    local: true,
    google: config.isGoogleOAuthEnabled,
    guest: true,
  }));

  const assertEnabled = () => {
    if (!config.isGoogleOAuthEnabled) {
      throw new AppError(
        503,
        'GOOGLE_OAUTH_DISABLED',
        'Google sign-in is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or use email/password or guest mode.',
      );
    }
  };

  app.get('/api/auth/google', async (_request, reply) => {
    assertEnabled();
    const state = randomBytes(32).toString('base64url');
    reply.setCookie(STATE_COOKIE, state, { ...sessions.cookieOptions(STATE_TTL_MS), path: STATE_PATH });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: config.googleClientId!,
      redirect_uri: config.googleCallbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      state,
    }).toString();
    return reply.redirect(url.toString());
  });

  app.get('/api/auth/google/callback', async (request, reply) => {
    assertEnabled();
    const expected = request.cookies[STATE_COOKIE];
    reply.clearCookie(STATE_COOKIE, { path: STATE_PATH });
    const query = callbackQuery.parse(request.query);
    if (!expected || !query.state || !safeEqual(expected, query.state)) {
      throw new AppError(400, 'INVALID_OAUTH_STATE', 'Sign-in session expired or was tampered with; please try again');
    }

    const fail = (reason: string) =>
      reply.redirect(`${config.appOrigin}/?auth=google_error&reason=${reason}`);
    if (query.error || !query.code) {
      return fail(query.error === 'access_denied' ? 'access_denied' : 'provider_error');
    }

    let profile: GoogleProfile;
    try {
      profile = await fetchProfile(query.code);
    } catch (err) {
      request.log.error({ err }, 'Google OAuth exchange failed');
      return fail('exchange_failed');
    }

    const current = await sessions.getAuthenticatedUser(request);
    const user = await findOrCreateUser(profile, current);
    await sessions.startSession(reply, user.id);
    return reply.redirect(`${config.appOrigin}/?auth=google_success`);
  });

  async function fetchProfile(code: string): Promise<GoogleProfile> {
    const tokenResponse = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.googleClientId!,
        client_secret: config.googleClientSecret!,
        redirect_uri: config.googleCallbackUrl,
        grant_type: 'authorization_code',
      }).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!tokenResponse.ok) throw new Error(`Token endpoint returned ${tokenResponse.status}`);
    const { access_token } = tokenSchema.parse(await tokenResponse.json());

    const profileResponse = await fetchImpl('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { authorization: `Bearer ${access_token}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!profileResponse.ok) throw new Error(`Userinfo endpoint returned ${profileResponse.status}`);
    return profileSchema.parse(await profileResponse.json());
  }

  async function findOrCreateUser(profile: GoogleProfile, current: UserRow | null): Promise<UserRow> {
    const linked = await repos.findUserByOAuth('google', profile.sub);
    if (linked) return linked;

    // Only an address Google has verified proves ownership of a matching local account.
    const isVerified = profile.email_verified === true || profile.email_verified === 'true';
    const email = isVerified && profile.email ? profile.email.toLowerCase() : null;

    const existing = email ? await repos.findUserByEmail(email) : null;
    if (existing) {
      // Local registration never verifies email, so whoever set this password may not own the
      // address. Unless the visitor is already signed in to the account, revoke the old credentials.
      const shouldRevoke = current?.id !== existing.id;
      await repos.linkOAuthAccount({
        userId: existing.id,
        provider: 'google',
        providerAccountId: profile.sub,
        avatarUrl: existing.avatarUrl ?? profile.picture ?? null,
        revokeCredentials: shouldRevoke,
      });
      if (shouldRevoke) ctx.rooms.disconnectUser(existing.id);
      return existing;
    }

    for (let attempt = 1; ; attempt++) {
      const username = generateUsername();
      try {
        return await repos.createOAuthUser({
          email,
          username,
          // The display name is public, so without a name from Google it must not fall back on the address.
          displayName: (profile.name?.trim() || username).slice(0, 40),
          avatarUrl: profile.picture ?? null,
          provider: 'google',
          providerAccountId: profile.sub,
        });
      } catch (err) {
        if (!isUniqueViolation(err) || attempt >= USERNAME_ATTEMPTS) throw err;
        // A concurrent callback may have created this very account.
        const raced = await repos.findUserByOAuth('google', profile.sub);
        if (raced) return raced;
      }
    }
  }
}

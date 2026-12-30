import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { USERNAME_ATTEMPTS } from '../src/auth/username.js';
import { Browser, createGuest, PASSWORD, registerUser, startApp } from './helpers/harness.js';

let app: FastifyInstance;
afterEach(async () => {
  await app?.close();
});

describe('local accounts', () => {
  it('registers, stores only hashes, and sets an HTTP-only Lax cookie', async () => {
    app = await startApp();
    const browser = new Browser(app);
    const response = await browser.post('/api/auth/register', {
      email: 'Alice@Example.com',
      username: 'Alice',
      displayName: 'Alice A',
      password: PASSWORD,
    });
    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({ email: 'alice@example.com', username: 'Alice', preferredLocale: 'ko' });
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|scrypt/);
    expect(response.cookies[0]).toMatchObject({ name: 'bg_session', httpOnly: true, sameSite: 'Lax' });

    const { sqlite } = app.ctx.database;
    expect(sqlite.prepare('SELECT password_hash FROM users').get()!.password_hash).toMatch(/^scrypt\$/);
    const { token_hash } = sqlite.prepare('SELECT token_hash FROM sessions').get()!;
    expect(token_hash).not.toBe(browser.cookies.get('bg_session'));
    expect((await browser.get('/api/auth/me')).body).toMatchObject({ user: { username: 'Alice' }, guest: null });
  });

  it('rejects duplicate email and username regardless of case', async () => {
    app = await startApp();
    await registerUser(app, 'alice');
    const attempt = (email: string, username: string) =>
      new Browser(app).post('/api/auth/register', { email, username, displayName: 'X', password: PASSWORD });
    const email = await attempt('ALICE@example.com', 'other');
    expect([email.status, email.body.error.code]).toEqual([409, 'EMAIL_TAKEN']);
    const username = await attempt('other@example.com', 'ALICE');
    expect([username.status, username.body.error.code]).toEqual([409, 'USERNAME_TAKEN']);
  });

  it('answers 409, not 500, when identical registrations race', async () => {
    app = await startApp();
    const body = { email: 'a@example.com', username: 'racer', displayName: 'R', password: PASSWORD };
    const responses = await Promise.all([1, 2, 3].map(() => new Browser(app).post('/api/auth/register', body)));
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('validates input', async () => {
    app = await startApp();
    const response = await new Browser(app).post('/api/auth/register', {
      email: 'nope',
      username: 'a@b',
      displayName: '',
      password: 'short',
    });
    expect(response.status).toBe(400);
    expect(response.body.error.details.map((d: { path: string }) => d.path)).toEqual([
      'email',
      'username',
      'displayName',
      'password',
    ]);
  });

  it('logs in by email or username and rejects bad credentials identically', async () => {
    app = await startApp();
    await registerUser(app, 'alice');
    const login = (body: object) => new Browser(app).post('/api/auth/login', body);
    expect((await login({ identifier: 'ALICE@example.com', password: PASSWORD })).status).toBe(200);
    expect((await login({ username: 'Alice', password: PASSWORD })).status).toBe(200);
    expect((await login({ email: 'alice@example.com', password: PASSWORD })).status).toBe(200);
    const wrong = await login({ identifier: 'alice', password: 'wrong password' });
    const unknown = await login({ identifier: 'nobody', password: 'wrong password' });
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('registers without a username and generates one that says nothing about the email', async () => {
    app = await startApp();
    const browser = new Browser(app);
    const body = { email: 'jane.doe-1984@example.com', displayName: '제인', password: PASSWORD };
    const response = await browser.post('/api/auth/register', body);
    expect(response.status).toBe(201);
    const { user } = response.body;
    expect(user).toMatchObject({ email: body.email, displayName: '제인' });
    expect(user.username).toMatch(/^player_[0-9a-f]{8}$/);

    // Every alias the API has ever accepted still signs this account in.
    const login = (key: string, value: string) =>
      new Browser(app).post('/api/auth/login', { [key]: value, password: PASSWORD });
    for (const [key, value] of [
      ['identifier', body.email],
      ['email', 'JANE.DOE-1984@example.com'],
      ['identifier', user.username],
      ['username', user.username],
    ] as const) {
      const signedIn = await login(key, value);
      expect([key, signedIn.status, signedIn.body.user?.id]).toEqual([key, 200, user.id]);
    }

    const again = await new Browser(app).post('/api/auth/register', body);
    expect([again.status, again.body.error.code]).toEqual([409, 'EMAIL_TAKEN']);
  });

  it('never publishes the email, its local part or the username', async () => {
    app = await startApp();
    const browser = new Browser(app);
    const { user } = (
      await browser.post('/api/auth/register', {
        email: 'privatelocalpart@example.com', displayName: '공개 이름', password: PASSWORD,
      })
    ).body;
    app.ctx.database.sqlite
      .prepare('INSERT INTO player_stats (user_id, game_id, ranked_played, updated_at) VALUES (?, ?, 1, 0)')
      .run(user.id, 'secret-hand');
    const anonymous = new Browser(app);
    const board = (await anonymous.get('/api/leaderboard?gameId=secret-hand')).body;
    expect(board.entries).toMatchObject([{ userId: user.id, displayName: '공개 이름' }]);
    const stats = (await anonymous.get(`/api/users/${user.id}/stats`)).body;
    expect(stats.user).toMatchObject({ id: user.id, displayName: '공개 이름' });
    for (const publicBody of [board.entries[0], stats.user]) {
      expect(publicBody).not.toHaveProperty('username');
      expect(publicBody).not.toHaveProperty('email');
      expect(JSON.stringify(publicBody)).not.toMatch(/privatelocalpart|player_/);
    }
    expect((await browser.get('/api/auth/me')).body.user.username).toBe(user.username);
  });

  it('tries another generated name after a collision, but only so often', async () => {
    app = await startApp();
    const { repos } = app.ctx;
    const createUser = repos.createUser;
    const collision = () => Object.assign(new Error('UNIQUE constraint failed: users_username_lower_uq'), { errcode: 2067 });
    const tried: string[] = [];
    let failures = 2;
    repos.createUser = async (input) => {
      tried.push(input.username);
      if (failures-- > 0) throw collision();
      return createUser(input);
    };
    const register = (email: string) =>
      new Browser(app).post('/api/auth/register', { email, displayName: 'X', password: PASSWORD });
    expect((await register('one@example.com')).status).toBe(201);
    expect(new Set(tried).size).toBe(3);

    tried.length = 0;
    failures = Infinity;
    expect((await register('two@example.com')).status).toBe(500);
    expect(tried).toHaveLength(USERNAME_ATTEMPTS);
  });

  it('answers 409 when sign-ups without a username race for one email', async () => {
    app = await startApp();
    const body = { email: 'a@example.com', displayName: 'R', password: PASSWORD };
    const responses = await Promise.all([1, 2, 3].map(() => new Browser(app).post('/api/auth/register', body)));
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('logout invalidates the session on the server, not just in the browser', async () => {
    app = await startApp();
    const alice = await registerUser(app, 'alice');
    const stolen = new Browser(app);
    stolen.cookies.set('bg_session', alice.cookies.get('bg_session')!);
    await alice.post('/api/auth/logout');
    expect(alice.cookies.size).toBe(0);
    expect((await stolen.get('/api/auth/me')).body.user).toBeNull();
  });

  it('ignores expired sessions', async () => {
    app = await startApp();
    const alice = await registerUser(app, 'alice');
    app.ctx.database.sqlite.exec('UPDATE sessions SET expires_at = 1');
    expect((await alice.get('/api/auth/me')).body.user).toBeNull();
  });

  it('updates display name and locale', async () => {
    app = await startApp();
    const alice = await registerUser(app, 'alice');
    const patched = await alice.request('PATCH', '/api/auth/me', { displayName: '앨리스', preferredLocale: 'en' });
    expect(patched.body.user).toMatchObject({ displayName: '앨리스', preferredLocale: 'en' });
    expect((await alice.request('PATCH', '/api/auth/me', { preferredLocale: 'fr' })).status).toBe(400);
    expect((await new Browser(app).request('PATCH', '/api/auth/me', { displayName: 'x' })).status).toBe(401);
  });
});

describe('guests', () => {
  it('issues a signed identity and rejects a forged one', async () => {
    app = await startApp();
    const guest = await createGuest(app, '손님');
    expect((await guest.get('/api/auth/me')).body).toEqual({
      user: null,
      guest: { id: guest.id, displayName: '손님' },
    });
    const [payload, signature] = guest.cookies.get('bg_guest')!.split('.');
    const data = JSON.parse(Buffer.from(payload!, 'base64url').toString());
    const forged = Buffer.from(JSON.stringify({ ...data, id: 'guest_victim' })).toString('base64url');
    guest.cookies.set('bg_guest', `${forged}.${signature}`);
    expect((await guest.get('/api/auth/me')).body.guest).toBeNull();
  });
});

describe('Google OAuth', () => {
  const google = { googleClientId: 'client-id', googleClientSecret: 'client-secret' };
  const profile = {
    sub: 'google-123',
    email: 'Alice@example.com',
    email_verified: true,
    name: 'Alice G',
    picture: 'https://example.com/a.png',
  };

  const mockGoogle = (userinfo: object = profile, tokenStatus = 200) =>
    vi.fn(async (input: string | URL | Request, _init?: RequestInit) =>
      String(input) === 'https://oauth2.googleapis.com/token'
        ? Response.json({ access_token: 'at-1' }, { status: tokenStatus })
        : Response.json(userinfo),
    );

  async function signIn(browser: Browser) {
    const redirect = await browser.get('/api/auth/google');
    const state = new URL(String(redirect.headers.location)).searchParams.get('state');
    return browser.get(`/api/auth/google/callback?code=abc&state=${state}`);
  }

  it('is cleanly disabled when unconfigured', async () => {
    app = await startApp();
    const browser = new Browser(app);
    expect((await browser.get('/api/auth/providers')).body).toEqual({ local: true, google: false, guest: true });
    const response = await browser.get('/api/auth/google');
    expect([response.status, response.body.error.code]).toEqual([503, 'GOOGLE_OAUTH_DISABLED']);
    expect((await browser.get('/api/auth/google/callback?code=a&state=b')).status).toBe(503);
  });

  it('redirects to Google with a CSRF state cookie', async () => {
    app = await startApp({ config: google });
    const browser = new Browser(app);
    expect((await browser.get('/api/auth/providers')).body.google).toBe(true);
    const response = await browser.get('/api/auth/google');
    const url = new URL(String(response.headers.location));
    expect(response.status).toBe(302);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('state')).toBe(browser.cookies.get('bg_oauth_state'));
    expect(response.cookies[0]).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
  });

  it('rejects a mismatched or missing state without contacting Google', async () => {
    const fetchImpl = mockGoogle();
    app = await startApp({ config: google, fetchImpl });
    const browser = new Browser(app);
    await browser.get('/api/auth/google');
    const mismatch = await browser.get('/api/auth/google/callback?code=abc&state=evil');
    expect([mismatch.status, mismatch.body.error.code]).toEqual([400, 'INVALID_OAUTH_STATE']);
    expect((await new Browser(app).get('/api/auth/google/callback?code=abc&state=evil')).status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('creates a user once and signs the same user in again', async () => {
    const fetchImpl = mockGoogle();
    app = await startApp({ config: google, fetchImpl });
    const first = new Browser(app);
    const response = await signIn(first);
    expect(response.headers.location).toBe('http://localhost:5173/?auth=google_success');
    const body = new URLSearchParams(String(fetchImpl.mock.calls[0]![1]!.body));
    expect(Object.fromEntries(body)).toMatchObject({ code: 'abc', client_secret: 'client-secret' });
    const { user } = (await first.get('/api/auth/me')).body;
    expect(user).toMatchObject({ email: 'alice@example.com', displayName: 'Alice G', hasPassword: false });
    expect(user.username).toMatch(/^player_[0-9a-f]{8}$/);

    const second = new Browser(app);
    await signIn(second);
    expect((await second.get('/api/auth/me')).body.user.id).toBe(user.id);
  });

  it('does not make a public name out of the address when Google sends no name', async () => {
    app = await startApp({ config: google, fetchImpl: mockGoogle({ ...profile, name: undefined }) });
    const browser = new Browser(app);
    await signIn(browser);
    const { user } = (await browser.get('/api/auth/me')).body;
    expect(user.displayName).toMatch(/^player_[0-9a-f]{8}$/);
  });

  it('links to the signed-in local account and keeps its password', async () => {
    app = await startApp({ config: google, fetchImpl: mockGoogle() });
    const alice = await registerUser(app, 'alice');
    await signIn(alice);
    expect((await alice.get('/api/auth/me')).body.user).toMatchObject({ id: alice.id, hasPassword: true });
  });

  it('revokes the unverified password and sessions when the real email owner links', async () => {
    app = await startApp({ config: google, fetchImpl: mockGoogle() });
    const squatter = await registerUser(app, 'alice');
    const owner = new Browser(app);
    await signIn(owner);
    expect((await owner.get('/api/auth/me')).body.user.id).toBe(squatter.id);
    expect((await squatter.get('/api/auth/me')).body.user).toBeNull();
    const login = await squatter.post('/api/auth/login', { identifier: 'alice', password: PASSWORD });
    expect(login.status).toBe(401);
  });

  it('never links by an email Google has not verified', async () => {
    app = await startApp({ config: google, fetchImpl: mockGoogle({ ...profile, email_verified: false }) });
    const alice = await registerUser(app, 'alice');
    const other = new Browser(app);
    await signIn(other);
    const { user } = (await other.get('/api/auth/me')).body;
    expect(user.id).not.toBe(alice.id);
    expect(user.email).toBeNull();
  });

  it('sends the user back with an error when they cancel or the exchange fails', async () => {
    app = await startApp({ config: google, fetchImpl: mockGoogle(profile, 400) });
    const browser = new Browser(app);
    expect((await signIn(browser)).headers.location).toContain('auth=google_error&reason=exchange_failed');
    await browser.get('/api/auth/google');
    const state = browser.cookies.get('bg_oauth_state');
    const cancelled = await browser.get(`/api/auth/google/callback?error=access_denied&state=${state}`);
    expect(cancelled.headers.location).toContain('reason=access_denied');
    expect((await browser.get('/api/auth/me')).body.user).toBeNull();
  });
});

describe('configuration', () => {
  it('treats blank variables as unset and replaces the public placeholder secret', () => {
    const config = loadConfig({
      PORT: '',
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: '',
      SESSION_SECRET: 'change-me-to-a-long-random-secret-in-production',
    });
    expect(config).toMatchObject({ port: 4000, isGoogleOAuthEnabled: false, isSessionSecretEphemeral: true });
    expect(config.sessionSecret).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses the unimplemented postgres dialect instead of silently using SQLite', async () => {
    await expect(startApp({ config: { dbDialect: 'postgres' } })).rejects.toThrow(/postgres/);
  });
});

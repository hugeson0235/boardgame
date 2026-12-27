import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export interface ServerConfig {
  port: number;
  host: string;
  /** Origin of the web client; target of post-login redirects and allowed for CORS/WS. */
  appOrigin: string;
  serverOrigin: string;
  /** True when deployed behind a TLS-terminating reverse proxy (Render, Railway, Fly, etc.). */
  trustProxy: boolean;
  sessionSecret: string;
  /** True when no usable SESSION_SECRET was supplied and a per-process one was generated. */
  isSessionSecretEphemeral: boolean;
  dbDialect: 'sqlite' | 'postgres';
  sqlitePath: string;
  databaseUrl?: string;
  googleClientId?: string;
  googleClientSecret?: string;
  googleCallbackUrl: string;
  isGoogleOAuthEnabled: boolean;
  /** Directory holding the built web client; served only when it contains index.html. */
  webDistDir: string;
}

export type ServerConfigOverrides = Partial<
  Omit<ServerConfig, 'isGoogleOAuthEnabled' | 'isSessionSecretEphemeral'>
>;

const PLACEHOLDER_SECRET = 'change-me-to-a-long-random-secret-in-production';

const optionalOrigin = z
  .string()
  .url()
  .transform((value) => new URL(value).origin)
  .optional();

const envSchema = z.object({
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),
  APP_ORIGIN: optionalOrigin,
  SERVER_ORIGIN: optionalOrigin,
  TRUST_PROXY: z.enum(['true', 'false', '1', '0']).optional(),
  SESSION_SECRET: z.string().optional(),
  DB_DIALECT: z.enum(['sqlite', 'postgres']).default('sqlite'),
  SQLITE_PATH: z.string().default('./data/boardgame.db'),
  DATABASE_URL: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z.string().url().optional(),
  // Common PaaS-injected public host variables for zero-config HTTPS deploys.
  RENDER_EXTERNAL_URL: optionalOrigin,
  RAILWAY_PUBLIC_DOMAIN: z.string().optional(),
  FLY_APP_NAME: z.string().optional(),
});

function detectPlatformOrigin(e: z.infer<typeof envSchema>): string | undefined {
  if (e.RENDER_EXTERNAL_URL) return e.RENDER_EXTERNAL_URL;
  if (e.RAILWAY_PUBLIC_DOMAIN) {
    const raw = e.RAILWAY_PUBLIC_DOMAIN.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    if (raw) return `https://${raw}`;
  }
  if (e.FLY_APP_NAME) {
    const clean = e.FLY_APP_NAME.trim();
    if (clean) return `https://${clean}.fly.dev`;
  }
  return undefined;
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  overrides: ServerConfigOverrides = {},
): ServerConfig {
  // `KEY=` lines in .env files mean "unset".
  const present = Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== undefined && value.trim() !== ''),
  );
  const e = envSchema.parse(present);
  const platformOrigin = detectPlatformOrigin(e);
  const serverOrigin = e.SERVER_ORIGIN ?? platformOrigin ?? `http://localhost:${e.PORT}`;
  const appOrigin = e.APP_ORIGIN ?? platformOrigin ?? 'http://localhost:5173';
  const trustProxy =
    e.TRUST_PROXY !== undefined
      ? e.TRUST_PROXY === 'true' || e.TRUST_PROXY === '1'
      : Boolean(platformOrigin);

  const base = {
    port: e.PORT,
    host: e.HOST,
    appOrigin,
    serverOrigin,
    trustProxy,
    sessionSecret: e.SESSION_SECRET ?? '',
    dbDialect: e.DB_DIALECT,
    sqlitePath: e.SQLITE_PATH,
    databaseUrl: e.DATABASE_URL,
    googleClientId: e.GOOGLE_CLIENT_ID,
    googleClientSecret: e.GOOGLE_CLIENT_SECRET,
    googleCallbackUrl: e.GOOGLE_CALLBACK_URL ?? `${serverOrigin}/api/auth/google/callback`,
    webDistDir: fileURLToPath(new URL('../../web/dist', import.meta.url)),
    ...overrides,
  };
  // A missing or publicly known secret would let anyone forge guest identities.
  const isSessionSecretEphemeral =
    !base.sessionSecret || base.sessionSecret === PLACEHOLDER_SECRET;
  return {
    ...base,
    sessionSecret: isSessionSecretEphemeral
      ? randomBytes(32).toString('hex')
      : base.sessionSecret,
    isSessionSecretEphemeral,
    isGoogleOAuthEnabled: Boolean(base.googleClientId && base.googleClientSecret),
  };
}

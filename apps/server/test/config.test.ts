import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('server PaaS config auto-detection', () => {
  it('uses localhost defaults when no PaaS env vars are set', () => {
    const cfg = loadConfig({});
    expect(cfg.appOrigin).toBe('http://localhost:5173');
    expect(cfg.serverOrigin).toBe('http://localhost:4000');
    expect(cfg.googleCallbackUrl).toBe('http://localhost:4000/api/auth/google/callback');
    expect(cfg.trustProxy).toBe(false);
  });

  it('auto-detects Render external URL, HTTPS callback, and trustProxy', () => {
    const cfg = loadConfig({
      PORT: '10000',
      RENDER_EXTERNAL_URL: 'https://brass-boardgame.onrender.com',
      SESSION_SECRET: 'render-secret-value',
    });
    expect(cfg.port).toBe(10000);
    expect(cfg.appOrigin).toBe('https://brass-boardgame.onrender.com');
    expect(cfg.serverOrigin).toBe('https://brass-boardgame.onrender.com');
    expect(cfg.googleCallbackUrl).toBe('https://brass-boardgame.onrender.com/api/auth/google/callback');
    expect(cfg.trustProxy).toBe(true);
    expect(cfg.isSessionSecretEphemeral).toBe(false);
  });

  it('auto-detects Railway public domain and Fly.io app name', () => {
    const railway = loadConfig({ RAILWAY_PUBLIC_DOMAIN: 'boardgame-prod.up.railway.app' });
    expect(railway.appOrigin).toBe('https://boardgame-prod.up.railway.app');
    expect(railway.serverOrigin).toBe('https://boardgame-prod.up.railway.app');
    expect(railway.trustProxy).toBe(true);

    const fly = loadConfig({ FLY_APP_NAME: 'brass-birmingham-platform' });
    expect(fly.appOrigin).toBe('https://brass-birmingham-platform.fly.dev');
    expect(fly.googleCallbackUrl).toBe('https://brass-birmingham-platform.fly.dev/api/auth/google/callback');
    expect(fly.trustProxy).toBe(true);
  });

  it('respects explicit APP_ORIGIN / SERVER_ORIGIN / GOOGLE_CALLBACK_URL overrides over PaaS vars', () => {
    const cfg = loadConfig({
      RENDER_EXTERNAL_URL: 'https://auto.onrender.com',
      APP_ORIGIN: 'https://play.example.com',
      SERVER_ORIGIN: 'https://play.example.com',
      GOOGLE_CALLBACK_URL: 'https://play.example.com/api/auth/google/callback',
    });
    expect(cfg.appOrigin).toBe('https://play.example.com');
    expect(cfg.appUrl).toBe('https://play.example.com');
    expect(cfg.serverOrigin).toBe('https://play.example.com');
    expect(cfg.googleCallbackUrl).toBe('https://play.example.com/api/auth/google/callback');
    expect(cfg.allowedOrigins).toContain('https://play.example.com');
    expect(cfg.allowedOrigins).toContain('https://auto.onrender.com');
  });

  it('splits subpath APP_ORIGIN into origin for CORS/WS and full appUrl for OAuth redirects', () => {
    const cfg = loadConfig({
      RENDER_EXTERNAL_URL: 'https://boardgame-platform-z316.onrender.com',
      APP_ORIGIN: 'https://seunghojang.com/boardgame/brassbirmingham/',
      SERVER_ORIGIN: 'https://boardgame-api.seunghojang.com',
      ALLOWED_ORIGINS: 'https://staging.seunghojang.com/preview',
    });
    expect(cfg.appOrigin).toBe('https://seunghojang.com');
    expect(cfg.appUrl).toBe('https://seunghojang.com/boardgame/brassbirmingham');
    expect(cfg.serverOrigin).toBe('https://boardgame-api.seunghojang.com');
    expect(cfg.googleCallbackUrl).toBe('https://boardgame-api.seunghojang.com/api/auth/google/callback');
    expect(cfg.allowedOrigins).toEqual([
      'https://seunghojang.com',
      'https://boardgame-api.seunghojang.com',
      'https://boardgame-platform-z316.onrender.com',
      'https://staging.seunghojang.com',
    ]);
  });
});

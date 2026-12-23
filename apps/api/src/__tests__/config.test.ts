import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import { assertProductionConfig, loadConfig } from '../config.js';
import { assertDevelopment, withDevSecret } from '../dev/dev-auth.js';
import { provisionTestDatabaseUrl, testConfig } from './test-helpers.js';

const smtp = { url: 'smtps://user:pass@smtp.example.com', from: 'login@example.com' };

afterEach(() => vi.unstubAllEnvs());

describe('assertProductionConfig', () => {
  const check = (auth: Partial<ReturnType<typeof testConfig>['auth']>) => {
    const config = testConfig();
    const good = {
      ...config.auth,
      appUrl: 'https://app.example.com',
      smtp,
      trustedProxies: ['172.30.0.2']
    };
    return () => assertProductionConfig({ ...config, auth: { ...good, ...auth } });
  };

  it('refuses to start without email, a real secret or a safe address', () => {
    expect(check({})).not.toThrow();
    // The built app also runs on one computer, without https.
    expect(check({ appUrl: 'http://localhost:3001', trustedProxies: [] })).not.toThrow();
    expect(check({ trustedProxies: [] })).toThrow('TRUSTED_PROXIES');
    expect(check({ smtp: null })).toThrow('SMTP_URL');
    expect(check({ secret: '' })).toThrow('AUTH_SECRET');
    expect(check({ secret: 'short' })).toThrow('AUTH_SECRET');
    expect(check({ appUrl: 'http://app.example.com' })).toThrow('https');
    expect(check({ appUrl: 'https://app.example.com/base' })).toThrow('path');
    expect(check({ appUrl: 'app.example.com' })).toThrow('APP_URL');
  });
});

describe('loadConfig', () => {
  it('reads sign-in settings, and needs both halves of Google and SMTP', () => {
    vi.stubEnv('APP_URL', 'https://app.example.com/');
    vi.stubEnv('ADMIN_EMAIL', ' Dona@Exemplo.com ');
    vi.stubEnv('TRUSTED_PROXIES', '10.0.0.1, 10.1.0.0/16');
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    vi.stubEnv('SMTP_URL', smtp.url);
    vi.stubEnv('EMAIL_FROM', smtp.from);
    expect(loadConfig().auth).toMatchObject({
      appUrl: 'https://app.example.com',
      adminEmail: 'dona@exemplo.com',
      google: null,
      smtp,
      trustedProxies: ['10.0.0.1', '10.1.0.0/16']
    });
  });
});

describe('Starting the app', () => {
  it('needs a way to send email', async () => {
    await expect(buildApp({ config: testConfig() })).rejects.toThrow('Email is not configured');
  });

  it('needs a first admin', async () => {
    const provisioned = await provisionTestDatabaseUrl();
    const config = testConfig({ databaseUrl: provisioned.url });
    try {
      await expect(
        buildApp({
          config: { ...config, auth: { ...config.auth, adminEmail: '' } },
          email: { sendSignInCode: async () => {}, sendInvite: async () => {} }
        })
      ).rejects.toThrow('ADMIN_EMAIL');
    } finally {
      await provisioned.drop();
    }
  });
});

describe('Development shortcuts', () => {
  it('refuse to run in production', () => {
    expect(() => assertDevelopment()).not.toThrow();
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => assertDevelopment()).toThrow('development server');
  });

  it('keep a configured secret', () => {
    const { auth } = testConfig();
    expect(withDevSecret(auth, 'x')).toBe(auth);
    expect(withDevSecret({ ...auth, secret: '' }, 'x').secret).toHaveLength(64);
  });
});

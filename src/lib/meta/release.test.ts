import { expect, it, vi, afterEach } from 'vitest';
import { marketingRelease } from './release';
import { authorizationUrl, origin, scope } from './oauth';
import { version } from './core';

const production = {
  VERCEL_ENV: 'production',
  VERCEL_PROJECT_PRODUCTION_URL: 'anemosoftcrm.vercel.app',
};
afterEach(() => {
  vi.unstubAllEnvs();
});

function dialog(module: string) {
  return new URL(
    authorizationUrl(module, 'https://anemosoftcrm.vercel.app', 'nonce')
  );
}

it('uses the existing public App ID only on the Anemosoft production site', () => {
  for (const [key, value] of Object.entries(production)) vi.stubEnv(key, value);
  vi.stubEnv('META_APP_ID', undefined);
  vi.stubEnv('META_FACEBOOK_CONFIG_ID', undefined);
  vi.stubEnv('META_APP_SECRET', 'server-only');
  const url = dialog('facebook');
  expect(url.searchParams.get('client_id')).toBe('29516408797990028');
  expect(url.searchParams.get('config_id')).toBe('2141600226471267');
  expect(url.href).not.toContain('server-only');
  vi.stubEnv('META_APP_ID', ' 1234 ');
  expect(dialog('facebook').searchParams.get('client_id')).toBe('1234');
  vi.stubEnv('META_APP_ID', 'incorrect');
  expect(() => dialog('facebook')).toThrow();
  vi.stubEnv('META_APP_ID', undefined);
  vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'other.vercel.app');
  expect(() => dialog('facebook')).toThrow('Missing META_APP_ID');
  vi.stubEnv('VERCEL_ENV', 'preview');
  expect(() => dialog('facebook')).toThrow('Missing META_APP_ID');
});

it('uses the Page configuration exclusively for Facebook publishing', () => {
  for (const [key, value] of Object.entries(production)) vi.stubEnv(key, value);
  vi.stubEnv('META_APP_ID', '123');
  vi.stubEnv('META_FACEBOOK_CONFIG_ID', undefined);
  const url = dialog('facebook');
  expect(url.origin).toBe('https://www.facebook.com');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    config_id: '2141600226471267',
    client_id: '123',
    state: 'nonce',
    redirect_uri: 'https://anemosoftcrm.vercel.app/api/meta/callback',
    response_type: 'code',
  });
  for (const feature of [
    'messenger_dm',
    'instagram',
    'instagram_dm',
    'ads_read',
    'ads_manage',
    'businesses',
  ]) {
    const params = dialog(feature).searchParams;
    expect(params.has('config_id')).toBe(false);
    expect(params.get('scope')).toBe(scope(feature));
  }
});

it('keeps preview isolated and validates the server override', () => {
  vi.stubEnv('VERCEL_ENV', 'preview');
  vi.stubEnv('META_APP_ID', '123');
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  vi.stubEnv('META_FACEBOOK_CONFIG_ID', undefined);
  expect(dialog('facebook').searchParams.get('scope')).toBe(scope('facebook'));
  vi.stubEnv('META_FACEBOOK_CONFIG_ID', ' 456 ');
  expect(dialog('facebook').searchParams.get('config_id')).toBe('456');
  vi.stubEnv('META_FACEBOOK_CONFIG_ID', 'bad');
  expect(() => dialog('facebook')).toThrow();
});

it('limits automatic rollout to the designated production domain', () => {
  expect(marketingRelease(production).enabled).toBe(true);
  expect(
    marketingRelease({ ...production, VERCEL_ENV: 'preview' }).enabled
  ).toBe(false);
  expect(
    marketingRelease({
      ...production,
      VERCEL_PROJECT_PRODUCTION_URL: 'other.vercel.app',
    }).enabled
  ).toBe(false);
  expect(marketingRelease({}).enabled).toBe(false);
});
it('respects explicit disable and trims pasted flags', () => {
  for (const value of ['false', '', 'invalid']) {
    expect(
      marketingRelease({ ...production, NEXT_PUBLIC_META_ENABLED: value })
        .enabled
    ).toBe(false);
  }
  expect(
    marketingRelease({ NEXT_PUBLIC_META_ENABLED: ' true\n' }).enabled
  ).toBe(true);
});
it('keeps origin checks and Graph configuration scoped to production', () => {
  for (const [key, value] of Object.entries(production)) vi.stubEnv(key, value);
  vi.stubEnv('META_SOCIAL_ORIGIN', undefined);
  vi.stubEnv('META_SOCIAL_VERSION', undefined);
  const canonical = 'https://anemosoftcrm.vercel.app';
  expect(origin(new Request(canonical))).toBe(canonical);
  expect(() => origin(new Request('https://other.vercel.app'))).toThrow();
  expect(version()).toBe('v25.0');
  vi.stubEnv('META_SOCIAL_VERSION', 'v26.0');
  expect(version()).toBe('v26.0');
});

it('checks the actual expiry when a repeat exchange omits expires_in', async () => {
  const { verifiedExpiry } = await import('./oauth');
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  const end = Math.floor(Date.now() / 1000) + 900;
  const client = { client_id: '123', client_secret: 'test' };
  const request = vi.fn(async () =>
    Response.json({ data: { is_valid: true, app_id: '123', expires_at: end } })
  );
  vi.stubGlobal('fetch', request);
  try {
    await verifiedExpiry('example', 120, client);
    expect(request).not.toHaveBeenCalled();
    expect(await verifiedExpiry('example', undefined, client)).toBe(
      new Date(end * 1000).toISOString()
    );
    await expect(
      verifiedExpiry('example', undefined, { ...client, client_id: '321' })
    ).rejects.toThrow();
    request.mockImplementation(async () =>
      Response.json({
        data: { is_valid: false, app_id: '123', expires_at: end },
      })
    );
    await expect(
      verifiedExpiry('example', undefined, client)
    ).rejects.toThrow();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('uses the earliest real deadline and limits valid tokens without deadlines', async () => {
  const { verifiedExpiry } = await import('./oauth');
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now);
  const end = Math.floor(now / 1000) + 900;
  const verify = (expires_at?: number, data_access_expires_at?: number) => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        data: {
          is_valid: true,
          app_id: '123',
          expires_at,
          data_access_expires_at,
        },
      })
    );
    return verifiedExpiry('test', undefined, {
      client_id: '123',
      client_secret: 'test',
    });
  };
  try {
    for (const expiry of [undefined, 0, end + 600]) {
      expect(await verify(expiry, end)).toEqual(
        new Date(end * 1000).toISOString()
      );
    }
    expect(await verify(end, 0)).toEqual(new Date(end * 1000).toISOString());
    expect(await verify(0, 0)).toEqual(new Date(now + 86400000).toISOString());
    await expect(verify(1, end)).rejects.toThrow('expiry-past');
    await expect(verify(end, 1)).rejects.toThrow('expiry-past');
    await expect(verify(-1, end)).rejects.toThrow('expiry-format');
  } finally {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

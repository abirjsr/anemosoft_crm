import { expect, it, vi, afterEach } from 'vitest';
import { marketingRelease } from './release';
import { origin } from './oauth';
import { version } from './core';

const production = {
  VERCEL_ENV: 'production',
  VERCEL_PROJECT_PRODUCTION_URL: 'anemosoftcrm.vercel.app',
};
afterEach(() => {
  vi.unstubAllEnvs();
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

import { expect, it, vi, afterEach } from 'vitest';
import { encrypt, decrypt } from '@/lib/whatsapp/encryption';
import { graph, id, uuid } from './core';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it('guards identifiers and authenticates encrypted tokens', () => {
  expect(() => id('../me')).toThrow();
  expect(() => uuid('other')).toThrow();
  const c = encrypt('sample');
  expect(c).not.toContain('sample');
  expect(decrypt(c)).toBe('sample');
});
it('never replays ambiguous mutations', async () => {
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  const f = vi.fn(async () =>
    Response.json({ error: { code: 4 } }, { status: 429 })
  );
  vi.stubGlobal('fetch', f);
  await expect(graph('123/feed', 'dummy', {}, true)).rejects.toMatchObject({
    retry: true,
  });
  expect(f).toHaveBeenCalledTimes(1);
});
import { scope, validateState, choices } from './oauth';
it('binds OAuth to the same browser and module', () => {
  const state = 'a'.repeat(64);
  expect(validateState(state, state)).toHaveLength(64);
  expect(() => validateState(state, 'b')).toThrow();
  expect(() => scope('other')).toThrow();
  expect(scope('facebook')).not.toContain('ads_');
});
it('discovers managed pages', async () => {
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  vi.stubGlobal('fetch', async () =>
    Response.json({ data: [{ id: '123', name: 'Page' }] })
  );
  expect(await choices('facebook', 'sample')).toMatchObject([
    { remote: '123', kind: 'page' },
  ]);
});
import { facebook, schedule } from './posts';
it('normalizes scheduled times and rejects ambiguous input', () => {
  expect(schedule('2027-01-01T06:00:00+06:00', 'Asia/Dhaka')).toBe(
    '2027-01-01T00:00:00.000Z'
  );
  expect(() => schedule('2027-01-01', 'UTC')).toThrow();
});
it('publishes photos and videos on distinct edges', async () => {
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  const f = vi.fn(async (url: string) => Response.json({ id: url }));
  vi.stubGlobal('fetch', f);
  for (const video of [true, false])
    expect(
      (
        await facebook('123', 'sample', 'text', null, {
          url: 'https://example.org',
          video,
        })
      ).id
    ).toContain(video ? '/videos' : '/photos');
});
it('only offers linked professional profiles', async () => {
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  vi.stubGlobal('fetch', async () =>
    Response.json({
      data: [
        { id: '222' },
        {
          id: '123',
          instagram_business_account: { id: '456', username: 'demo' },
        },
      ],
    })
  );
  expect(await choices('instagram', 'sample')).toMatchObject([
    { parent: '123', remote: '456', name: '@demo' },
  ]);
});
import { instagram } from './posts';
it('waits for containers before publishing', async () => {
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  const f = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ status_code: 'IN_PROGRESS' }))
    .mockResolvedValueOnce(Response.json({ status_code: 'FINISHED' }))
    .mockResolvedValueOnce(Response.json({ id: '42' }));
  vi.stubGlobal('fetch', f);
  const run = () =>
    instagram(
      '1',
      'sample',
      'caption',
      [{ url: 'https://example.org', video: true }],
      '123',
      2
    );
  expect((await run()).status).toBe('queued');
  expect((await run()).status).toBe('published');
  expect(f).toHaveBeenCalledTimes(3);
});
import { signed, eligible, matches } from './dm';
import { createHmac } from 'node:crypto';
it('authenticates raw webhook bodies', () => {
  const sig =
    'sha256=' +
    createHmac('sha256', process.env.META_APP_SECRET!)
      .update('body')
      .digest('hex');
  expect(signed('body', sig)).toBe(true);
  expect(signed('other', sig)).toBe(false);
});
it('blocks stale and future replies and distinguishes exact rules', () => {
  expect(eligible(new Date(Date.now() - 86400000).toISOString())).toBe(false);
  expect(eligible(new Date(Date.now() + 10000).toISOString())).toBe(false);
  expect(matches('Hi there', { keyword: 'hi', exact: true })).toBe(false);
  expect(matches('Hi there', { keyword: 'hi', exact: false })).toBe(true);
});
import { campaign, range } from './ads';
it('creates only paused campaigns and validates reporting dates', () => {
  expect(campaign('test', 'OUTCOME_TRAFFIC').status).toBe('PAUSED');
  expect(() => campaign('test', 'invalid')).toThrow();
  expect(() => range('2027-03-01', '2027-01-02')).toThrow();
  expect(range('2027-01-01', '2027-01-02').level).toBe('campaign');
});

import { ads } from './ads';
it('rejects activation and changes to existing budgets while live spending is disabled', async () => {
  vi.stubEnv('META_ALLOW_SPEND', 'false');
  for (const action of ['budget', 'status'])
    await expect(
      ads('a', 'b', { action, status: 'ACTIVE', confirm: true } as Parameters<
        typeof ads
      >[2])
    ).rejects.toThrow('disabled');
});

import { enableInstagramPage, subscribePage } from './oauth';
it('adds Page feed and messages without removing unrelated subscriptions', async () => {
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  vi.stubEnv('META_APP_ID', '123');
  const f = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        data: [{ id: '123', subscribed_fields: ['leadgen', 'feed'] }],
      })
    )
    .mockResolvedValueOnce(Response.json({ success: true }));
  vi.stubGlobal('fetch', f);
  await subscribePage('456', 'token', ['messages', 'feed']);
  expect(f.mock.calls[1][1].body.get('subscribed_fields')).toBe(
    'messages,feed,leadgen'
  );
  expect(scope('facebook_comments')).toContain('pages_messaging');
});
it('installs Instagram on the linked Page without requesting Messenger messages', async () => {
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  vi.stubEnv('META_APP_ID', '123');
  const f = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ data: [{ id: '999', subscribed_fields: ['messages'] }] })
    )
    .mockResolvedValueOnce(Response.json({ success: true }));
  vi.stubGlobal('fetch', f);
  await enableInstagramPage('456', 'page-token');
  expect(f).toHaveBeenCalledTimes(2);
  const [url, req] = f.mock.calls[1];
  expect(url).toBe('https://graph.facebook.com/v25.0/456/subscribed_apps');
  expect(req.method).toBe('POST');
  expect(req.body.get('subscribed_fields')).toBe('feed');
  expect(req.headers.Authorization).toBe('Bearer page-token');
  expect(scope('instagram_dm').split(',')).not.toContain('pages_messaging');
});
it('keeps an existing Page subscription and stops on denied or unconfirmed subscriptions', async () => {
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  vi.stubEnv('META_APP_ID', '123');
  const f = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ data: [{ id: '123', subscribed_fields: ['messages'] }] })
    );
  vi.stubGlobal('fetch', f);
  await enableInstagramPage('456', 'sample');
  expect(f).toHaveBeenCalledTimes(1);
  f.mockResolvedValueOnce(
    Response.json({ error: { code: 200 } }, { status: 403 })
  );
  await expect(enableInstagramPage('456', 'sample')).rejects.toThrow(
    'read linked Page subscription (Meta 200)'
  );
  f.mockResolvedValueOnce(Response.json({ data: [] })).mockResolvedValueOnce(
    Response.json({ success: false })
  );
  await expect(enableInstagramPage('456', 'sample')).rejects.toThrow(
    'did not confirm'
  );
});

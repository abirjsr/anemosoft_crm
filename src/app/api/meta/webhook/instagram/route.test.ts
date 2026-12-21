import { createHmac } from 'node:crypto';
import { it, expect, vi, afterEach } from 'vitest';
import { GET, POST } from './route';
import { inbound } from '@/lib/meta/dm';
vi.mock('@/lib/meta/dm', async (original) => ({
  ...(await original<typeof import('@/lib/meta/dm')>()),
  inbound: vi.fn(),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const url = 'https://example.org/api/meta/webhook/instagram';
it('separates Instagram verification and rejects missing or wrong credentials', async () => {
  vi.stubEnv('NEXT_PUBLIC_META_ENABLED', 'true');
  vi.stubEnv('META_INSTAGRAM_VERIFY_TOKEN', 'test-ig');
  vi.stubEnv('META_SOCIAL_VERIFY_TOKEN', 'test-other');
  const verify = (value: string) =>
    GET(
      new Request(
        url + '?hub.mode=subscribe&hub.challenge=0041&hub.verify_token=' + value
      )
    );
  expect((await verify('test-other')).status).toBe(403);
  expect(await (await verify('test-ig')).text()).toBe('0041');
  vi.stubEnv('META_INSTAGRAM_VERIFY_TOKEN', '');
  expect((await verify('')).status).toBe(403);
  expect((await verify('test-ig')).status).toBe(403);
});
it('passes signed Instagram events only', async () => {
  vi.stubEnv('NEXT_PUBLIC_META_ENABLED', 'true');
  vi.stubEnv('META_APP_SECRET', 'test');
  const send = (object: string, key = 'test') => {
    const body = JSON.stringify({ object, entry: [] });
    return POST(
      new Request(url, {
        method: 'POST',
        body,
        headers: {
          'x-hub-signature-256':
            'sha256=' + createHmac('sha256', key).update(body).digest('hex'),
        },
      })
    );
  };
  expect((await send('instagram', 'wrong')).status).toBe(403);
  expect((await send('page')).status).toBe(400);
  expect(inbound).not.toHaveBeenCalled();
  expect((await send('instagram')).status).toBe(200);
  expect(inbound).toHaveBeenCalledOnce();
});

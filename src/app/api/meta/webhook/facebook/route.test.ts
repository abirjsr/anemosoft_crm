import { it, expect, vi, afterEach } from 'vitest';
import { createHmac } from 'node:crypto';
import { GET, POST } from './route';
import { inbound } from '@/lib/meta/dm';
import { enqueueComments } from '@/lib/meta/comments';
vi.mock('@/lib/meta/dm', async (original) => ({
  ...(await original<typeof import('@/lib/meta/dm')>()),
  inbound: vi.fn(),
}));
vi.mock('@/lib/meta/comments', () => ({ enqueueComments: vi.fn() }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const url = 'https://example.org/api/meta/webhook/facebook';
it('isolates Page verification and requires signed Page payloads', async () => {
  vi.stubEnv('NEXT_PUBLIC_META_ENABLED', 'true');
  vi.stubEnv('META_FACEBOOK_VERIFY_TOKEN', 'test-fb');
  vi.stubEnv('META_APP_SECRET', 'test');
  const verify = (key: string) =>
    GET(
      new Request(
        url + '?hub.mode=subscribe&hub.challenge=000124&hub.verify_token=' + key
      )
    );
  expect((await verify('wrong')).status).toBe(403);
  expect(await (await verify('test-fb')).text()).toBe('000124');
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
  expect((await send('page', 'wrong')).status).toBe(403);
  expect((await send('instagram')).status).toBe(400);
  expect(inbound).not.toHaveBeenCalled();
  expect((await send('page')).status).toBe(200);
  expect(inbound).toHaveBeenCalledOnce();
  expect(enqueueComments).toHaveBeenCalledWith([], 'page');
});

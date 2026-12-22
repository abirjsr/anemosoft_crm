import { afterEach, expect, it, vi } from 'vitest';
import { POST } from './route';
import { runOne } from '@/lib/meta/posts';
import { db } from '@/lib/meta/core';
vi.mock('@/lib/meta/comments', () => ({
  runComment: vi.fn(async () => false),
}));
vi.mock('@/lib/meta/posts', () => ({ runOne: vi.fn(async () => false) }));
vi.mock('@/lib/meta/core', () => ({ db: vi.fn() }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it('rejects invalid tickets, consumes a probe without publishing and rejects replay', async () => {
  vi.stubEnv('NEXT_PUBLIC_META_ENABLED', 'true');
  vi.stubEnv('VERCEL_ENV', 'production');
  const req = new Request('https://example.org');
  expect((await POST(req)).status).toBe(403);
  expect(db).not.toHaveBeenCalled();
  const query = {
    from: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: vi
      .fn()
      .mockResolvedValueOnce({ data: { probe: true } })
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: { probe: false } }),
  };
  vi.mocked(db).mockReturnValue(query as unknown as ReturnType<typeof db>);
  const token = crypto.randomUUID();
  req.headers.set('authorization', 'Bearer ' + token);
  expect(await (await POST(req)).json()).toEqual({ probe: true });
  expect(query.eq).toHaveBeenCalledWith('id', token);
  expect(query.gt).toHaveBeenCalledWith('expires_at', expect.any(String));
  expect(query.delete).toHaveBeenCalledOnce();
  expect((await POST(req)).status).toBe(403);
  expect(runOne).not.toHaveBeenCalled();
  req.headers.set('authorization', 'Bearer ' + crypto.randomUUID());
  expect((await POST(req)).status).toBe(200);
  expect(runOne).toHaveBeenCalledOnce();
});

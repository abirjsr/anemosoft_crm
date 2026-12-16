import { it, expect, vi, afterEach } from 'vitest';
import { POST } from '@/app/api/meta/route';
import { GET as cron } from '@/app/api/meta/cron/route';
import { POST as webhook } from '@/app/api/meta/webhook/route';
import { requireRole, ForbiddenError } from '@/lib/auth/account';
vi.mock('@/lib/auth/account', async (original) => ({
  ...(await original<typeof import('@/lib/auth/account')>()),
  requireRole: vi.fn(),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const site = 'https://example.org';
function request(action: string, origin = site) {
  return new Request(site + '/api/meta', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ action }),
  });
}
it('rejects cross-site writes before resolving the session', async () => {
  vi.stubEnv('NEXT_PUBLIC_META_ENABLED', 'true');
  vi.stubEnv('META_SOCIAL_ORIGIN', site);
  expect((await POST(request('save', 'https://other.example'))).status).toBe(
    400
  );
  expect(requireRole).not.toHaveBeenCalled();
});
it('requires admin access for spending and publishing, and agent access for replies', async () => {
  vi.stubEnv('NEXT_PUBLIC_META_ENABLED', 'true');
  vi.stubEnv('META_SOCIAL_ORIGIN', site);
  vi.mocked(requireRole).mockRejectedValue(new ForbiddenError('test'));
  for (const action of ['status', 'budget', 'save', 'connect', 'reply']) {
    expect((await POST(request(action))).status).toBe(403);
    expect(requireRole).toHaveBeenLastCalledWith(
      action === 'reply' ? 'agent' : 'admin'
    );
  }
});
it('fails closed for missing worker credentials and unsigned webhooks', async () => {
  vi.stubEnv('NEXT_PUBLIC_META_ENABLED', 'true');
  vi.stubEnv('CRON_SECRET', '');
  expect((await cron(new Request(site))).status).toBe(403);
  expect((await webhook(request('test'))).status).toBe(403);
});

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

const branch = 'crm-git-feature-team.vercel.app';
const deploy = 'crm-revision-team.vercel.app';
function previewRequest(host: string, source = 'https://' + host) {
  return new Request('https://' + host + '/api/meta', {
    method: 'POST',
    headers: { origin: source, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'overview' }),
  });
}
function previewEnv() {
  vi.stubEnv('NEXT_PUBLIC_META_ENABLED', 'true');
  vi.stubEnv('META_SOCIAL_ORIGIN', site);
  vi.stubEnv('VERCEL_ENV', 'preview');
  vi.stubEnv('VERCEL_BRANCH_URL', branch);
  vi.stubEnv('VERCEL_URL', deploy);
}
it('allows authenticated processing at the exact branch and deployment URLs', async () => {
  previewEnv();
  vi.mocked(requireRole).mockRejectedValue(new ForbiddenError('test'));
  for (const host of [branch, deploy]) {
    expect((await POST(previewRequest(host))).status).toBe(403);
    expect(requireRole).toHaveBeenCalledWith('viewer');
  }
});
it('rejects cross-alias requests, lookalikes and preview aliases in production', async () => {
  previewEnv();
  for (const req of [
    previewRequest(branch, 'https://' + deploy),
    previewRequest(branch + '.example.org'),
    previewRequest('other.vercel.app'),
    previewRequest(branch, 'null'),
  ]) {
    expect((await POST(req)).status).toBe(400);
  }
  vi.stubEnv('VERCEL_ENV', 'production');
  expect((await POST(previewRequest(branch))).status).toBe(400);
  expect(requireRole).not.toHaveBeenCalled();
});
it('returns the OAuth result to the branch and rejects untrusted callback hosts', async () => {
  previewEnv();
  vi.mocked(requireRole).mockRejectedValue(new ForbiddenError('test'));
  const { GET } = await import('@/app/api/meta/callback/route');
  const response = await GET(
    new Request('https://' + branch + '/api/meta/callback')
  );
  expect(response.headers.get('location')).toBe(
    'https://' + branch + '/marketing?oauth=session'
  );
  expect(
    (await GET(new Request('https://other.vercel.app/api/meta/callback')))
      .status
  ).toBe(400);
});

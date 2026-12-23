import { beforeEach, expect, it, vi } from 'vitest';
import { autoSocial, needsHuman } from './social-ai';
const mock = vi.hoisted(() => ({
  generate: vi.fn(),
  audit: vi.fn(),
  count: 0,
  human: false,
  latest: 'one',
  body: 'Price?',
  enabled: true,
}));
vi.mock('@/lib/ai/config', () => ({
  loadAiConfig: async () => ({ systemPrompt: 'Shop' }),
}));
vi.mock('@/lib/ai/knowledge', () => ({
  retrieveKnowledge: async () => ['Item costs 5'],
}));
vi.mock('@/lib/ai/usage', () => ({ logAiUsage: vi.fn() }));
vi.mock('@/lib/ai/generate', () => ({ generateReply: mock.generate }));
vi.mock('./core', () => {
  function query(table: string) {
    let patch: Record<string, unknown> = {};
    const q = {
      update: (value: Record<string, unknown>) => {
        patch = value;
        return q;
      },
      eq: () => q,
      select: () => q,
      gt: () => q,
      lt: () => q,
      order: () => q,
      limit: (n: number) =>
        n === 1 ? q : [{ mid: mock.latest, body: mock.body, direction: 'in' }],
      maybeSingle: () => {
        if (table === 'social_messages') return { mid: mock.latest };
        if (table === 'meta_asset_permissions') return mock.enabled ? {} : null;
        if (table === 'ai_configs') return { is_active: true };
        if (mock.human) return null;
        if (patch.human) mock.human = true;
        if (patch.ai_count) mock.count = Number(patch.ai_count);
        return { ai_count: mock.count };
      },
    };
    return q;
  }
  return {
    db: () => ({ from: query }),
    scoped: (_: string, t: string) => query(t),
    unwrap: (v: unknown) => v,
    audit: mock.audit,
  };
});
const job = {
  account: 'account',
  asset: 'asset',
  thread: 'thread',
  sent: '2026-01-02',
  since: '2026-01-01',
  mid: 'one',
  module: 'messenger_dm' as const,
};
const send = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(mock, {
    count: 0,
    human: false,
    latest: 'one',
    body: 'Price?',
    enabled: true,
  });
  mock.generate.mockResolvedValue({ text: '5', handoff: false });
});
it.each(['messenger_dm', 'instagram_dm'] as const)(
  'uses business knowledge and sends for %s',
  async (module) => {
    await autoSocial({ ...job, module }, send);
    expect(mock.generate.mock.calls[0][0].systemPrompt).toContain(
      'Item costs 5'
    );
    expect(send).toHaveBeenCalledWith(job.sent, '5');
    expect(mock.count).toBe(1);
  }
);
it('blocks old messages, disabled grants, takeover and exhausted threads', async () => {
  await autoSocial({ ...job, since: '2026-01-03' }, send);
  mock.enabled = false;
  await autoSocial(job, send);
  mock.enabled = true;
  mock.human = true;
  await autoSocial(job, send);
  mock.human = false;
  mock.count = 3;
  await autoSocial(job, send);
  expect(mock.human).toBe(true);
  expect(mock.generate).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});
it('routes missing information to a human without sending', async () => {
  mock.generate.mockResolvedValueOnce({ handoff: true, text: 'partial' });
  await autoSocial(job, send);
  expect(mock.human).toBe(true);
  expect(send).not.toHaveBeenCalled();
});
it('skips a stale response when a newer message arrives', async () => {
  mock.generate.mockImplementationOnce(async () => {
    mock.latest = 'two';
    return { text: '5' };
  });
  await autoSocial(job, send);
  expect(send).not.toHaveBeenCalled();
});
it('hands provider failure to a human', async () => {
  mock.generate.mockRejectedValueOnce(new Error('failed'));
  await autoSocial(job, send);
  expect(mock.human).toBe(true);
  expect(send).not.toHaveBeenCalled();
});
it('recognises explicit human requests', () => {
  expect(needsHuman('I want to talk to a human')).toBe(true);
  expect(needsHuman('এজেন্টের সাথে কথা বলতে চাই')).toBe(true);
});

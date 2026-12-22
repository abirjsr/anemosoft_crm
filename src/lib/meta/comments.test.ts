import { it, expect, vi, afterEach } from 'vitest';
import {
  matchComment,
  mediaTarget,
  pageChange,
  pagePost,
  destination,
  parseKeywords,
  runComment,
  enqueueComments,
} from './comments';
import { db, scoped, asset } from './core';
import { GET, POST } from '@/app/api/meta/go/route';
vi.mock('./core', async (load) => ({
  ...(await load<typeof import('./core')>()),
  db: vi.fn(),
  scoped: vi.fn(),
  asset: vi.fn(),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const time = Date.now();
const entry = { id: '888', time: Math.floor(time / 1000) };
const value = {
  id: '99',
  media: { id: '77' },
  from: { id: '123', username: 'reader' },
  text: ' Edit ',
};
const c = { field: 'comments', value };
it('limits shared Instagram URLs to the selected post across reel and post formats', () => {
  const url = mediaTarget('https://www.instagram.com/p/Ab_cd-92/?igsh=ignore');
  expect(mediaTarget('https://instagram.com/reel/Ab_cd-92/')).toBe(url);
  expect(mediaTarget('12345')).toBe('12345');
  expect(() =>
    mediaTarget('https://instagram.com.example/p/Ab_cd-92')
  ).toThrow();
  expect(() => mediaTarget('https://instagram.com/test/')).toThrow();
  const byLink = { ...rule, media: url, id: 'linked' };
  expect(matchComment(entry, c, [rule, byLink], time, url)?.rule_id).toBe(
    'linked'
  );
  expect(
    matchComment(entry, c, [byLink], time, url.toLowerCase())
  ).toBeUndefined();
});
const rule = {
  id: 'rule',
  media: null,
  keywords: ['edit'],
  updated_at: new Date(time - 60000).toISOString(),
};
it('matches exact normalized keywords and prioritizes the specific post', () => {
  expect(parseKeywords(' EDIT,edit, গাইড')).toEqual(['edit', 'গাইড']);
  expect(
    matchComment(entry, c, [rule, { ...rule, id: 'specific', media: '77' }])
      ?.rule_id
  ).toBe('specific');
  for (const overrides of [
    { parent_id: '12' },
    { from: { id: '888' } },
    { text: 'edited' },
    { text: 'please edit' },
    { media: { id: '77', media_product_type: 'STORY' } },
  ]) {
    expect(
      matchComment(entry, { ...c, value: { ...value, ...overrides } }, [rule])
    ).toBeUndefined();
  }
  expect(
    matchComment({ ...entry, time: time - 8 * 86400000 }, c, [rule])
  ).toBeUndefined();
  expect(
    matchComment(entry, c, [
      { ...rule, updated_at: new Date(time + 60000).toISOString() },
    ])
  ).toBeUndefined();
  expect(
    matchComment(entry, { ...c, field: 'live_comments' }, [rule])
  ).toBeUndefined();
  expect(() => destination('http://example.org')).toThrow();
  expect(() => destination('https://a:b@example.org')).toThrow();
});
function fixture(human = false, enabled = true, fb = false) {
  const job = {
    id: 'a',
    rule_id: 'rule',
    account_id: 'tenant',
    asset: 'ig',
    peer: '123',
    event_time: new Date(time).toISOString(),
    created_at: new Date(time).toISOString(),
    comment_id: fb ? '77_99' : '99',
    destination: 'https://example.org/file',
  };
  const r = {
    kind: fb ? 'page' : 'instagram',
    ...rule,
    enabled,
    message: 'Your guide',
    variants: ['Sent!'],
    destination: job.destination,
  };
  const q = {
    rpc: vi.fn(async () => ({ data: [job] })),
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    limit: vi.fn(async () => ({ data: [{ id: 'ig', account_id: 'tenant' }] })),
    insert: vi.fn(async () => ({ error: { code: '23505' } })),
    order: vi.fn(async () => ({ data: [r] })),
    single: vi.fn(async () => ({ data: r })),
    maybeSingle: vi.fn(async () => ({
      data: { human, destination: job.destination },
    })),
  };
  vi.mocked(db).mockReturnValue(q as unknown as ReturnType<typeof db>);
  vi.mocked(scoped).mockReturnValue(q as unknown as ReturnType<typeof scoped>);
  vi.mocked(asset).mockResolvedValue({
    kind: fb ? 'page' : 'instagram',
    remote: '888',
    token: 'test',
  });
  vi.stubEnv('META_SOCIAL_VERSION', 'v25.0');
  const f = vi.fn();
  vi.stubGlobal('fetch', f);
  return { q, f };
}
const feed = {
  field: 'feed',
  value: {
    item: 'comment',
    verb: 'add',
    message: 'EDIT',
    from: { id: '123' },
    comment_id: '77_99',
    post_id: '888_77',
    parent_id: '888_77',
    created_time: entry.time,
  },
};
it('isolates Page targets and ignores replies, edits, self comments and mismatched Pages', async () => {
  expect(pagePost('888', '77')).toBe('888_77');
  expect(() => pagePost('888', '999_77')).toThrow();
  expect(() => pagePost('888', 'anything/messages')).toThrow();
  const { q } = fixture(false, true, true);
  for (const override of [
    { verb: 'edited' },
    { verb: 'remove' },
    { item: 'reaction' },
    { parent_id: '77_33' },
    { post_id: '777_77' },
    { from: { id: '888' } },
    { comment_id: '77_99/likes' },
  ]) {
    await enqueueComments(
      [
        {
          ...entry,
          changes: [{ ...feed, value: { ...feed.value, ...override } }],
        },
      ],
      'page'
    );
  }
  expect(q.insert).not.toHaveBeenCalled();
  expect(pageChange('888', feed)?.value?.id).toBe('77_99');
  await enqueueComments([{ ...entry, changes: [feed] }], 'page');
  expect(q.insert).toHaveBeenCalledWith(
    expect.objectContaining({
      media: '888_77',
      comment_id: '77_99',
      keyword: 'edit',
      peer: '123',
    })
  );
});
it('routes Facebook private replies through the Page and public replies through the comment', async () => {
  const { f } = fixture(false, true, true);
  f.mockResolvedValueOnce(
    Response.json({ message_id: 'message' })
  ).mockResolvedValueOnce(Response.json({ id: 'reply' }));
  await runComment();
  expect(asset).toHaveBeenCalledWith('tenant', 'ig', 'facebook_comments');
  expect(f.mock.calls[0][0]).toContain('/888/messages');
  expect(JSON.parse(f.mock.calls[0][1].body.get('recipient'))).toEqual({
    comment_id: '77_99',
  });
  expect(f.mock.calls[1][0]).toContain('/77_99/comments');
});
it('queues matching changes without sending from the webhook and tolerates duplicate events', async () => {
  const { q, f } = fixture();
  await enqueueComments([{ ...entry, changes: [c] }]);
  expect(q.insert).toHaveBeenCalledWith(
    expect.objectContaining({
      account_id: 'tenant',
      asset: 'ig',
      peer: '123',
      comment_id: '99',
    })
  );
  expect(f).not.toHaveBeenCalled();
});
it('addresses the private reply by comment ID and only then posts a public reply', async () => {
  const { f, q } = fixture();
  f.mockResolvedValueOnce(
    Response.json({ message_id: 'dm' })
  ).mockResolvedValueOnce(Response.json({ id: 'public' }));
  await runComment();
  expect(f.mock.calls[0][0]).toContain('/me/messages');
  const body = f.mock.calls[0][1].body;
  expect(JSON.parse(body.get('recipient'))).toEqual({ comment_id: '99' });
  expect(JSON.parse(body.get('message')).text).toEqual(
    'Your guide\nhttps://example.org/file'
  );
  expect(f.mock.calls[1][0]).toContain('/99/replies');
  expect(q.update).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'sent' })
  );
});
it('does not publicly claim success after an ambiguous delivery', async () => {
  const { f, q } = fixture();
  f.mockRejectedValueOnce(new Error('timeout'));
  await runComment();
  expect(f).toHaveBeenCalledOnce();
  expect(q.update).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'review' })
  );
});
it('skips paused campaigns and human takeover', async () => {
  for (const [human, enabled] of [
    [true, true],
    [false, false],
  ]) {
    const { f, q } = fixture(human, enabled);
    await runComment();
    expect(f).not.toHaveBeenCalled();
    expect(q.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'skipped' })
    );
  }
});
it('counts confirmed link opens, never previews, and ignores injected URLs', async () => {
  const { q } = fixture();
  const request = new Request(
    'https://example.org/api/meta/go?k=' +
      crypto.randomUUID() +
      '&url=https://untrusted.example'
  );
  expect((await GET(request)).status).toBe(200);
  expect(q.update).not.toHaveBeenCalled();
  const res = await POST(new Request(request, { method: 'POST' }));
  expect(res.status).toBe(303);
  expect(res.headers.get('location')).toBe('https://example.org/file');
  expect(q.is).toHaveBeenCalledWith('clicked_at', null);
});

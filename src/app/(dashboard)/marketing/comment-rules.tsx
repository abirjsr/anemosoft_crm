import { useEffect, useState } from 'react';
import { Send, Sparkles, MessageCircle, ArrowUpRight } from 'lucide-react';
import { api, format, Panel, type Data } from './shared';
type Rule = {
  id: string;
  updated_at: string;
  asset: string;
  media: string | null;
  keywords: string[];
  destination: string;
  message: string;
  tracking: boolean;
  variants: string[];
  enabled: boolean;
};
type Lead = {
  rule_id: string;
  handle?: string;
  peer: string;
  media: string;
  keyword: string;
  status: string;
  created_at: string;
  sent_at?: string;
  clicked_at?: string;
  replied_at?: string;
  error?: string;
};
type Results = { rules: Rule[]; leads: Lead[] };
const empty = {
  id: '',
  asset: '',
  media: '',
  keywords: '',
  message: '',
  destination: '',
  variants: '',
  tracking: false,
};
export function CommentRules({
  initialPost,
  data,
  connect,
}: {
  data: Data;
  initialPost: string;
  connect: (facebook: boolean) => void;
}) {
  const accounts = data.assets.filter(
    (a) => a.kind === 'instagram' || a.kind === 'page'
  );
  const page = (key: string) =>
    accounts.some((a) => a.id === key && a.kind === 'page');
  const ready = (asset: string) =>
    data.permissions.some(
      (p) =>
        p.asset === asset &&
        p.module ===
          (page(asset) ? 'facebook_comments' : 'instagram_comments') &&
        Date.parse(p.expires_at) > data.now
    );
  const [form, set] = useState({
    ...empty,
    media: initialPost,
    asset:
      accounts.find((a) => a.kind === 'instagram')?.id ||
      (initialPost ? '' : accounts[0]?.id || ''),
  });
  const facebook = page(form.asset);
  const [result, show] = useState<Results>();
  const [posts, list] = useState<
    { id: string; title: string; timestamp?: string; permalink?: string }[]
  >([]);
  const [cursor, more] = useState<string>();
  const [loaded, mark] = useState(false);
  const [search, find] = useState('');
  const visible = posts.filter((p) =>
    [p.title, p.id, p.permalink, p.timestamp && format(p.timestamp)]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  );
  const clearPosts = () => {
    list([]);
    mark(false);
    more(undefined);
    find('');
  };
  const [busy, lock] = useState(false);
  const [filter, choose] = useState('');
  const [test, tryText] = useState('');
  const [revision, refresh] = useState(0);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    api('commentRules')
      .then((r) => {
        if (active) {
          show(r);
          fail(false);
        }
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [data, revision]);
  const account = (id: string) => {
    const item = accounts.find((a) => a.id === id);
    return item?.kind === 'page'
      ? 'Facebook · ' + item.name + ' · ' + item.remote
      : item?.name || 'Disconnected';
  };
  const leads =
    result?.leads.filter((l) => !filter || l.rule_id === filter) || [];
  const reset = () => {
    set({ ...empty, asset: form.asset });
    tryText('');
  };
  const change = (key: keyof typeof form, value: string | boolean) =>
    set((old) => ({ ...old, [key]: value }));
  async function action(name: string, input: object) {
    lock(true);
    try {
      const r = await api(name, input);
      if (name === 'commentMedia') {
        const items: typeof posts = Array.isArray(r) ? r : r.items;
        list((old) =>
          Array.from(
            new Map(
              [...('after' in input ? old : []), ...items].map((p) => [p.id, p])
            ).values()
          ).sort(
            (a, b) =>
              (Date.parse(b.timestamp || '') || 0) -
              (Date.parse(a.timestamp || '') || 0)
          )
        );
        more(r.after);
        mark(true);
      } else if (name === 'commentDraft')
        change(
          'variants',
          [form.variants, r.text.replace(/[\r\n]+/g, ' ')]
            .filter(Boolean)
            .join('\n')
        );
      else {
        if (name === 'commentSave' || name === 'commentDelete') reset();
        if (name === 'commentDelete') choose('');
        refresh((v) => v + 1);
      }
    } catch {
      /* api displays errors */
    } finally {
      lock(false);
    }
  }
  const tokens = form.keywords
    .split(/[,\n]/)
    .map((v) => v.normalize('NFKC').trim().toLowerCase())
    .filter(Boolean);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            Facebook & Instagram · Comment to DM
          </h2>
          <p>
            Send one private link when a top-level comment matches a keyword.
          </p>
        </div>
        <button onClick={() => connect(facebook)}>
          Connect {facebook ? 'Facebook' : 'Instagram'}{' '}
          <ArrowUpRight size={15} />
        </button>
      </div>
      {failed && (
        <p role="alert">
          Could not load comment rules.{' '}
          <button onClick={() => refresh((v) => v + 1)}>Retry</button>
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={form.id ? 'Edit paused rule' : 'New rule'}>
          <form
            className="w-full"
            onSubmit={(e) => {
              e.preventDefault();
              void action('commentSave', form);
            }}
          >
            <fieldset disabled={busy} className="grid min-w-0 gap-3">
              <label>
                Facebook Page or Instagram account
                <select
                  required
                  disabled={!!form.id}
                  value={form.asset}
                  onChange={(e) => {
                    set({ ...form, asset: e.target.value, media: '' });
                    clearPosts();
                  }}
                >
                  <option value="">Select account</option>
                  {accounts.map((a) => (
                    <option value={a.id} key={a.id}>
                      {account(a.id)}
                    </option>
                  ))}
                </select>
              </label>
              {!ready(form.asset) && (
                <p>
                  {facebook ? (
                    'Connect Facebook Messenger + Comments and subscribe to Page messages and feed.'
                  ) : (
                    <>
                      Connect Instagram comments + DM in Integrations and
                      subscribe to the Instagram comments webhook before
                      enabling. You can save a draft for a linked account now.
                    </>
                  )}
                </p>
              )}
              <div className="flex items-end gap-2">
                <label className="min-w-0 flex-1">
                  {facebook ? 'Facebook post' : 'Post or Reel'}
                  <select
                    value={form.media}
                    onChange={(e) => change('media', e.target.value)}
                  >
                    <option value="">
                      {facebook ? 'All Page posts' : 'All posts and Reels'}
                    </option>
                    {form.media &&
                      !visible.some((p) => p.id === form.media) && (
                        <option value={form.media}>
                          {form.media.startsWith('https://')
                            ? 'Linked post'
                            : 'Media'}{' '}
                          · {form.media}
                        </option>
                      )}
                    {visible.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.timestamp ? format(p.timestamp) + ' · ' : ''}
                        {p.title} · {p.id}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={!ready(form.asset)}
                  onClick={() => action('commentMedia', { asset: form.asset })}
                >
                  {loaded ? 'Refresh posts' : 'Load latest 50'}
                </button>
              </div>
              {loaded && (
                <>
                  <input
                    value={search}
                    onChange={(e) => find(e.target.value)}
                    aria-label="Search loaded posts"
                    placeholder="Search caption, date, shortcode or ID"
                  />
                  <p role="status">
                    {visible.length} of {posts.length} posts · newest first.
                    Select one below or paste its link.
                  </p>
                  {!!visible.length && (
                    <div className="grid max-h-48 min-w-0 gap-2 overflow-auto">
                      {visible.map((p) => (
                        <button
                          type="button"
                          key={p.id}
                          aria-pressed={form.media === p.id}
                          className={form.media === p.id ? 'primary' : ''}
                          style={{
                            display: 'block',
                            whiteSpace: 'normal',
                            textAlign: 'left',
                          }}
                          onClick={() => change('media', p.id)}
                        >
                          <small className="block">
                            {p.timestamp && format(p.timestamp)} · {p.id}
                          </small>
                          {p.title}
                        </button>
                      ))}
                    </div>
                  )}
                  {cursor && (
                    <button
                      type="button"
                      onClick={() =>
                        action('commentMedia', {
                          asset: form.asset,
                          after: cursor,
                        })
                      }
                    >
                      Load more posts
                    </button>
                  )}
                </>
              )}
              <label>
                {facebook
                  ? 'Facebook post ID'
                  : 'Instagram post / Reel link or media ID'}
                <input
                  placeholder={
                    facebook
                      ? 'Choose a post above or paste the numeric post ID'
                      : 'https://www.instagram.com/p/…/'
                  }
                  value={form.media}
                  onChange={(e) => change('media', e.target.value.trim())}
                />
              </label>
              <p>
                {form.media
                  ? form.media.startsWith('https://')
                    ? 'Only this linked post. Instagram must deliver comments and allow access to its permalink.'
                    : 'Only the selected media ID.'
                  : facebook
                    ? 'No post selected · applies to all posts on this Page.'
                    : 'No post selected · applies to all posts and Reels.'}
              </p>
              <label>
                Exact keywords · comma separated
                <input
                  required
                  placeholder="EDIT, PLAYBOOK"
                  value={form.keywords}
                  onChange={(e) => change('keywords', e.target.value)}
                />
              </label>
              <label>
                Private message
                <textarea
                  required
                  rows={3}
                  maxLength={900}
                  placeholder="Thanks for commenting! Here’s your guide."
                  value={form.message}
                  onChange={(e) => change('message', e.target.value)}
                />
              </label>
              <label>
                Destination URL
                <input
                  required
                  type="url"
                  pattern="https://.+"
                  placeholder="https://…"
                  value={form.destination}
                  onChange={(e) => change('destination', e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={form.tracking}
                  onChange={(e) => change('tracking', e.target.checked)}
                />{' '}
                Track unique clicks via a confirmation page
              </label>
              <label>
                Public replies · optional
                <textarea
                  rows={2}
                  placeholder="Check your DMs! One variation per line."
                  value={form.variants}
                  onChange={(e) => change('variants', e.target.value)}
                />
              </label>
              <p>
                After a successful DM, one line is chosen at random. Leave blank
                to skip.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!form.message.trim()}
                  onClick={() =>
                    action('commentDraft', { message: form.message })
                  }
                >
                  <Sparkles size={15} /> Draft with AI
                </button>
                <button
                  className="primary"
                  disabled={!form.asset || !tokens.length}
                >
                  Save paused rule
                </button>
                {form.id && (
                  <button type="button" onClick={reset}>
                    Cancel edit
                  </button>
                )}
              </div>
            </fieldset>
          </form>
        </Panel>
        <div className="min-w-0 space-y-4">
          <Panel title="Test a comment · no messages sent">
            <input
              aria-label="Test comment"
              placeholder="Try EDIT"
              value={test}
              onChange={(e) => tryText(e.target.value)}
            />
            {test &&
              (tokens.includes(test.normalize('NFKC').trim().toLowerCase()) ? (
                <div className="bg-primary/10 w-full space-y-2 rounded-lg p-4">
                  <strong className="flex items-center gap-2">
                    <Send size={15} /> DM preview
                  </strong>
                  <p className="whitespace-pre-wrap">{form.message}</p>
                  <p>{form.destination}</p>
                  {form.variants.trim() && (
                    <p>
                      Public reply example ·{' '}
                      {form.variants.trim().split('\n')[0]}
                    </p>
                  )}
                </div>
              ) : (
                <p>No exact match in this draft.</p>
              ))}
            <p>
              Case insensitive. One DM per person, post and rule. Specific posts
              take priority, then the oldest matching rule. Human takeover
              pauses replies.
            </p>
          </Panel>
          <Panel title="Comment rules">
            {!result ? (
              <p>{failed ? 'Unavailable' : 'Loading…'}</p>
            ) : (
              !result.rules.length && <p>No comment rules yet.</p>
            )}
            {result?.rules.map((r) => (
              <div key={r.id} className="w-full space-y-2 border-t pt-3">
                <div className="flex justify-between gap-2">
                  <strong>
                    {account(r.asset)} · {r.media || 'All posts'}
                  </strong>
                  <span
                    className={
                      r.enabled ? 'text-emerald-500' : 'text-muted-foreground'
                    }
                  >
                    {r.enabled ? 'Active' : 'Paused'}
                  </span>
                </div>
                <p className="flex items-center gap-2">
                  <MessageCircle size={14} />
                  {r.keywords.join(' · ')}
                </p>
                <p>{r.message}</p>
                <p>
                  {r.destination} {r.tracking ? ' · Tracked' : ''}
                </p>
                {r.variants.map((v, i) => (
                  <p key={i}>Public · {v}</p>
                ))}
                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={
                      busy ||
                      (!r.enabled && (!ready(r.asset) || form.id === r.id))
                    }
                    className={r.enabled ? '' : 'primary'}
                    onClick={() => {
                      if (
                        r.enabled ||
                        confirm(
                          [
                            'Enable automatic replies for ' +
                              account(r.asset) +
                              ' · ' +
                              (r.media ||
                                (page(r.asset)
                                  ? 'ALL Page posts'
                                  : 'ALL posts and Reels')) +
                              '?',
                            'Exact comments: ' + r.keywords.join(', '),
                            'Private DM: ' + r.message,
                            r.destination,
                            r.tracking ? 'Tracked link' : 'Direct link',
                            r.variants.length
                              ? 'One public reply from: ' +
                                r.variants.join(' / ')
                              : 'No public reply',
                          ].join('\n')
                        )
                      )
                        void action('commentToggle', {
                          id: r.id,
                          enabled: !r.enabled,
                          updated: r.updated_at,
                        });
                    }}
                  >
                    {r.enabled ? 'Pause' : 'Enable'}
                  </button>
                  {!r.enabled && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() => {
                          set({
                            ...r,
                            media: r.media || '',
                            keywords: r.keywords.join(', '),
                            variants: r.variants.join('\n'),
                          });
                          clearPosts();
                          tryText('');
                        }}
                      >
                        Edit
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          confirm(
                            'Delete this rule and its leads? Tracked links will stop working.'
                          ) && action('commentDelete', { id: r.id })
                        }
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </Panel>
        </div>
      </div>
      <Panel title="Comment leads · latest 500 matches">
        <select
          aria-label="Filter leads by rule"
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">All rules</option>
          {result?.rules.map((r) => (
            <option key={r.id} value={r.id}>
              {account(r.asset)} · {r.keywords.join(', ')} ·{' '}
              {r.media || 'All posts'}
            </option>
          ))}
        </select>
        <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Matched', leads.length],
            ['DM sent', leads.filter((l) => l.sent_at).length],
            ['Public replies', leads.filter((l) => l.replied_at).length],
            ['Unique link clicks', leads.filter((l) => l.clicked_at).length],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border p-3">
              <p>{label}</p>
              <strong className="text-xl">{value}</strong>
            </div>
          ))}
        </div>
        {!!leads.length && (
          <div className="max-h-72 w-full overflow-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr>
                  {[
                    'Received',
                    'Commenter',
                    'Media ID',
                    'Keyword',
                    'Delivery',
                    'Clicked',
                  ].map((h) => (
                    <th className="p-2" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {leads.map((l, i) => (
                  <tr className="border-t" key={i}>
                    {[
                      format(l.created_at),
                      l.handle ? '@' + l.handle : l.peer,
                      l.media,
                      l.keyword,
                      l.status + ' ' + (l.error || ''),
                      l.clicked_at ? format(l.clicked_at) : '—',
                    ].map((v, k) => (
                      <td key={k} className="p-2">
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <h2 className="text-lg font-semibold">Direct message rules</h2>
    </div>
  );
}

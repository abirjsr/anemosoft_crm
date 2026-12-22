'use client';
import './marketing.css';
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  CalendarDays,
  Send,
  Radio,
  MessagesSquare,
  ChartNoAxesCombined,
  RefreshCw,
  Images,
  LayoutGrid,
  Workflow,
  Plug,
} from 'lucide-react';
import { toast } from 'sonner';
import { Ads, type Report } from './ads';
import { CalendarView, Composer } from './publishing';
import { Inbox } from './inbox';
import { CommentRules } from './comment-rules';
import { type Data, type Post, type Asset, api, Panel, format } from './shared';
const tabs = {
  Overview: LayoutGrid,
  Integrations: Plug,
  'Social calendar': CalendarDays,
  'Post composer': Send,
  'Media library': Images,
  'Social inbox': MessagesSquare,
  'Automation rules': Workflow,
  'Ads manager': Radio,
  'Campaign analytics': ChartNoAxesCombined,
};
const modules = {
  facebook: 'Facebook Pages',
  instagram: 'Instagram accounts',
  facebook_comments: 'Facebook Messenger + Comments',
  messenger_dm: 'Messenger only',
  instagram_dm: 'Instagram DMs',
  instagram_comments: 'Instagram comments + DM',
  businesses: 'Business managers',
  ads_read: 'Ad reporting',
  ads_manage: 'Ad management',
};
function Connections({
  data,
  reload,
  initial,
}: {
  data: Data;
  reload: () => void;
  initial: string;
}) {
  const [mod, set] = useState(initial);
  const [options, show] = useState<Asset[]>([]);
  const [selected, pick] = useState<string[]>([]);
  function choose(value: string) {
    set(value);
    show([]);
    pick([]);
  }
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="Connect Meta assets">
        <button
          type="button"
          aria-pressed={mod === 'facebook_comments'}
          className={mod === 'facebook_comments' ? 'primary' : ''}
          onClick={() => choose('facebook_comments')}
        >
          <MessagesSquare size={16} /> Facebook Messenger + Comments
        </button>
        <button
          type="button"
          aria-pressed={mod === 'instagram_comments'}
          className={mod === 'instagram_comments' ? 'primary' : ''}
          onClick={() => choose('instagram_comments')}
        >
          <Workflow size={16} /> Instagram comments + DM
        </button>
        <select
          aria-label="Meta integration"
          value={mod}
          onChange={(e) => choose(e.target.value)}
        >
          {Object.entries(modules).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {mod === 'facebook_comments' || mod === 'messenger_dm' ? (
          <p>
            Authorize and connect the correct Facebook Page by ID. In Meta
            Webhooks choose Page and subscribe to{' '}
            {mod === 'facebook_comments' ? 'messages and feed' : 'messages'}.
            New replies appear in Social inbox. Comment rules start paused.
          </p>
        ) : mod === 'instagram_comments' ? (
          <p>
            Authorize comments, then choose List assets and connect your
            Instagram profile. Subscribe to comments in Meta Webhooks before
            enabling a rule in Automation rules.
          </p>
        ) : (
          <p>
            Authorize each feature separately. After returning, list and select
            the assets to use. Reconnect after expiry.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            className="primary"
            onClick={() =>
              api('authorize', { module: mod }).then((r) =>
                location.assign(r.url)
              )
            }
          >
            Authorize
          </button>
          <button
            onClick={() =>
              api('discover', { module: mod }).then((r) => {
                show(r);
                pick([]);
                if (!r.length) toast.info('No eligible assets');
              })
            }
          >
            List assets
          </button>
        </div>
        {options.map((o) => (
          <label key={o.remote}>
            {mod !== 'businesses' && (
              <input
                type="checkbox"
                checked={selected.includes(o.remote)}
                onChange={(e) =>
                  pick(
                    e.target.checked
                      ? [...selected, o.remote]
                      : selected.filter((i) => i !== o.remote)
                  )
                }
              />
            )}{' '}
            {o.name} · {o.remote}
          </label>
        ))}
        {!!selected.length && (
          <button
            className="primary"
            onClick={() =>
              api('connect', { module: mod, selection: selected }).then(() => {
                show([]);
                pick([]);
                reload();
              })
            }
          >
            Connect selected
          </button>
        )}
        {data.connections.map((c) => (
          <p key={c.module}>
            {c.module} · expires {format(c.expires_at)}
          </p>
        ))}
      </Panel>
      <Panel title="Account health">
        {!data.assets.length && <p>No accounts connected yet.</p>}
        {data.assets.map((a) => {
          const permissions = data.permissions.filter((p) => p.asset === a.id);
          return (
            <div key={a.id} className="space-y-2 border-b pb-3">
              <strong>{a.name}</strong> · {a.kind} {a.remote}
              {a.info?.page && (
                <p>
                  {a.info.name} · {a.info.page}
                </p>
              )}
              {permissions.map((p) => (
                <p key={p.module}>
                  {p.module} ·{' '}
                  {Date.parse(p.expires_at) > data.now
                    ? 'Expires ' + format(p.expires_at)
                    : 'Reauthorize'}{' '}
                  <button
                    onClick={() => api('probe', { id: a.id, module: p.module })}
                  >
                    Check access
                  </button>
                </p>
              ))}
              {permissions.length ? (
                <button
                  onClick={() =>
                    confirm(
                      'Remove all local permissions for ' + a.name + '?'
                    ) && api('disconnect', { id: a.id }).then(reload)
                  }
                >
                  Disconnect
                </button>
              ) : (
                <p>Disconnected</p>
              )}
            </div>
          );
        })}
      </Panel>
    </div>
  );
}
export default function Marketing() {
  const [tab, go] = useState('Overview');
  const [initialModule, selectModule] = useState('facebook');
  const [initialPost, setInitialPost] = useState('');
  const [data, set] = useState<Data>();
  const [failure, fail] = useState('');
  const [post, edit] = useState<Post>();
  const [report, show] = useState<Report>();
  const reload = useCallback(() => {
    api('overview')
      .then((d) => {
        set(d);
        fail('');
      })
      .catch((e) => fail(e instanceof Error ? e.message : 'Please try again.'));
  }, []);
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_META_ENABLED !== 'true') return;
    const t = setTimeout(() => {
      reload();
      const params = new URLSearchParams(location.search);
      const state = params.get('oauth');
      const feature = params.get('module');
      const postCode = params.get('instagramPost');
      if (!state && postCode && /^[A-Za-z0-9_-]{5,64}$/.test(postCode)) {
        setInitialPost('https://www.instagram.com/p/' + postCode + '/');
        go('Automation rules');
      }
      if (
        state ||
        feature === 'instagram_comments' ||
        feature === 'facebook_comments' ||
        feature === 'messenger_dm'
      ) {
        if (feature && Object.hasOwn(modules, feature)) selectModule(feature);
        go('Integrations');
      }
      if (state) {
        if (state === 'connected')
          toast.success('Authorized. Select your assets.');
        else
          toast.error(
            state.startsWith('missing_') && /^missing_[a-z_,]+$/.test(state)
              ? 'Missing permissions: ' + state.slice(8)
              : state === 'session' || state === 'state'
                ? 'Login expired. Authorize again in one tab.'
                : state === 'declined'
                  ? 'Meta did not grant access. Review your selection and try again.'
                  : 'Authorization failed. Retry or share this step with support: ' +
                    (/^(code|exchange|permissions|expiry(?:-invalid|-app|-format|-past)?|storage)(-\d+)?$/.test(
                      state
                    )
                      ? state
                      : 'unknown'),
            { duration: 15000 }
          );
        history.replaceState(null, '', '/marketing');
      }
    }, 0);
    return () => clearTimeout(t);
  }, [reload]);
  if (process.env.NEXT_PUBLIC_META_ENABLED !== 'true')
    return <p>Marketing is disabled.</p>;
  if (failure)
    return (
      <div role="alert" className="bg-card space-y-3 rounded-xl border p-5">
        <h1 className="font-semibold">Could not load marketing</h1>
        <p className="text-muted-foreground text-sm">{failure}</p>
        <button
          className="bg-primary text-primary-foreground rounded-md px-4 py-2"
          onClick={() => {
            fail('');
            reload();
          }}
        >
          Retry
        </button>
      </div>
    );
  if (!data) return <p role="status">Loading marketing…</p>;
  const admin = ['owner', 'admin'].includes(data.role);
  const counts = ['queued', 'published', 'dead', 'review'].map(
    (s) => data.posts.filter((p) => p.status === s).length
  );
  const start = (p?: Post) => {
    edit(p);
    go('Post composer');
  };
  return (
    <div className="marketing mx-auto max-w-7xl space-y-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-primary text-xs font-semibold tracking-widest uppercase">
            Anemosoft / Marketing
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">{tab}</h1>
        </div>
        <div className="flex gap-2">
          <button onClick={reload}>
            <RefreshCw size={15} /> Refresh
          </button>
          {admin && (
            <button className="primary" onClick={() => start()}>
              + New post
            </button>
          )}
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto border-b pb-2">
        {Object.entries(tabs)
          .filter(
            ([k]) =>
              admin ||
              ['Overview', 'Social calendar'].includes(k) ||
              (k === 'Social inbox' && data.role === 'agent')
          )
          .map(([k, Icon]) => (
            <button
              key={k}
              className={tab === k ? 'primary' : ''}
              onClick={() => go(k)}
            >
              <Icon size={15} />
              {k}
            </button>
          ))}
      </nav>
      {tab === 'Overview' && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {['Connected assets', 'Queued', 'Published', 'Failed / review'].map(
              (k, i) => (
                <Panel key={k} title={k}>
                  <span className="text-3xl font-semibold">
                    {
                      [
                        new Set(
                          data.permissions
                            .filter((p) => Date.parse(p.expires_at) > data.now)
                            .map((p) => p.asset)
                        ).size,
                        counts[0],
                        counts[1],
                        counts[2] + counts[3],
                      ][i]
                    }
                  </span>
                </Panel>
              )
            )}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Publishing activity">
              {!data.posts.length && (
                <p>
                  Create your first post after connecting a Page or Instagram
                  profile.
                </p>
              )}
              {data.posts.slice(0, 5).map((p) => (
                <p key={p.id} className="truncate">
                  {p.status} · {format(p.due)} · {p.body || 'Media'}
                </p>
              ))}
              <button onClick={() => go('Social calendar')}>
                Open calendar
              </button>
            </Panel>
            <Panel title="Recent conversations">
              {!data.threads.length && (
                <p>No social conversations available.</p>
              )}
              {data.threads.slice(0, 5).map((t) => (
                <p key={t.id}>
                  {t.peer} · {format(t.inbound)}
                </p>
              ))}
              <Link href="/inbox">WhatsApp inbox →</Link>
            </Panel>
            <Panel title="Integration health">
              <p>
                {
                  data.permissions.filter(
                    (p) => Date.parse(p.expires_at) < data.now + 604800000
                  ).length
                }{' '}
                permissions expired or expiring within a week
              </p>
              {admin && (
                <button onClick={() => go('Integrations')}>
                  Manage connections
                </button>
              )}
            </Panel>
            <Panel title="Ad performance">
              {report ? (
                <p>
                  {
                    report.rows.filter((r) => r.effective_status === 'ACTIVE')
                      .length
                  }{' '}
                  active campaigns ·{' '}
                  {report.metrics.reduce(
                    (v, m) => v + Number(m.clicks || 0),
                    0
                  )}{' '}
                  clicks in last loaded report
                </p>
              ) : (
                <p>Load a campaign report to see performance.</p>
              )}
              {admin && (
                <button onClick={() => go('Campaign analytics')}>
                  Campaign analytics
                </button>
              )}
            </Panel>
          </div>
        </>
      )}
      {!admin && tab === 'Integrations' && (
        <p>Only workspace owners and admins can connect Meta assets.</p>
      )}
      {admin && tab === 'Integrations' && (
        <Connections data={data} reload={reload} initial={initialModule} />
      )}
      {tab === 'Social calendar' && (
        <CalendarView data={data} admin={admin} edit={start} reload={reload} />
      )}
      {['Post composer', 'Media library'].includes(tab) && (
        <Composer
          key={post?.id || tab}
          data={data}
          post={post}
          library={tab === 'Media library'}
          reload={reload}
          done={() => {
            edit(undefined);
            reload();
            go('Social calendar');
          }}
        />
      )}
      {admin && tab === 'Automation rules' && (
        <CommentRules
          initialPost={initialPost}
          data={data}
          connect={(facebook) => {
            selectModule(facebook ? 'facebook_comments' : 'instagram_comments');
            go('Integrations');
          }}
        />
      )}
      {(tab === 'Social inbox' || (tab === 'Automation rules' && admin)) && (
        <Inbox data={data} rules={tab === 'Automation rules'} reload={reload} />
      )}
      {['Ads manager', 'Campaign analytics'].includes(tab) && (
        <Ads data={data} analytics={tab === 'Campaign analytics'} show={show} />
      )}
      <footer className="text-muted-foreground flex gap-5 text-xs">
        <Link href="/dashboard">WhatsApp CRM</Link>
        <Link href="/settings">Settings</Link>
        <span>Publishing totals reflect the latest 500 records.</span>
      </footer>
    </div>
  );
}

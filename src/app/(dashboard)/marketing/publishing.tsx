import Image from 'next/image';
import { useState, useEffect } from 'react';
import {
  addDays,
  addMonths,
  startOfMonth,
  startOfWeek,
  format as dateLabel,
} from 'date-fns';
import { api, Panel, format, type Data, type Post } from './shared';
type Props = { data: Data; reload: () => void };
export function CalendarView({
  data,
  admin,
  edit,
  reload,
}: Props & { admin: boolean; edit: (p: Post) => void }) {
  const [view, set] = useState('Month'),
    [date, move] = useState(() => new Date()),
    [filter, select] = useState('');
  const first =
    view === 'Month'
      ? startOfWeek(startOfMonth(date))
      : view === 'Week'
        ? startOfWeek(date)
        : date;
  const step = (i: number) =>
    move(
      view === 'Month'
        ? addMonths(date, i)
        : addDays(date, i * (view === 'Week' ? 7 : 1))
    );
  const [day, focus] = useState('');
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => step(-1)}>←</button>
        <strong>{dateLabel(date, 'MMM d, yyyy')}</strong>
        <button onClick={() => step(1)}>→</button>
        {['Month', 'Week', 'Day'].map((v) => (
          <button
            className={view === v ? 'primary' : ''}
            key={v}
            onClick={() => set(v)}
          >
            {v}
          </button>
        ))}
        <button
          onClick={() => {
            move(new Date());
            focus('');
          }}
        >
          Today
        </button>
      </div>
      <div className="overflow-auto">
        <div className={view === 'Day' ? '' : 'grid min-w-[640px] grid-cols-7'}>
          {Array.from(
            { length: view === 'Month' ? 42 : view === 'Week' ? 7 : 1 },
            (_, i) => {
              const d = addDays(first, i),
                key = dateLabel(d, 'yyyy-MM-dd');
              return (
                <div
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') focus(key);
                  }}
                  onClick={() => focus(key)}
                  className={
                    'hover:bg-muted min-h-24 cursor-pointer border p-2 ' +
                    (day === key ? 'bg-muted' : '')
                  }
                  key={key}
                >
                  <small>{dateLabel(d, 'EEE d')}</small>
                  {data.posts
                    .filter(
                      (p) => dateLabel(new Date(p.due), 'yyyy-MM-dd') === key
                    )
                    .map((p) => (
                      <div
                        key={p.id}
                        className="bg-primary/10 text-primary mt-1 truncate rounded p-1 text-xs"
                      >
                        {dateLabel(new Date(p.due), 'HH:mm')}{' '}
                        {p.body || p.status}
                      </div>
                    ))}
                </div>
              );
            }
          )}
        </div>
      </div>
      <Panel title={'Publishing history · ' + (day || 'All dates')}>
        <div className="flex gap-2">
          <select value={filter} onChange={(e) => select(e.target.value)}>
            <option value="">All states</option>
            {[
              'draft',
              'queued',
              'running',
              'published',
              'dead',
              'review',
              'cancelled',
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button onClick={() => focus('')}>All dates</button>
        </div>
        {!data.posts.length && <p>No posts yet.</p>}
        {data.posts
          .filter(
            (p) =>
              (!day || dateLabel(new Date(p.due), 'yyyy-MM-dd') === day) &&
              (!filter || filter === p.status)
          )
          .map((p) => (
            <div className="w-full space-y-2 border-t py-3" key={p.id}>
              <strong>
                {data.assets.find((a) => a.id === p.asset)?.name} ·{' '}
                {data.assets.find((a) => a.id === p.asset)?.remote} · {p.status}
              </strong>{' '}
              · {format(p.due)} · {p.attempts} attempts
              <p className="break-words">
                {p.body || 'Media'} {p.link}
              </p>
              <p className="text-destructive">{p.error}</p>
              {admin &&
                ['queued', 'draft', 'dead', 'review'].includes(p.status) && (
                  <div className="flex gap-2">
                    {['dead', 'review'].includes(p.status) ? (
                      <button
                        onClick={() =>
                          confirm(
                            'Check Meta first. Retrying could duplicate a published post. Continue?'
                          ) && api('retry', { id: p.id }).then(reload)
                        }
                      >
                        Retry
                      </button>
                    ) : (
                      <button onClick={() => edit(p)}>Edit</button>
                    )}
                    <button
                      onClick={() => api('cancel', { id: p.id }).then(reload)}
                    >
                      Cancel
                    </button>
                  </div>
                )}
            </div>
          ))}
      </Panel>
    </>
  );
}
export function Composer({
  data,
  post,
  library,
  reload,
  done,
}: Props & { post?: Post; library: boolean; done: () => void }) {
  const [body, write] = useState(post?.body || ''),
    [link, url] = useState(post?.link || ''),
    [targets, set] = useState<string[]>(post ? [post.asset] : []),
    [media, pick] = useState<string[]>(post?.media || []);
  const [uploads, add] = useState<Data['library']>([]);
  const [uploading, uploadingNow] = useState(false);
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [result, show] = useState<{
    keys: string[];
    attempt: number;
    items: { url: string; video: boolean }[] | null;
  }>();
  const preview =
    result?.keys === media && result.attempt === attempt
      ? result.items
      : undefined;
  useEffect(() => {
    if (!media.length) return;
    let active = true;
    api('preview', { media })
      .then((items) => {
        if (active) show({ keys: media, attempt, items });
      })
      .catch(() => {
        if (active) show({ keys: media, attempt, items: null });
      });
    return () => {
      active = false;
    };
  }, [media, attempt]);
  const [request] = useState(() => crypto.randomUUID()),
    [busy, lock] = useState(false);
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [zone, timezone] = useState(local),
    [when, date] = useState(
      post ? dateLabel(new Date(post.due), "yyyy-MM-dd'T'HH:mm") : ''
    );
  async function submit(mode: string) {
    if (
      mode !== 'Draft' &&
      !confirm(
        [
          mode === 'Schedule'
            ? 'Schedule for ' + when.replace('T', ' ') + ' ' + zone + '?'
            : 'Queue for publishing now?',
          ...selected.map((a) => a.name + ' · ' + a.kind + ' ' + a.remote),
          media.length + ' media attached',
        ].join('\n')
      )
    )
      return;
    lock(true);
    try {
      const due =
        mode === 'Schedule'
          ? new Date(when + (zone === 'UTC' ? 'Z' : '')).toISOString()
          : new Date().toISOString();
      await api('save', {
        id: post?.id,
        request,
        targets,
        body,
        link,
        media,
        due,
        zone,
        draft: mode === 'Draft',
      });
      done();
    } finally {
      lock(false);
    }
  }
  const assets = data.assets.filter((a) =>
    data.permissions.some(
      (p) => p.asset === a.id && ['facebook', 'instagram'].includes(p.module)
    )
  );
  const selected = assets.filter((a) => targets.includes(a.id));
  const facebook = selected.some((a) => a.kind === 'page');
  const invalid = facebook && (media.length > 1 || (!!link && !!media.length));
  const toggle = (l: string[], k: string) =>
    l.includes(k) ? l.filter((x) => x !== k) : [...l, k];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        {!library && (
          <Panel title="Destinations">
            {!assets.length && (
              <p>Connect a publishing account in Integrations.</p>
            )}
            {assets.map((a) => (
              <label key={a.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!!post || busy || uploading}
                  checked={targets.includes(a.id)}
                  onChange={() => set(toggle(targets, a.id))}
                />{' '}
                {a.kind === 'page' && (
                  <Image
                    unoptimized
                    width={36}
                    height={36}
                    alt=""
                    className="rounded-full"
                    src={'/api/meta/picture?id=' + encodeURIComponent(a.id)}
                    onError={(e) => {
                      e.currentTarget.hidden = true;
                    }}
                  />
                )}
                <span>
                  {a.name}
                  <small className="block">
                    {a.kind === 'page' ? 'Facebook Page' : 'Instagram'} ·{' '}
                    {a.remote}
                  </small>
                </span>
              </label>
            ))}
            <textarea
              rows={5}
              maxLength={2200}
              placeholder="Write your post…"
              value={body}
              onChange={(e) => write(e.target.value)}
            />
            <input
              placeholder="Facebook link · https://"
              value={link}
              onChange={(e) => url(e.target.value)}
            />
          </Panel>
        )}
        <Panel title="Media library">
          <p>
            JPEG or MP4 up to 4 MB. Choose one for Facebook or up to ten for
            Instagram. A single Instagram video becomes a Reel.
          </p>
          <input
            type="file"
            accept="image/jpeg,video/mp4"
            disabled={busy || uploading || media.length >= 10}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) {
                if (
                  facebook &&
                  media.length &&
                  !confirm(
                    'Replace the current media selection with this file?'
                  )
                )
                  return;
                const f = new FormData();
                f.set('file', file);
                uploadingNow(true);
                try {
                  const item = await api('upload', f);
                  if (!item.id) throw Error();
                  add((old) => [item, ...old]);
                  pick((old) => (facebook ? [item.id] : [...old, item.id]));
                  fail(false);
                  reload();
                } catch {
                  fail(true);
                } finally {
                  uploadingNow(false);
                }
              }
            }}
          />
          <p role="status">
            {uploading ? 'Uploading…' : media.length + ' selected'}
          </p>
          {failed && (
            <div role="alert">
              Upload failed. Retry or{' '}
              <button onClick={() => fail(false)}>
                Continue without this file
              </button>
            </div>
          )}
          {[
            ...uploads,
            ...data.library.filter((m) => !uploads.some((u) => u.id === m.id)),
          ].map((m) => (
            <label key={m.id}>
              <input
                type="checkbox"
                checked={media.includes(m.id)}
                disabled={
                  busy ||
                  uploading ||
                  (!media.includes(m.id) && media.length >= 10)
                }
                onChange={() => {
                  pick(toggle(media, m.id));
                }}
              />{' '}
              {m.name}
            </label>
          ))}
          {invalid && (
            <p role="alert">
              Choose one Facebook attachment. With a photo or video, put the URL
              in the post text and clear the link field.
            </p>
          )}
        </Panel>
      </div>
      <div className="space-y-4">
        <Panel title="Preview">
          {selected.map((a) => (
            <small key={a.id}>
              {a.name} · {a.remote}
            </small>
          ))}
          <p className="whitespace-pre-wrap">
            {body || 'Your content will appear here.'}
          </p>
          <p>{link}</p>
          {!!media.length &&
            !preview &&
            (preview === null ? (
              <button onClick={() => retry(attempt + 1)}>Retry preview</button>
            ) : (
              <p>Loading preview…</p>
            ))}
          {preview?.map((m) =>
            m.video ? (
              <video key={m.url} controls src={m.url} />
            ) : (
              <Image
                unoptimized
                width={640}
                height={640}
                className="h-auto w-full"
                key={m.url}
                alt="Selected media"
                src={m.url}
              />
            )
          )}
        </Panel>
        {!library && (
          <Panel title="Delivery">
            <input
              type="datetime-local"
              value={when}
              onChange={(e) => date(e.target.value)}
            />
            <select value={zone} onChange={(e) => timezone(e.target.value)}>
              {[...new Set([local, 'UTC'])].map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
            <div className="flex flex-wrap gap-2">
              {['Draft', 'Schedule', 'Publish now'].map((m) => (
                <button
                  className={m === 'Schedule' ? 'primary' : ''}
                  key={m}
                  disabled={
                    busy ||
                    uploading ||
                    failed ||
                    invalid ||
                    (!!media.length && !preview) ||
                    !targets.length ||
                    (!body.trim() && !link.trim() && !media.length) ||
                    (m === 'Schedule' && !when)
                  }
                  onClick={() => submit(m)}
                >
                  {m}
                </button>
              ))}
            </div>
            <p>Publish now queues delivery for the next worker run.</p>
          </Panel>
        )}
      </div>
    </div>
  );
}

import { useState } from 'react';
import { api, Panel, format, type Data } from './shared';
export function Inbox({
  data,
  rules,
  reload,
}: {
  data: Data;
  rules: boolean;
  reload: () => void;
}) {
  const [id, set] = useState(''),
    [body, write] = useState(''),
    [messages, list] = useState<
      { id: string; direction: string; body: string }[]
    >([]);
  const [busy, lock] = useState(false);
  async function run(fn: () => Promise<void>) {
    lock(true);
    try {
      await fn();
    } finally {
      lock(false);
    }
  }
  const thread = data.threads.find((t) => t.id === id);
  const name = (k: string) => {
    const a = data.assets.find((a) => a.id === k);
    return a?.kind === 'page'
      ? 'Messenger · ' + a.name + ' · ' + a.remote
      : a?.name;
  };
  async function open(key: string) {
    const rows = await api('history', { id: key });
    set(key);
    list(rows);
    write('');
  }
  if (rules)
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="lg:col-span-2">
          <Panel title="AI auto-replies">
            <p>
              Keyword rules run first. AI uses your business instructions and
              knowledge base for other text messages. After 3 AI replies or when
              help is needed, a person takes over.
            </p>
            {data.permissions
              .filter((p) =>
                ['messenger_dm', 'instagram_dm'].includes(p.module)
              )
              .map((p) => {
                const on = !!p.ai_since;
                const expired = Date.parse(p.expires_at) <= data.now;
                return (
                  <div
                    key={p.asset}
                    className="flex w-full flex-wrap items-center justify-between gap-2 border-t pt-3"
                  >
                    <div>
                      <strong>{name(p.asset)}</strong>
                      <p>
                        {expired
                          ? 'Reconnect messaging'
                          : on
                            ? 'AI enabled'
                            : 'AI off'}
                      </p>
                    </div>
                    <button
                      className={on ? '' : 'primary'}
                      disabled={busy || (!on && expired)}
                      onClick={() => {
                        if (
                          !on &&
                          !confirm(
                            'Enable automatic replies for ' +
                              name(p.asset) +
                              '? Recent messages will be shared with your configured AI provider. Usage charges may apply.'
                          )
                        )
                          return;
                        run(async () => {
                          await api('socialAi', {
                            asset: p.asset,
                            enabled: !on,
                          });
                          reload();
                        });
                      }}
                    >
                      {on ? 'Disable AI' : 'Enable AI'}
                    </button>
                  </div>
                );
              })}
          </Panel>
        </div>
        <Panel title="Keyword response">
          <form
            className="grid w-full gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const b = Object.fromEntries(new FormData(e.currentTarget));
              const [asset, module] = String(b.target).split(':');
              api('rule', {
                ...b,
                asset,
                module,
                exact: b.exact === 'on',
              }).then(reload);
            }}
          >
            <select required name="target">
              <option value="">Select a messaging account</option>
              {data.permissions
                .filter((p) => p.module.endsWith('_dm'))
                .map((p) => (
                  <option key={p.asset} value={p.asset + ':' + p.module}>
                    {name(p.asset)}
                  </option>
                ))}
            </select>
            <input required name="keyword" placeholder="Keyword" />
            <label>
              <input type="checkbox" name="exact" /> Exact match only
            </label>
            <textarea required name="response" placeholder="Reply" />
            <button className="primary">Add rule</button>
          </form>
          <p>
            First matching rule wins. Human takeover pauses automated replies.
          </p>
        </Panel>
        <Panel title="Active rules">
          {data.rules.map((r) => (
            <div key={r.id}>
              {name(r.asset)} · {r.keyword} → {r.response}{' '}
              <button
                onClick={() => api('removeRule', { id: r.id }).then(reload)}
              >
                Remove
              </button>
            </div>
          ))}
        </Panel>
      </div>
    );
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
      <Panel title="Conversations">
        {!data.threads.length && <p>Waiting for an incoming message.</p>}
        {data.threads.map((t) => (
          <button
            className={id === t.id ? 'primary' : ''}
            key={t.id}
            disabled={busy}
            onClick={() => run(() => open(t.id))}
          >
            {name(t.asset)} · {t.peer}
            {t.human ? ' · Human takeover' : ''}
          </button>
        ))}
      </Panel>
      <Panel title="Message history">
        {thread ? (
          <>
            <p>Last inbound · {format(thread.inbound)}</p>
            <p>
              AI replies reserved · {thread.ai_count ?? 0}/3{' '}
              {thread.human ? ' · Human takeover' : ''}
            </p>
            <button
              onClick={() =>
                api('takeover', { id, human: !thread.human }).then(reload)
              }
            >
              {thread.human ? 'Resume automation' : 'Take over'}
            </button>
            {messages.map((m) => (
              <p
                className={
                  m.direction === 'in'
                    ? 'bg-muted rounded-lg p-3'
                    : 'bg-primary/10 self-end rounded-lg p-3'
                }
                key={m.id}
              >
                {m.direction === 'ai' && <strong>AI · </strong>}
                {m.body}
              </p>
            ))}
            <textarea
              value={body}
              onChange={(e) => write(e.target.value)}
              placeholder="Write a reply…"
            />
            <div className="flex gap-2">
              <button
                disabled={busy}
                onClick={() =>
                  run(() => api('assist', { id }).then((r) => write(r.text)))
                }
              >
                Draft with AI
              </button>
              <button
                className="primary"
                disabled={busy || !body}
                onClick={() =>
                  run(() => api('reply', { id, body }).then(() => open(id)))
                }
              >
                Reply
              </button>
            </div>
          </>
        ) : (
          <p>Select a conversation to read recent messages.</p>
        )}
      </Panel>
    </div>
  );
}

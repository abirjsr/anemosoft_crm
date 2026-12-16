import { useState } from 'react';
import { api, Panel, type Data } from './shared';
type Row = {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  daily_budget: string;
};
export type Report = {
  rows: Row[];
  groups: Row[];
  adverts: Row[];
  metrics: Record<string, string>[];
};
const columns = [
  'campaign_name',
  'account_currency',
  'spend',
  'impressions',
  'reach',
  'clicks',
  'ctr',
  'cpc',
  'cpm',
];
export function Ads({
  data,
  analytics,
  show,
}: {
  data: Data;
  analytics: boolean;
  show: (r: Report) => void;
}) {
  const [asset, set] = useState(''),
    [report, load] = useState<Report>(),
    [mode, select] = useState('campaign'),
    [busy, lock] = useState(false);
  const [since, from] = useState(() =>
      new Date(Date.now() - 604800000).toISOString().slice(0, 10)
    ),
    [until, to] = useState(() => new Date().toISOString().slice(0, 10));
  const accounts = data.assets.filter((a) => a.kind === 'ads');
  const account = accounts.find((a) => a.id === asset);
  async function run(action: string, params: object = {}) {
    lock(true);
    try {
      if (action !== 'report') await api(action, { asset, ...params });
      const r = await api('report', { asset, since, until });
      load(r);
      show(r);
    } finally {
      lock(false);
    }
  }
  function modify(level: string, r: Row, action: string) {
    const status = r.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    const name =
      action === 'rename' ? prompt('Campaign name', r.name) : undefined;
    const budget =
      action === 'budget'
        ? Number(prompt('New daily budget in minor units', r.daily_budget))
        : undefined;
    if ((action === 'rename' && !name) || (action === 'budget' && !budget))
      return;
    if (
      !confirm(
        [
          account?.name,
          r.name,
          r.id,
          action === 'rename'
            ? name
            : action === 'budget'
              ? 'Daily budget ' + budget + ' minor units'
              : status === 'ACTIVE'
                ? 'Activate on Meta. This can spend real money at current budgets.'
                : 'Pause delivery',
        ].join(' · ')
      )
    )
      return;
    run(action, { level, remote: r.id, status, name, budget, confirm: true });
  }
  return (
    <>
      <Panel title="Ad account">
        <p>
          Connect ad reporting first. Changes also require ad management access.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            disabled={busy}
            value={asset}
            onChange={(e) => {
              set(e.target.value);
              load(undefined);
            }}
          >
            <option value="">Select account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.info.currency}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={since}
            onChange={(e) => from(e.target.value)}
          />
          <input
            type="date"
            value={until}
            onChange={(e) => to(e.target.value)}
          />
          <button disabled={!asset || busy} onClick={() => run('report')}>
            {busy ? 'Working…' : 'Load report'}
          </button>
        </div>
      </Panel>
      {report && (
        <Panel title="Campaign performance">
          <div className="w-full overflow-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  {columns.map((k) => (
                    <th key={k} className="p-2 capitalize">
                      {k.replace('_', ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.metrics.map((m) => (
                  <tr key={m.campaign_id}>
                    {columns.map((k) => (
                      <td className="border-t p-2" key={k}>
                        {m[k] ?? '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!report.metrics.length && <p>No delivery in this period.</p>}
          </div>
        </Panel>
      )}
      {report && !analytics && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title="Create paused items">
            <div className="flex gap-2">
              {['campaign', 'set', 'ad'].map((m) => (
                <button
                  className={mode === m ? 'primary' : ''}
                  key={m}
                  onClick={() => select(m)}
                >
                  {m === 'set' ? 'Ad set' : m}
                </button>
              ))}
            </div>
            <form
              key={mode + asset}
              className="grid w-full gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const b = Object.fromEntries(new FormData(e.currentTarget));
                if (mode === 'set') {
                  if (
                    !confirm(
                      'Confirm daily budget of ' +
                        b.budget +
                        ' minor units for ' +
                        account?.name +
                        '?'
                    )
                  )
                    return;
                  run(mode, {
                    ...b,
                    budget: Number(b.budget),
                    confirm: true,
                    start: new Date(String(b.start)).toISOString(),
                    end: new Date(String(b.end)).toISOString(),
                  });
                } else run(mode, b);
              }}
            >
              <input required placeholder="Name" name="name" />
              {mode === 'campaign' ? (
                <>
                  <select name="objective">
                    <option value="OUTCOME_TRAFFIC">Traffic</option>
                    <option value="OUTCOME_AWARENESS">Awareness</option>
                  </select>
                  <label>
                    <input required type="checkbox" /> No special ad category
                    applies
                  </label>
                </>
              ) : (
                <select required name="parent">
                  <option value="">
                    Select {mode === 'set' ? 'campaign' : 'ad set'}
                  </option>
                  {(mode === 'set' ? report.rows : report.groups).map((r) => (
                    <option value={r.id} key={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
              {mode === 'set' && (
                <>
                  <input
                    required
                    name="budget"
                    type="number"
                    min="1"
                    placeholder="Daily budget in minor units"
                  />
                  <input
                    name="country"
                    required
                    placeholder="Country code, e.g. BD"
                    pattern="[A-Z]{2}"
                  />
                  <select name="placement">
                    <option value="both">Both platforms</option>
                    <option value="facebook">Facebook</option>
                    <option value="instagram">Instagram</option>
                  </select>
                  <label>
                    Start <input name="start" type="datetime-local" required />
                  </label>
                  <label>
                    End <input name="end" type="datetime-local" required />
                  </label>
                </>
              )}
              {mode === 'ad' && (
                <>
                  <select required name="page">
                    <option value="">Page</option>
                    {data.assets
                      .filter((a) => a.kind === 'page')
                      .map((a) => (
                        <option value={a.id} key={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                  <select name="instagram">
                    <option value="">Optional linked Instagram profile</option>
                    {data.assets
                      .filter((a) => a.kind === 'instagram')
                      .map((a) => (
                        <option value={a.id} key={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                  <select required name="image">
                    <option value="">Select JPEG creative</option>
                    {data.library
                      .filter((m) => m.mime === 'image/jpeg')
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                  </select>
                  <textarea name="body" required placeholder="Ad text" />
                  <input
                    name="link"
                    required
                    type="url"
                    placeholder="HTTPS destination"
                  />
                </>
              )}
              <button disabled={busy} className="primary">
                Create paused
              </button>
            </form>
          </Panel>
          <div className="space-y-4">
            {(['campaign', 'set', 'ad'] as const).map((level) => (
              <Panel
                key={level}
                title={
                  level === 'campaign'
                    ? 'Campaigns'
                    : level === 'set'
                      ? 'Ad sets'
                      : 'Advertisements'
                }
              >
                {(level === 'campaign'
                  ? report.rows
                  : level === 'set'
                    ? report.groups
                    : report.adverts
                ).map((r) => (
                  <div key={r.id} className="space-y-2">
                    <strong>{r.name}</strong> · {r.status}{' '}
                    {r.daily_budget && ' · daily ' + r.daily_budget}
                    <div className="flex gap-2">
                      <button
                        disabled={busy}
                        onClick={() => modify(level, r, 'status')}
                      >
                        {r.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                      </button>
                      {level === 'campaign' && (
                        <button
                          disabled={busy}
                          onClick={() => modify(level, r, 'rename')}
                        >
                          Rename
                        </button>
                      )}
                      {level === 'set' && Number(r.daily_budget) > 0 && (
                        <button
                          disabled={busy}
                          onClick={() => modify(level, r, 'budget')}
                        >
                          Budget
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </Panel>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

type GraphRow = {
  message?: string;
  created_time?: string;
  permalink_url?: string;
  timestamp?: string;
  caption?: string;
  permalink?: string;
  media_product_type?: string;
  subscribed_fields?: string[];
  id: string;
  name: string;
  account_id: string;
  account_status: number;
  currency: string;
  spend_cap: string;
  amount_spent: string;
  access_token: string;
  instagram_business_account: {
    id: string;
    username: string;
    name: string;
    profile_picture_url: string;
  };
  tasks: string[];
  status: string;
  permission: string;
  objective: string;
  daily_budget: string;
};
type GraphResponse = {
  permalink?: string;
  picture?: { data?: { url?: string } };
  data: GraphRow[];
  paging?: { next?: string; cursors?: { after: string } };
  id: string;
  access_token: string;
  expires_in: number;
  message_id: string;
  status_code: string;
  success: boolean;
};
import { supabaseAdmin } from '@/lib/ai/admin-client';
import { marketingRelease } from './release';
import { decrypt } from '@/lib/whatsapp/encryption';
export const db = supabaseAdmin;
export class Problem extends Error {}
export function check(
  value: unknown,
  message = 'Invalid request'
): asserts value {
  if (!value) throw new Problem(message);
}
export function env(name: string) {
  const v = process.env[name];
  check(v, 'Missing ' + name);
  return v;
}
export function version() {
  const v =
    process.env.META_SOCIAL_VERSION?.trim() ??
    marketingRelease(process.env).defaultVersion;
  check(v, 'Missing META_SOCIAL_VERSION');
  check(/^v\d+\.0$/.test(v));
  return v;
}
export function id(v: unknown) {
  check(typeof v === 'string' && /^\d{1,32}$/.test(v));
  return v;
}
export function uuid(v: unknown) {
  check(
    typeof v === 'string' &&
      /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)
  );
  return v;
}
export function str(v: unknown, max = 2000) {
  check(typeof v === 'string' && v.trim() && v.length <= max);
  return v.trim();
}
export function link(v: unknown) {
  const u = new URL(str(v));
  check(u.protocol === 'https:' && !u.username && !u.password);
  return u.href;
}
export class GraphError extends Problem {
  constructor(
    public code: number,
    public retry = false
  ) {
    super(
      code === 190
        ? 'Reconnect Meta account'
        : 'Meta request failed (' + code + ')'
    );
  }
}
export async function graph(
  path: string,
  token: string,
  params: Record<string, string> = {},
  write = false,
  round = 0
): Promise<GraphResponse> {
  check(/^[\w/]+$/.test(path));
  const body = new URLSearchParams(params);
  const url = 'https://graph.facebook.com/' + version() + '/' + path;
  const res = await fetch(write ? url : url + '?' + body, {
    method: write ? 'POST' : 'GET',
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    body: write ? body : undefined,
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
    redirect: 'error',
  });
  const data = await res.json();
  if (!res.ok || data.error) {
    const code = Number(data.error?.code || res.status);
    const retry =
      [4, 17, 32, 613, 80004, 429].includes(code) || res.status === 429;
    console.warn({ service: 'meta', status: res.status, code });
    if (!write && round < 2 && (retry || res.status >= 500)) {
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** round));
      return graph(path, token, params, false, round + 1);
    }
    throw new GraphError(code, retry);
  }
  return data;
}
export async function list(
  path: string,
  token: string,
  fields: string,
  extra: Record<string, string> = {}
) {
  const rows: GraphRow[] = [];
  let after = '';
  for (let i = 0; i < 50; i++) {
    const r = await graph(path, token, {
      fields,
      limit: '100',
      ...extra,
      ...(after ? { after } : {}),
    });
    rows.push(...r.data);
    if (!r.paging?.next) return rows;
    after = str(r.paging.cursors?.after, 8192);
  }
  throw new Problem('Too many results. Narrow your selection.');
}
export function unwrap<T>({ data, error }: { data: T; error: unknown }) {
  if (error) throw new Error('Storage operation failed');
  return data as NonNullable<T>;
}
export function scoped(account: string, table: string, fields = '*') {
  return db()
    .from(table)
    .select(fields as '*')
    .eq('account_id', uuid(account));
}
export async function asset(account: string, key: string, mod: string) {
  const a = unwrap(
    await scoped(account, 'meta_assets').eq('id', uuid(key)).single()
  );
  const p = unwrap(
    await scoped(account, 'meta_asset_permissions')
      .eq('asset', key)
      .eq('module', mod)
      .maybeSingle()
  );
  check(p && Date.parse(p.expires_at) > Date.now(), 'Reconnect for ' + mod);
  return { ...a, token: decrypt(p.token) };
}
export async function audit(
  account: string,
  actor: string | null,
  action: string,
  target?: string
) {
  unwrap(
    await db()
      .from('integration_audit_logs')
      .insert({ account_id: account, actor, action, target })
  );
}

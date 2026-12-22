import { randomBytes, createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { marketingRelease } from './release';
import { encrypt, decrypt } from '@/lib/whatsapp/encryption';
import {
  check,
  env,
  version,
  graph,
  db,
  scoped,
  unwrap,
  list,
  id,
  str,
  uuid,
  asset,
  audit,
  GraphError,
  Problem,
} from './core';
export const scopes: Record<string, string> = {
  facebook_comments:
    'pages_show_list,pages_manage_metadata,pages_messaging,pages_read_engagement,pages_read_user_content,pages_manage_engagement',
  instagram_comments:
    'pages_show_list,pages_manage_metadata,pages_read_engagement,instagram_basic,instagram_manage_comments,instagram_manage_messages',
  messenger_dm: 'pages_show_list,pages_manage_metadata,pages_messaging',
  instagram_dm:
    'pages_show_list,pages_manage_metadata,pages_read_engagement,instagram_basic,instagram_manage_messages',
  instagram:
    'pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish',
  ads_read: 'ads_read',
  ads_manage: 'ads_management',
  businesses: 'business_management',
  facebook: 'pages_show_list,pages_read_engagement,pages_manage_posts',
};
export function scope(m: string) {
  check(Object.hasOwn(scopes, m));
  return scopes[m];
}
// Keep the state cookie, OAuth redirect and UI on the same trusted host.
// A Git branch alias can differ from the configured deployment origin.
export function origin(request: Request) {
  const target = new URL(request.url).origin;
  if (process.env.VERCEL_ENV === 'preview') {
    const hosts = [process.env.VERCEL_BRANCH_URL, process.env.VERCEL_URL];
    if (hosts.some((host) => host && target === 'https://' + host))
      return target;
  }
  const base =
    process.env.META_SOCIAL_ORIGIN?.trim() ??
    marketingRelease(process.env).defaultOrigin;
  check(base, 'Missing META_SOCIAL_ORIGIN');
  const configured = new URL(base).origin;
  check(target === configured, 'Open Marketing on the configured CRM domain.');
  return configured;
}
export function digest(s: string) {
  return createHash('sha256').update(s).digest('hex');
}
// Use the same client ID for the dialog and the server-side code exchange.
function clientId() {
  const value =
    process.env.META_APP_ID?.trim() || marketingRelease(process.env).appId;
  check(value, 'Missing META_APP_ID');
  return id(value);
}
export function authorizationUrl(module: string, base: string, state: string) {
  const requested = scope(module);
  const q = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: base + '/api/meta/callback',
    state,
    response_type: 'code',
  });
  const config =
    module === 'facebook'
      ? (process.env.META_FACEBOOK_CONFIG_ID?.trim() ??
        marketingRelease(process.env).facebookConfigId)
      : undefined;
  if (config) {
    q.set('config_id', id(config));
  } else {
    q.set('scope', requested);
    q.set('auth_type', 'rerequest');
  }
  return 'https://www.facebook.com/' + version() + '/dialog/oauth?' + q;
}
export async function start(
  account: string,
  actor: string,
  module: string,
  base: string
) {
  const state = randomBytes(32).toString('hex');
  const url = authorizationUrl(module, base, state);
  unwrap(
    await db()
      .from('meta_states')
      .insert({ account_id: account, actor, module, nonce: digest(state) })
  );
  (await cookies()).set('meta_nonce', state, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: 600,
    path: '/api/meta/callback',
  });
  return { url };
}
export function validateState(state: string | null, cookie?: string) {
  check(
    state && state === cookie && /^[a-f0-9]{64}$/.test(state),
    'Invalid OAuth state'
  );
  return digest(state);
}
class ExpiryError extends Error {}

export async function verifiedExpiry(
  token: string,
  seconds: number | undefined,
  client: { client_id: string; client_secret: string }
) {
  const now = Date.now();
  if (
    Number.isSafeInteger(Number(seconds)) &&
    Number(seconds) > 0 &&
    Number(seconds) <= 86400 * 365
  )
    return new Date(now + Number(seconds) * 1000).toISOString();
  const response = await graph(
    'debug_token',
    client.client_id + '|' + client.client_secret,
    { input_token: token }
  );
  const info = response.data as unknown as {
    is_valid: boolean;
    app_id: string;
    expires_at?: number;
    data_access_expires_at?: number;
  };
  if (info?.is_valid !== true) throw new ExpiryError('expiry-invalid');
  if (String(info.app_id) !== client.client_id)
    throw new ExpiryError('expiry-app');
  // A valid token can lack a fixed expiry. Respect both Meta deadlines
  // independently and limit local access if neither is supplied.
  const deadlines: number[] = [];
  for (const value of [info.expires_at, info.data_access_expires_at]) {
    if (value == null || value === 0 || String(value) === '0') continue;
    const ms = Number(value) * 1000;
    if (
      !/^\d+$/.test(String(value)) ||
      !Number.isSafeInteger(ms) ||
      ms > 8640000000000000
    )
      throw new ExpiryError('expiry-format');
    if (ms <= now) throw new ExpiryError('expiry-past');
    deadlines.push(ms);
  }
  const end = deadlines.length ? Math.min(...deadlines) : now + 86400000;
  return new Date(end).toISOString();
}
export async function finish(
  account: string,
  actor: string,
  q: URLSearchParams,
  base: string
) {
  const jar = await cookies();
  const nonce = validateState(q.get('state'), jar.get('meta_nonce')?.value);
  const { module } = unwrap(
    await db()
      .from('meta_states')
      .delete()
      .eq('account_id', account)
      .eq('actor', actor)
      .eq('nonce', nonce)
      .gt('created_at', new Date(Date.now() - 600000).toISOString())
      .select('module')
      .single()
  );
  jar.set('meta_nonce', '', { maxAge: 0, path: '/api/meta/callback' });
  let stage = 'code';
  try {
    if (q.has('error')) stage = 'declined';
    check(!q.has('error') && q.has('code'));
    const client = {
      client_id: clientId(),
      client_secret: env('META_APP_SECRET').split(',')[0].trim(),
    };
    const short = await graph(
      'oauth/access_token',
      '',
      {
        ...client,
        redirect_uri: base + '/api/meta/callback',
        code: str(q.get('code'), 8192),
      },
      true
    );
    stage = 'exchange';
    const long = await graph(
      'oauth/access_token',
      '',
      {
        ...client,
        grant_type: 'fb_exchange_token',
        fb_exchange_token: str(short.access_token, 8192),
      },
      true
    );
    const token = str(long.access_token, 8192);
    stage = 'permissions';
    const grants = await list('me/permissions', token, 'permission,status');
    const missing = scope(module)
      .split(',')
      .filter(
        (p) => !grants.some((g) => g.permission === p && g.status === 'granted')
      );
    if (missing.length) {
      stage = 'missing_' + missing.join(',');
      check(false);
    }
    stage = 'expiry';
    const expires_at = await verifiedExpiry(token, long.expires_in, client);
    stage = 'storage';
    unwrap(
      await db()
        .from('meta_connections')
        .upsert(
          {
            account_id: account,
            actor,
            module,
            token: encrypt(token),
            expires_at,
          },
          { onConflict: 'account_id,module' }
        )
    );
  } catch (error) {
    if (error instanceof ExpiryError) stage = error.message;
    const reason =
      stage +
      (error instanceof GraphError && Number.isInteger(error.code)
        ? '-' + error.code
        : '');
    await audit(account, actor, 'oauth_failed', module + ':' + reason).catch(
      () => {}
    );
    return { module, status: reason };
  }
  await audit(account, actor, 'authorized', module);
  return { module, status: 'connected' };
}
// Instagram messages are selected on the Instagram webhook object.
// The linked Page only needs an app subscription. Page "messages" would
// request Messenger access (pages_messaging) outside the Instagram grant.
export async function enableInstagramPage(page: string, token: string) {
  return subscribePage(page, token, []);
}
export async function subscribePage(
  page: string,
  token: string,
  required: string[]
) {
  const path = id(page) + '/subscribed_apps';
  const app = clientId();
  let step = 'read';
  const fields = new Set(required);
  try {
    let after = '';
    for (let i = 0; i < 50; i++) {
      const result = await graph(path, token, after ? { after } : {});
      const current = result.data.find((row) => String(row.id) === app);
      if (current?.subscribed_fields?.length) {
        if (
          required.every((field) => current.subscribed_fields!.includes(field))
        )
          return;
        for (const field of current.subscribed_fields) fields.add(field);
        break;
      }
      if (current && !Array.isArray(current.subscribed_fields))
        throw new Problem(
          'Page subscription fields unavailable. Check Meta app access.'
        );
      if (current || !result.paging?.next) break;
      check(i < 49, 'Too many Page subscriptions');
      after = str(result.paging.cursors?.after, 8192);
    }
    step = 'enable';
    const result = await graph(
      path,
      token,
      { subscribed_fields: fields.size ? [...fields].join(',') : 'feed' },
      true
    );
    check(
      result.success === true,
      'Meta did not confirm the linked Page subscription.'
    );
  } catch (error) {
    if (error instanceof GraphError) {
      throw new Problem(
        'Could not ' +
          step +
          ' linked Page subscription (Meta ' +
          error.code +
          '). Check pages_manage_metadata, Page access and the selected messaging permissions.'
      );
    }
    throw error;
  }
}
export async function discover(
  account: string,
  actor: string,
  module: string,
  selection?: string[]
) {
  scope(module);
  const c = unwrap(
    await scoped(account, 'meta_connections')
      .eq('actor', actor)
      .eq('module', module)
      .maybeSingle()
  );
  check(
    c && Date.parse(c.expires_at) > Date.now(),
    'Authorize this module first'
  );
  const user = decrypt(c.token);
  const options = await choices(module, user);
  if (!selection)
    return options.map(({ kind, remote, name, info }) => ({
      kind,
      remote,
      name,
      info,
    }));
  check(
    Array.isArray(selection) && selection.length > 0 && selection.length <= 20
  );
  for (const key of selection) {
    const a = options.find((x) => x.remote === id(key));
    check(a && a.token, 'Unavailable account');
    const { token, ...fields } = a;
    if (module === 'facebook_comments' || module === 'messenger_dm') {
      check(a.kind === 'page');
      await subscribePage(
        a.remote,
        token,
        module === 'facebook_comments' ? ['messages', 'feed'] : ['messages']
      );
    }
    if (module === 'instagram_dm' || module === 'instagram_comments')
      await enableInstagramPage(id(a.parent), token);
    const row = unwrap(
      await db()
        .from('meta_assets')
        .upsert(
          { ...fields, account_id: account },
          { onConflict: 'account_id,kind,remote' }
        )
        .select('id')
        .single()
    );
    const grants =
      module === 'facebook_comments' ? [module, 'messenger_dm'] : [module];
    unwrap(
      await db()
        .from('meta_asset_permissions')
        .upsert(
          grants.map((grant) => ({
            account_id: account,
            asset: row.id,
            module: grant,
            token: encrypt(token),
            expires_at: c.expires_at,
          })),
          { onConflict: 'account_id,asset,module' }
        )
    );
  }
  return { connected: selection.length };
}
export async function disconnect(account: string, key: string) {
  unwrap(
    await db()
      .from('meta_asset_permissions')
      .delete()
      .eq('account_id', account)
      .eq('asset', uuid(key))
  );
}
export async function choices(module: string, user: string) {
  if (module === 'businesses') {
    const rows = await list('me/businesses', user, 'id,name');
    return rows.map((r) => ({
      kind: 'business',
      remote: id(r.id),
      name: String(r.name),
      info: {},
      parent: null,
      token: '',
    }));
  }
  if (module.startsWith('ads_')) {
    const rows = await list(
      'me/adaccounts',
      user,
      'account_id,name,currency,account_status,spend_cap,amount_spent'
    );
    return rows
      .filter((r) => r.account_status === 1)
      .map((r) => ({
        kind: 'ads',
        remote: id(r.account_id),
        name: String(r.name),
        info: { currency: r.currency, cap: r.spend_cap, spent: r.amount_spent },
        parent: null,
        token: user,
      }));
  }
  if (module.startsWith('instagram')) {
    const linked = await list(
      'me/accounts',
      user,
      'id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}'
    );
    return linked
      .filter((p) => p.instagram_business_account)
      .map((p) => {
        const ig = p.instagram_business_account;
        return {
          kind: 'instagram',
          remote: id(ig.id),
          parent: id(p.id),
          name: '@' + ig.username,
          info: { name: ig.name, photo: ig.profile_picture_url, page: p.name },
          token: module === 'instagram' ? user : (p.access_token as string),
        };
      });
  }
  const pages = await list('me/accounts', user, 'id,name,access_token,tasks');
  return pages.map((p) => ({
    kind: 'page',
    remote: id(p.id),
    name: String(p.name),
    token: p.access_token as string,
    parent: null as string | null,
    info: { tasks: p.tasks },
  }));
}

export async function probe(account: string, key: string, module: string) {
  scope(module);
  const item = await asset(account, key, module);
  const edge = (item.kind === 'ads' ? 'act_' : '') + id(item.remote);
  const remote = await graph(edge, item.token, { fields: 'id' });
  check(remote.id === edge, 'Reconnect this asset');
  return { healthy: true };
}

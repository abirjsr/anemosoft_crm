import { randomInt } from 'node:crypto';
import {
  asset,
  db,
  scoped,
  unwrap,
  id,
  uuid,
  str,
  link,
  check,
  graph,
  GraphError,
  Problem,
} from './core';
import { marketingRelease } from './release';
import { loadAiConfig } from '@/lib/ai/config';
import { generateReply } from '@/lib/ai/generate';

const rules = 'ig_comment_rules',
  deliveries = 'ig_comment_deliveries',
  mod = 'instagram_comments';
export const normalizeComment = (v: string) =>
  v.normalize('NFKC').trim().toLowerCase();
export function parseKeywords(value: string) {
  const keys = [
    ...new Set(
      str(value, 2000).split(/[,\n]/).map(normalizeComment).filter(Boolean)
    ),
  ];
  check(
    keys.length > 0 && keys.length <= 20 && keys.every((k) => k.length <= 80),
    'Enter 1–20 keywords of up to 80 characters each.'
  );
  return keys;
}
export function destination(value: string) {
  try {
    const url = link(value);
    check(url.length <= 2000);
    return url;
  } catch {
    throw new Problem('Enter a valid HTTPS destination without credentials.');
  }
}
function trackingOrigin() {
  const base =
    process.env.META_SOCIAL_ORIGIN?.trim() ||
    marketingRelease(process.env).defaultOrigin;
  check(base, 'Set META_SOCIAL_ORIGIN for tracking');
  return new URL(link(base)).origin;
}
type Input = {
  after?: string;
  action: string;
  id: string;
  asset: string;
  media: string;
  keywords: string;
  message: string;
  destination: string;
  variants: string;
  tracking: boolean;
  enabled: boolean;
  updated: string;
};
async function channel(a: string, k: string) {
  const row = unwrap(
    await scoped(a, 'meta_assets', 'kind').eq('id', k).single()
  );
  check(
    row.kind === 'page' || row.kind === 'instagram',
    'Choose a Page or Instagram profile'
  );
  const t = await asset(a, k, row.kind === 'page' ? 'facebook_comments' : mod);
  check(t.kind === row.kind);
  return t;
}
export async function commentAction(a: string, b: Input) {
  if (b.action === 'commentRules') {
    const [r, d] = await Promise.all([
      scoped(a, rules).order('created_at'),
      scoped(
        a,
        deliveries,
        'rule_id,media,handle,peer,keyword,created_at,status,error,sent_at,replied_at,clicked_at'
      )
        .order('created_at', { ascending: false })
        .limit(500),
    ]);
    return { rules: unwrap(r), leads: unwrap(d) };
  }
  if (b.action === 'commentDraft') {
    const config = await loadAiConfig(db(), a);
    check(config, 'Configure your account AI provider first.');
    const draft = await generateReply({
      config,
      systemPrompt:
        'Write one short friendly public reply, in the language of the provided DM. Tell the reader to check their inbox. Do not include a URL or quote private details. Return only the public reply.',
      messages: [{ role: 'user', content: str(b.message, 900) }],
    });
    return { text: str(draft.text, 500) };
  }
  if (b.action === 'commentMedia') {
    const t = await channel(a, uuid(b.asset));
    if (t.kind === 'page') {
      const result = await graph(id(t.remote) + '/published_posts', t.token, {
        fields: 'id,message,permalink_url,created_time',
        limit: '50',
        ...(b.after ? { after: str(b.after, 8192) } : {}),
      });
      return {
        after: result.paging?.next ? result.paging.cursors?.after : undefined,
        items: result.data.map((m) => ({
          id: pagePost(t.remote, m.id),
          title: (m.message || m.permalink_url || m.id).slice(0, 80),
          timestamp: m.created_time,
          permalink: m.permalink_url,
        })),
      };
    }
    const result = await graph(id(t.remote) + '/media', t.token, {
      fields: 'id,caption,permalink,media_product_type,timestamp',
      limit: '50',
      ...(b.after ? { after: str(b.after, 8192) } : {}),
    });
    return {
      after: result.paging?.next ? result.paging.cursors?.after : undefined,
      items: result.data.map((m) => ({
        timestamp: m.timestamp,
        permalink: m.permalink,
        id: id(m.id),
        title:
          (m.media_product_type || 'Post') +
          ' · ' +
          (m.caption || m.permalink || m.id).slice(0, 80),
      })),
    };
  }
  if (b.action === 'commentDelete') {
    unwrap(
      await db()
        .from(rules)
        .delete()
        .eq('account_id', a)
        .eq('id', uuid(b.id))
        .eq('enabled', false)
        .select('id')
        .single()
    );
    return;
  }
  if (b.action === 'commentToggle') {
    check(typeof b.enabled === 'boolean');
    const r = unwrap(await scoped(a, rules).eq('id', uuid(b.id)).single());
    if (b.enabled) {
      check(
        r.updated_at === b.updated,
        'Rule changed. Refresh and review before enabling.'
      );
      await channel(a, r.asset);
      if (r.tracking) trackingOrigin();
    }
    unwrap(
      await db()
        .from(rules)
        .update({ enabled: b.enabled })
        .eq('account_id', a)
        .eq('id', r.id)
        .eq('updated_at', r.updated_at)
        .select('id')
        .single()
    );
    return;
  }
  check(b.action === 'commentSave');
  const key = uuid(b.asset);
  const target = unwrap(
    await scoped(a, 'meta_assets')
      .eq('id', key)
      .in('kind', ['instagram', 'page'])
      .single()
  );
  const variants = String(b.variants || '')
    .split('\n')
    .map((v) => v.trim())
    .filter(Boolean);
  check(
    variants.length <= 10 && variants.every((v) => v.length <= 500),
    'Use up to 10 public replies, each under 501 characters.'
  );
  const row = {
    account_id: a,
    asset: target.id,
    media: b.media
      ? target.kind === 'page'
        ? pagePost(target.remote, b.media)
        : mediaTarget(b.media)
      : null,
    keywords: parseKeywords(b.keywords),
    message: str(b.message, 900),
    destination: destination(b.destination),
    tracking: b.tracking === true,
    variants,
    enabled: false,
  };
  check(
    row.message.length +
      (row.tracking ? trackingOrigin().length + 64 : row.destination.length) +
      1 <=
      1000,
    'Shorten the DM or enable click tracking.'
  );
  const query = b.id
    ? db()
        .from(rules)
        .update(row)
        .eq('account_id', a)
        .eq('asset', key)
        .eq('id', uuid(b.id))
        .eq('enabled', false)
    : db().from(rules).insert(row);
  unwrap(await query.select('id').single());
}

export function mediaTarget(value: string) {
  if (/^\d{1,32}$/.test(value)) return id(value);
  const parts =
    /^https:\/\/(?:www\.|m\.)?instagram\.com\/(?:[a-zA-Z0-9_.]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,64})\/?(?:[?#].*)?$/.exec(
      str(value)
    );
  check(
    parts,
    'Use the full Instagram post or Reel link, or a numeric media ID.'
  );
  return 'https://www.instagram.com/p/' + parts[1] + '/';
}
type Change = {
  field: string;
  value?: {
    id?: string;
    text?: string;
    parent_id?: string;
    post_id?: string;
    comment_id?: string;
    message?: string;
    item?: string;
    verb?: string;
    created_time?: number;
    from?: { id?: string; username?: string };
    media?: { id?: string; media_product_type?: string };
  };
};
type Entry = { id: string; time: number; changes?: Change[] };
const composite = /^\d{1,32}(?:_\d{1,32})?$/;
export function pagePost(page: string, value: string) {
  check(
    typeof value === 'string' && composite.test(value),
    'Select a Facebook post or enter its numeric ID.'
  );
  const prefix = id(page) + '_';
  check(
    !value.includes('_') || value.startsWith(prefix),
    'Post belongs to another Page.'
  );
  return value.includes('_') ? value : prefix + value;
}
export function pageChange(page: string, change: Change): Change | undefined {
  const v = change.value;
  if (
    change.field !== 'feed' ||
    v?.item !== 'comment' ||
    v.verb !== 'add' ||
    !v.comment_id ||
    !composite.test(v.comment_id) ||
    !v.post_id ||
    !composite.test(v.post_id) ||
    !v.from?.id ||
    !v.message
  )
    return;
  if (v.post_id.includes('_') && !v.post_id.startsWith(page + '_')) return;
  const post = pagePost(page, v.post_id);
  if (v.parent_id && v.parent_id !== post && v.parent_id !== post.split('_')[1])
    return;
  return {
    field: 'comments',
    value: {
      id: v.comment_id,
      text: v.message,
      from: { id: v.from.id },
      media: { id: post },
    },
  };
}
type Rule = {
  id: string;
  media: string | null;
  keywords: string[];
  updated_at: string;
};
export function matchComment(
  entry: Entry,
  c: Change,
  active: Rule[],
  now = Date.now(),
  permalink?: string,
  facebook = false
) {
  const v = c.value;
  if (
    c.field !== 'comments' ||
    !v ||
    v.parent_id ||
    !v.from?.id ||
    v.from.id === entry.id ||
    !v.media?.id ||
    !v.id ||
    typeof v.text !== 'string' ||
    v.media.media_product_type === 'STORY'
  )
    return;
  if (
    !/^\d{1,32}$/.test(v.from.id) ||
    ![v.id, v.media.id].every((k) =>
      facebook ? composite.test(k) : /^\d{1,32}$/.test(k)
    )
  )
    return;
  const time = entry.time < 1e12 ? entry.time * 1000 : entry.time;
  if (
    !Number.isFinite(time) ||
    time > now + 60000 ||
    time <= now - 7 * 86400000
  )
    return;
  const keyword = normalizeComment(v.text);
  const candidates = active.filter(
    (r) =>
      r.keywords.includes(keyword) &&
      Math.floor(Date.parse(r.updated_at) / 1000) <= Math.floor(time / 1000)
  );
  const rule =
    candidates.find(
      (r) => r.media === v.media?.id || (!!permalink && r.media === permalink)
    ) || candidates.find((r) => !r.media);
  if (rule)
    return {
      rule_id: rule.id,
      peer: v.from.id,
      handle: v.from.username?.slice(0, 80),
      keyword,
      comment_id: v.id,
      media: v.media.id,
      event_time: new Date(time).toISOString(),
    };
}
export async function enqueueComments(
  entries: Entry[],
  object: 'instagram' | 'page' = 'instagram'
) {
  const fb = object === 'page';
  for (const entry of entries) {
    if (
      !entry.changes?.some((c) =>
        fb
          ? c.field === 'feed' && c.value?.item === 'comment'
          : c.field === 'comments'
      )
    )
      continue;
    const channels = unwrap(
      await db()
        .from('meta_assets')
        .select('id,account_id')
        .eq('kind', object)
        .eq('remote', id(entry.id))
        .limit(2)
    );
    if (channels.length !== 1) continue;
    const { id: key, account_id: a } = channels[0];
    const active = unwrap(
      await scoped(a, rules)
        .eq('asset', key)
        .eq('enabled', true)
        .order('created_at')
    );
    const links = new Map<string, string>();
    for (const original of entry.changes) {
      const c = fb ? pageChange(entry.id, original) : original;
      if (!c) continue;
      const media = c.value?.media?.id;
      if (
        !fb &&
        media &&
        c.field === 'comments' &&
        !c.value?.parent_id &&
        c.value?.from?.id !== entry.id &&
        typeof c.value?.text === 'string' &&
        active.some(
          (r) =>
            r.media?.startsWith('https://') &&
            r.keywords.includes(normalizeComment(c.value!.text!))
        ) &&
        !links.has(media)
      ) {
        // Only look up the media ID from the signed webhook. Never fetch a pasted URL.
        const target = await channel(a, key);
        const remote = await graph(id(media), target.token, {
          fields: 'permalink',
        });
        check(remote.permalink, 'Missing post permalink');
        links.set(media, mediaTarget(remote.permalink));
      }
      const item = matchComment(
        fb && original.value?.created_time
          ? { ...entry, time: Number(original.value.created_time) }
          : entry,
        c,
        active,
        Date.now(),
        media ? links.get(media) : undefined,
        fb
      );
      if (!item) continue;
      const rule = active.find((r) => r.id === item.rule_id)!;
      const { error } = await db()
        .from(deliveries)
        .insert({
          ...item,
          account_id: a,
          asset: key,
          destination: rule.destination,
          tracking: rule.tracking,
        });
      if (error && error.code !== '23505')
        throw new Error('Comment queue unavailable');
    }
  }
}

export async function privateReply(
  token: string,
  comment: string,
  message: string,
  page?: string
) {
  check(composite.test(comment));
  const response = await graph(
    (page ? id(page) : 'me') + '/messages',
    token,
    {
      recipient: JSON.stringify({ comment_id: page ? comment : id(comment) }),
      message: JSON.stringify({ text: str(message, 1000) }),
    },
    true
  );
  check(response.message_id, 'Unconfirmed private reply');
}
export async function runComment() {
  const job = unwrap(await db().rpc('claim_ig_comment'))?.[0];
  if (!job) return false;
  const a = job.account_id;
  const update = async (patch: Record<string, unknown>) =>
    unwrap(
      await db()
        .from(deliveries)
        .update(patch)
        .eq('id', job.id)
        .eq('account_id', a)
        .select('id')
        .single()
    );
  let sent = false,
    attempted = false;
  try {
    const target = await channel(a, job.asset);
    const rule = unwrap(
      await scoped(a, rules)
        .eq('id', job.rule_id)
        .eq('asset', job.asset)
        .single()
    );
    const human = unwrap(
      await scoped(a, 'social_conversations', 'human')
        .eq('asset', job.asset)
        .eq('peer', job.peer)
        .maybeSingle()
    )?.human;
    if (
      human ||
      !rule.enabled ||
      Date.parse(rule.updated_at) > Date.parse(job.created_at) ||
      Date.now() - Date.parse(job.event_time) >= 7 * 86400000
    ) {
      await update({
        status: 'skipped',
        error: human ? 'Human takeover' : 'Rule changed or window closed',
      });
      return true;
    }
    const url = job.tracking
      ? trackingOrigin() + '/api/meta/go?k=' + job.click_key
      : destination(job.destination);
    attempted = true;
    const fb = target.kind === 'page';
    await privateReply(
      target.token,
      job.comment_id,
      rule.message + '\n' + url,
      fb ? id(target.remote) : undefined
    );
    sent = true;
    await update({ sent_at: new Date().toISOString(), status: 'sent' });
    if (rule.variants.length) {
      const result = await graph(
        fb ? job.comment_id + '/comments' : id(job.comment_id) + '/replies',
        target.token,
        { message: rule.variants[randomInt(rule.variants.length)] },
        true
      );
      check(result.id);
      await update({ replied_at: new Date().toISOString() });
    }
  } catch (e) {
    const reason =
      e instanceof GraphError
        ? 'Meta ' + e.code
        : attempted
          ? 'Check the connected account before replying manually'
          : 'Check comments authorization';
    await update({
      status: sent
        ? 'sent'
        : attempted && !(e instanceof GraphError)
          ? 'review'
          : 'failed',
      ...(sent ? { sent_at: new Date().toISOString() } : {}),
      error: (sent ? 'DM sent, public reply unconfirmed. ' : '') + reason,
    });
  }
  return true;
}

import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  asset,
  audit,
  check,
  db,
  env,
  graph,
  id,
  scoped,
  str,
  unwrap,
  uuid,
} from './core';
import { loadAiConfig } from '@/lib/ai/config';
import { generateReply } from '@/lib/ai/generate';
import { autoSocial } from './social-ai';
export function signed(raw: string, signature: string) {
  const hash = createHmac('sha256', env('META_APP_SECRET').split(',')[0].trim())
    .update(raw)
    .digest();
  return (
    /^sha256=[a-f0-9]{64}$/.test(signature) &&
    timingSafeEqual(hash, Buffer.from(signature.slice(7), 'hex'))
  );
}
export function eligible(ts: string) {
  const age = Date.now() - Date.parse(ts);
  return age >= 0 && age < 86400000 - 60000;
}
export function matches(body: string, r: { keyword: string; exact: boolean }) {
  const t = body.trim().toLowerCase();
  return r.exact ? t === r.keyword : t.includes(r.keyword);
}
export async function reply(
  a: string,
  key: string,
  body: string,
  bot = false,
  expectedInbound?: string
) {
  const t = unwrap(
    await scoped(a, 'social_conversations').eq('id', uuid(key)).single()
  );
  const channel = unwrap(
    await scoped(a, 'meta_assets').eq('id', t.asset).single()
  );
  const ig = channel.kind === 'instagram';
  const target = await asset(a, t.asset, ig ? 'instagram_dm' : 'messenger_dm');
  const current = unwrap(
    await scoped(a, 'social_conversations').eq('id', key).single()
  );
  check(
    eligible(current.inbound) &&
      (!bot || !current.human) &&
      (!expectedInbound ||
        Date.parse(current.inbound) === Date.parse(expectedInbound)),
    'Reply window closed or human takeover active'
  );
  const result = await graph(
    (ig ? 'me' : target.remote) + '/messages',
    target.token,
    {
      recipient: JSON.stringify({ id: t.peer }),
      message: JSON.stringify({ text: str(body, 1000) }),
      ...(!ig ? { messaging_type: 'RESPONSE' } : {}),
    },
    true
  );
  unwrap(
    await db()
      .from('social_messages')
      .insert({
        account_id: a,
        thread: key,
        mid: str(result.message_id),
        direction: expectedInbound ? 'ai' : bot ? 'bot' : 'out',
        body,
      })
  );
}
export async function inbound(
  payload: {
    object: string;
    entry: {
      id: string;
      messaging?: {
        message?: {
          mid: string;
          is_echo?: boolean;
          is_deleted?: boolean;
          text?: string;
        };
        recipient: { id: string };
        sender: { id: string };
        timestamp: number;
      }[];
    }[];
  },
  defer?: (task: () => Promise<void>) => void
) {
  if (!['page', 'instagram'].includes(payload.object)) return;
  const ig = payload.object === 'instagram';
  for (const entry of payload.entry) {
    if (!entry.messaging?.length) continue;
    const channel = unwrap(
      await db()
        .from('meta_assets')
        .select('id,account_id')
        .eq('kind', ig ? 'instagram' : 'page')
        .eq('remote', id(entry.id))
        .maybeSingle()
    );
    if (!channel) continue;
    const a = channel.account_id;
    const permission = unwrap(
      await scoped(a, 'meta_asset_permissions', 'asset,ai_since')
        .eq('asset', channel.id)
        .gt('expires_at', new Date().toISOString())
        .eq('module', ig ? 'instagram_dm' : 'messenger_dm')
        .maybeSingle()
    );
    if (!permission) continue;
    for (const event of entry.messaging ?? []) {
      const m = event.message;
      if (
        !m?.mid ||
        m.is_echo ||
        m.is_deleted ||
        event.recipient?.id !== entry.id ||
        event.sender?.id === entry.id ||
        !Number.isFinite(event.timestamp)
      )
        continue;
      const body = typeof m.text === 'string' ? m.text.slice(0, 8000) : '';
      const sent_at = new Date(event.timestamp).toISOString();
      const thread = unwrap(
        await db().rpc('meta_inbound', {
          tenant: a,
          channel: channel.id,
          sender_id: id(event.sender.id),
          sent_at,
          message_id: str(m.mid),
          content: body || '[Attachment]',
        })
      );
      if (!thread || !body || !eligible(sent_at)) continue;
      const rules = unwrap(
        await scoped(a, 'social_rules')
          .eq('asset', channel.id)
          .order('created_at')
      );
      const rule = rules.find((r) => matches(body, r));
      if (rule) {
        try {
          await reply(a, thread, rule.response, true);
          await audit(a, null, 'auto-replied', rule.id);
        } catch {
          await audit(a, null, 'auto-reply failed', thread);
        }
      } else if (permission.ai_since && body.trim() && defer) {
        defer(() =>
          autoSocial(
            {
              account: a,
              asset: channel.id,
              thread,
              mid: m.mid,
              sent: sent_at,
              since: permission.ai_since,
              module: ig ? 'instagram_dm' : 'messenger_dm',
            },
            (sent, text) => reply(a, thread, text, true, sent)
          )
        );
      }
    }
  }
}
export async function inbox(
  a: string,
  b: {
    action: string;
    asset: string;
    module: string;
    keyword: string;
    response: string;
    exact: boolean;
    id: string;
    human: boolean;
    body: string;
  }
) {
  switch (b.action) {
    case 'rule':
      await asset(
        a,
        uuid(b.asset),
        b.module === 'instagram_dm' ? 'instagram_dm' : 'messenger_dm'
      );
      unwrap(
        await db()
          .from('social_rules')
          .insert({
            account_id: a,
            asset: b.asset,
            keyword: str(b.keyword, 100).toLowerCase(),
            response: str(b.response, 1000),
            exact: b.exact === true,
          })
      );
      return;
    case 'removeRule':
      unwrap(
        await db()
          .from('social_rules')
          .delete()
          .eq('account_id', a)
          .eq('id', uuid(b.id))
      );
      return;
    case 'takeover':
      unwrap(
        await db()
          .from('social_conversations')
          .update({ human: b.human === true })
          .eq('account_id', a)
          .eq('id', uuid(b.id))
      );
      return;
    case 'reply':
      await reply(a, b.id, str(b.body, 1000));
      return;
  }
  const history = unwrap(
    await scoped(a, 'social_messages')
      .eq('thread', uuid(b.id))
      .order('created_at', { ascending: false })
      .limit(100)
  ).reverse();
  if (b.action === 'history') return history;
  const config = await loadAiConfig(db(), a);
  check(
    config && history.length,
    'Enable the account AI provider and select a conversation'
  );
  const draft = await generateReply({
    config,
    systemPrompt:
      config.systemPrompt || 'Draft a helpful customer service reply.',
    messages: history.slice(-10).map((m) => ({
      role: m.direction === 'in' ? 'user' : 'assistant',
      content: m.body,
    })),
  });
  return { text: draft.text };
}

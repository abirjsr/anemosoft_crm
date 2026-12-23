import { db } from '@/lib/meta/core';
import { runOne } from '@/lib/meta/posts';
import { runComment } from '@/lib/meta/comments';
import { loadAiConfig } from '@/lib/ai/config';
import { validateAiCredentials } from '@/lib/ai/validate';
import { AiError } from '@/lib/ai/types';
export const maxDuration = 60;
export async function GET(req: Request) {
  if (
    process.env.NEXT_PUBLIC_META_ENABLED !== 'true' ||
    !process.env.CRON_SECRET ||
    req.headers.get('authorization') !== 'Bearer ' + process.env.CRON_SECRET
  )
    return new Response(null, { status: 403 });
  return drain();
}

export async function POST(req: Request) {
  const token = req.headers
    .get('authorization')
    ?.match(
      /^Bearer ([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i
    )?.[1];
  if (
    !token ||
    process.env.NEXT_PUBLIC_META_ENABLED !== 'true' ||
    process.env.VERCEL_ENV !== 'production'
  )
    return new Response(null, { status: 403 });
  const { data, error } = await db()
    .from('social_worker_tickets')
    .delete()
    .eq('id', token)
    .gt('expires_at', new Date().toISOString())
    .select('probe,ai_probe_account')
    .maybeSingle();
  if (error || !data) return new Response(null, { status: 403 });
  if (data.probe && data.ai_probe_account) {
    try {
      const config = await loadAiConfig(db(), data.ai_probe_account);
      if (!config) return Response.json({ probe: true, ai: 'inactive' });
      await validateAiCredentials(config);
      return Response.json({ probe: true, ai: 'ok' });
    } catch (e) {
      return Response.json({
        probe: true,
        ai:
          e instanceof AiError && /^[a-z_]{2,32}$/.test(e.code)
            ? e.code
            : 'unavailable',
      });
    }
  }
  if (data.probe) return Response.json({ probe: true });
  return drain();
}

async function drain() {
  const start = Date.now();
  let count = 0;
  let comments = 0;
  while (count + comments < 10 && Date.now() - start < 18000) {
    const published = await runOne();
    if (published) count++;
    if (Date.now() - start >= 18000 || count + comments >= 10) break;
    const processed = await runComment();
    if (processed) comments++;
    if (!published && !processed) break;
  }
  return Response.json({ count, comments });
}

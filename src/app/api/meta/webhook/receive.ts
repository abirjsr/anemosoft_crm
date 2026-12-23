import { signed, inbound } from '@/lib/meta/dm';
import { enqueueComments } from '@/lib/meta/comments';
import { after } from 'next/server';
export async function receive(req: Request, channel?: 'instagram' | 'page') {
  if (process.env.NEXT_PUBLIC_META_ENABLED !== 'true')
    return new Response(null, { status: 404 });
  const raw = await req.text();
  if (!signed(raw, req.headers.get('x-hub-signature-256') || ''))
    return new Response(null, { status: 403 });
  try {
    const payload = JSON.parse(raw);
    if (channel && payload?.object !== channel)
      return new Response(null, { status: 400 });
    await inbound(payload, (task) => after(task));
    if (payload.object === 'instagram' || payload.object === 'page')
      await enqueueComments(payload.entry, payload.object);
    return new Response('OK');
  } catch {
    return new Response(null, { status: 503 });
  }
}

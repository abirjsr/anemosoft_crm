import { signed, inbound } from '@/lib/meta/dm';
import { verifyTokenMatches } from '@/lib/whatsapp/webhook-signature';
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const token = process.env.META_SOCIAL_VERIFY_TOKEN;
  if (
    process.env.NEXT_PUBLIC_META_ENABLED === 'true' &&
    token &&
    q.get('hub.mode') === 'subscribe' &&
    verifyTokenMatches(token, q.get('hub.verify_token') || '')
  )
    return new Response(q.get('hub.challenge'));
  return new Response(null, { status: 403 });
}
export async function POST(req: Request) {
  if (process.env.NEXT_PUBLIC_META_ENABLED !== 'true')
    return new Response(null, { status: 404 });
  const raw = await req.text();
  if (!signed(raw, req.headers.get('x-hub-signature-256') || ''))
    return new Response(null, { status: 403 });
  try {
    await inbound(JSON.parse(raw));
    return new Response('OK');
  } catch {
    return new Response(null, { status: 503 });
  }
}

import { receive } from './receive';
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
  return receive(req);
}

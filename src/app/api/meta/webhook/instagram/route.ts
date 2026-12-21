import { createHash, timingSafeEqual } from 'node:crypto';
import { marketingRelease } from '@/lib/meta/release';
import { verifyTokenMatches } from '@/lib/whatsapp/webhook-signature';
import { receive } from '../receive';

// Anemosoft's Instagram callback only. Store a verifier, never the random secret.
// Set META_INSTAGRAM_VERIFY_TOKEN to rotate and supersede the original verifier.
const verifier = Buffer.from(
  'b0fe0e04b599c3009aa76b372cb2a8f344f0c2364616d638f486836570bef805',
  'hex'
);
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams;
  const value = q.get('hub.verify_token') || '';
  const challenge = q.get('hub.challenge');
  const configured = process.env.META_INSTAGRAM_VERIFY_TOKEN?.trim();
  const production = marketingRelease(process.env).defaultOrigin;
  if (
    process.env.NEXT_PUBLIC_META_ENABLED === 'true' &&
    q.get('hub.mode') === 'subscribe' &&
    challenge &&
    value &&
    (configured
      ? verifyTokenMatches(configured, value)
      : production === url.origin &&
        timingSafeEqual(verifier, createHash('sha256').update(value).digest()))
  )
    return new Response(challenge, {
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' },
    });
  return new Response(null, { status: 403 });
}
export async function POST(req: Request) {
  return receive(req, 'instagram');
}

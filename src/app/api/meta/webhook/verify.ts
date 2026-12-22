import { createHash, timingSafeEqual } from 'node:crypto';
import { marketingRelease } from '@/lib/meta/release';
import { verifyTokenMatches } from '@/lib/whatsapp/webhook-signature';
export function verifyChannel(
  req: Request,
  verifier: Buffer,
  configured?: string
) {
  const url = new URL(req.url);
  const q = url.searchParams;
  const value = q.get('hub.verify_token') || '';
  const challenge = q.get('hub.challenge');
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

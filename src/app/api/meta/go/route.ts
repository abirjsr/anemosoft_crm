import { db, uuid } from '@/lib/meta/core';
import { destination } from '@/lib/meta/comments';
const headers = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
};
async function follow(req: Request, open: boolean) {
  try {
    const key = uuid(new URL(req.url).searchParams.get('k'));
    const table = 'ig_comment_deliveries';
    const { data } = await db()
      .from(table)
      .select('destination')
      .eq('click_key', key)
      .eq('tracking', true)
      .eq('status', 'sent')
      .maybeSingle();
    if (data) {
      const url = destination(data.destination);
      if (open) {
        await db()
          .from(table)
          .update({ clicked_at: new Date().toISOString() })
          .eq('click_key', key)
          .is('clicked_at', null);
        return new Response(null, {
          status: 303,
          headers: { ...headers, location: url },
        });
      }
      const host = new URL(url).hostname.replace(/[^a-z0-9.\-:\[\]]/gi, '');
      return new Response(
        `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Open link</title><main style="font:18px system-ui;margin:16vh auto;max-width:30em;padding:2em;overflow-wrap:anywhere"><h2>Open external link?</h2><p>You are leaving the CRM to visit <strong>${host}</strong>.</p><form method="post"><button style="font:inherit;color:white;background:#7233de;padding:.7em 1em;border:0;border-radius:.6em">Continue to ${host}</button></form></main>`,
        { headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } }
      );
    }
  } catch {
    /* Do not disclose individual delivery records. */
  }
  return new Response('Link unavailable', { status: 404, headers });
}
export const GET = (req: Request) => follow(req, false);
export const POST = (req: Request) => follow(req, true);

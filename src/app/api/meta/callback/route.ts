import { requireRole } from '@/lib/auth/account';
import { finish, origin } from '@/lib/meta/oauth';
export async function GET(req: Request) {
  if (process.env.NEXT_PUBLIC_META_ENABLED !== 'true')
    return new Response(null, { status: 404 });
  const result = new URLSearchParams({ oauth: 'session' });
  let base: string;
  try {
    base = origin(req);
  } catch {
    return new Response('Invalid callback domain', { status: 400 });
  }
  try {
    const c = await requireRole('admin');
    result.set('oauth', 'state');
    const outcome = await finish(
      c.accountId,
      c.userId,
      new URL(req.url).searchParams,
      base
    );
    result.set('oauth', outcome.status);
    result.set('module', outcome.module);
  } catch {}
  return Response.redirect(base + '/marketing?' + result, 303);
}

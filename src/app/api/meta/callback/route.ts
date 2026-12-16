import { requireRole } from '@/lib/auth/account';
import { finish, origin } from '@/lib/meta/oauth';
export async function GET(req: Request) {
  if (process.env.NEXT_PUBLIC_META_ENABLED !== 'true')
    return new Response(null, { status: 404 });
  let status = 'failed';
  try {
    const c = await requireRole('admin');
    await finish(c.accountId, c.userId, new URL(req.url).searchParams);
    status = 'connected';
  } catch {}
  return Response.redirect(origin() + '/marketing?oauth=' + status, 303);
}

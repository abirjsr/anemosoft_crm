import { requireRole } from '@/lib/auth/account';
import { asset, graph } from '@/lib/meta/core';
export async function GET(req: Request) {
  try {
    if (process.env.NEXT_PUBLIC_META_ENABLED === 'true') {
      const { accountId } = await requireRole('admin');
      const page = await asset(
        accountId,
        new URL(req.url).searchParams.get('id') || '',
        'facebook'
      );
      const result = await graph(page.remote, page.token, {
        fields: 'picture.width(80).height(80)',
      });
      const url = new URL(result.picture?.data?.url || '');
      if (
        url.protocol === 'https:' &&
        url.hostname.endsWith('.fbcdn.net') &&
        !url.searchParams.has('access_token')
      )
        return new Response(null, {
          status: 302,
          headers: {
            Location: url.href,
            'Cache-Control': 'private, max-age=300',
          },
        });
    }
  } catch {
    /* Page ID stays visible if no picture is available. */
  }
  return new Response(null, { status: 404 });
}

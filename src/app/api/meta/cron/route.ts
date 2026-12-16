import { runOne } from '@/lib/meta/posts';
export const maxDuration = 60;
export async function GET(req: Request) {
  if (
    process.env.NEXT_PUBLIC_META_ENABLED !== 'true' ||
    !process.env.CRON_SECRET ||
    req.headers.get('authorization') !== 'Bearer ' + process.env.CRON_SECRET
  )
    return new Response(null, { status: 403 });
  const start = Date.now();
  let count = 0;
  while (count < 10 && Date.now() - start < 18000 && (await runOne())) count++;
  return Response.json({ count });
}

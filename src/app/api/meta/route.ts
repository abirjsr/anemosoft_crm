import { ads } from '@/lib/meta/ads';
import { commentAction } from '@/lib/meta/comments';
import { inbox } from '@/lib/meta/dm';
import { toggleSocialAi } from '@/lib/meta/social-ai';
import { save, change, upload, media } from '@/lib/meta/posts';
import {
  requireRole,
  UnauthorizedError,
  ForbiddenError,
} from '@/lib/auth/account';
import { check, Problem, audit, str, scoped, unwrap } from '@/lib/meta/core';
import { probe, start, discover, disconnect, origin } from '@/lib/meta/oauth';
import {
  checkRateLimit,
  RATE_LIMITS,
  rateLimitResponse,
} from '@/lib/rate-limit';
export async function POST(req: Request) {
  if (process.env.NEXT_PUBLIC_META_ENABLED !== 'true')
    return new Response(null, { status: 404 });
  try {
    const base = origin(req);
    check(req.headers.get('origin') === base, 'Request origin rejected');
    const form = req.headers
      .get('content-type')
      ?.startsWith('multipart/form-data');
    check(
      form || req.headers.get('content-type')?.startsWith('application/json')
    );
    const b = form ? { action: 'upload' } : await req.json();
    const action = str(b.action, 40);
    const {
      accountId: a,
      userId: u,
      role,
    } = await requireRole(
      action === 'overview'
        ? 'viewer'
        : ['reply', 'takeover', 'history', 'assist'].includes(action)
          ? 'agent'
          : 'admin'
    );
    const limit = checkRateLimit('meta:' + u, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);
    if (action !== 'overview') await audit(a, u, action);
    let result;
    switch (action) {
      case 'socialAi':
        await toggleSocialAi(a, b.asset, b.enabled);
        result = { ok: true };
        break;
      case 'commentRules':
      case 'commentSave':
      case 'commentToggle':
      case 'commentDelete':
      case 'commentMedia':
      case 'commentDraft':
        result = await commentAction(a, b);
        break;
      case 'overview':
        result = {
          now: Date.now(),
          role,
          threads:
            role === 'viewer'
              ? []
              : unwrap(
                  await scoped(a, 'social_conversations')
                    .order('inbound', { ascending: false })
                    .limit(200)
                ),
          rules:
            role === 'viewer' ? [] : unwrap(await scoped(a, 'social_rules')),
          posts: unwrap(
            await scoped(a, 'social_posts')
              .order('updated_at', { ascending: false })
              .limit(500)
          ),
          library: unwrap(
            await scoped(a, 'media_assets')
              .order('created_at', { ascending: false })
              .limit(500)
          ),
          assets: unwrap(await scoped(a, 'meta_assets')),
          permissions: unwrap(
            await scoped(
              a,
              'meta_asset_permissions',
              'asset,module,expires_at,ai_since'
            )
          ),
          connections: unwrap(
            await scoped(a, 'meta_connections', 'module,expires_at').eq(
              'actor',
              u
            )
          ),
        };
        break;
      case 'authorize':
        result = await start(a, u, str(b.module), base);
        break;
      case 'discover':
        result = await discover(a, u, str(b.module));
        break;
      case 'connect':
        check(Array.isArray(b.selection));
        result = await discover(a, u, str(b.module), b.selection);
        break;
      case 'probe':
        result = await probe(a, b.id, str(b.module));
        break;
      case 'disconnect':
        await disconnect(a, b.id);
        break;
      case 'upload':
        result = await upload(a, (await req.formData()).get('file') as File);
        break;
      case 'preview':
        result = await media(a, b.media);
        break;
      case 'save':
        await save(a, b);
        break;
      case 'cancel':
      case 'retry':
        await change(a, b.id, action === 'retry');
        break;
      case 'rule':
      case 'removeRule':
      case 'reply':
      case 'takeover':
      case 'history':
      case 'assist':
        result = await inbox(a, b);
        break;
      case 'report':
      case 'campaign':
      case 'set':
      case 'ad':
      case 'budget':
      case 'rename':
      case 'status':
        result = await ads(a, u, b);
        break;
      default:
        throw new Problem('Unknown action');
    }
    return Response.json(result ?? { ok: true });
  } catch (e) {
    const auth = e instanceof UnauthorizedError || e instanceof ForbiddenError;
    return Response.json(
      {
        error: auth
          ? 'Access denied'
          : e instanceof Problem
            ? e.message
            : 'Request failed. Check setup and account access.',
      },
      { status: auth ? 403 : 400 }
    );
  }
}

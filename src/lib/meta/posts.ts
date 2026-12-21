import {
  asset,
  check,
  db,
  graph,
  GraphError,
  link,
  Problem,
  scoped,
  str,
  unwrap,
  uuid,
} from './core';
const library = () => db().storage.from('meta-library');
export async function upload(account: string, file: File) {
  check(
    file instanceof File && file.size > 0 && file.size <= 4000000,
    'Use a JPEG or MP4 under 4 MB'
  );
  const buf = Buffer.from(await file.arrayBuffer());
  const jpg =
    file.type === 'image/jpeg' &&
    buf.subarray(0, 3).toString('hex') === 'ffd8ff' &&
    buf.subarray(-2).toString('hex') === 'ffd9';
  check(
    jpg ||
      (file.type === 'video/mp4' &&
        buf.toString('ascii', 4, 8) === 'ftyp' &&
        ['isom', 'iso2', 'mp41', 'mp42', 'avc1'].includes(
          buf.toString('ascii', 8, 12)
        )),
    'Invalid JPEG or MP4'
  );
  const name = str(file.name, 255);
  const path = account + '/' + crypto.randomUUID() + (jpg ? '.jpg' : '.mp4');
  unwrap(await library().upload(path, buf, { contentType: file.type }));
  return unwrap(
    await db()
      .from('media_assets')
      .insert({
        account_id: account,
        path,
        mime: file.type,
        name,
      })
      .select('id,name,mime')
      .single()
  );
}
export async function media(account: string, keys: string[]) {
  check(Array.isArray(keys) && keys.length <= 10);
  if (!keys.length) return [];
  const rows = unwrap(
    await scoped(account, 'media_assets').in('id', keys.map(uuid))
  );
  return Promise.all(
    keys.map(async (k) => {
      const r = rows.find((x) => x.id === k);
      check(r && r.path.startsWith(account + '/'), 'Media unavailable');
      const signed = unwrap(await library().createSignedUrl(r.path, 3600));
      check(signed);
      return { url: signed.signedUrl, video: r.mime === 'video/mp4' };
    })
  );
}
export function schedule(due: string, zone: string) {
  check(Number.isFinite(Date.parse(due)) && /(Z|[+-]\d\d:\d\d)$/.test(due));
  new Intl.DateTimeFormat('en', { timeZone: str(zone, 80) });
  return new Date(due).toISOString();
}
export async function save(
  a: string,
  b: {
    targets: string[];
    media: string[];
    body: string;
    link: string;
    request: string;
    zone: string;
    due: string;
    draft: boolean;
    id?: string;
  }
) {
  check(Array.isArray(b.targets) && b.targets.length && b.targets.length <= 20);
  const items = await media(a, b.media);
  const body = b.body ? str(b.body, 2200) : '';
  const url = b.link ? link(b.link) : null;
  check(body || items.length || url, 'Add content');
  const rows = await Promise.all(
    b.targets.map(async (k) => {
      const target = unwrap(
        await scoped(a, 'meta_assets').eq('id', uuid(k)).single()
      );
      if (target.kind === 'instagram') {
        check(
          items.length && !url,
          'Instagram requires media and no link attachment'
        );
        await asset(a, k, 'instagram');
      } else {
        check(
          target.kind === 'page' && items.length <= 1 && !(url && items.length),
          'Use one Facebook attachment'
        );
        await asset(a, k, 'facebook');
      }
      return {
        account_id: a,
        request_id: uuid(b.request),
        asset: k,
        body,
        link: url,
        media: b.media,
        zone: b.zone,
        due: schedule(b.due, b.zone),
        status: b.draft ? 'draft' : 'queued',
      };
    })
  );
  if (b.id) {
    check(rows.length === 1);
    const { body, link, media, zone, due, status } = rows[0];
    unwrap(
      await db()
        .from('social_posts')
        .update({
          body,
          link,
          media,
          zone,
          due,
          status,
          container: null,
          attempts: 0,
          error: null,
        })
        .eq('account_id', a)
        .eq('id', uuid(b.id))
        .eq('asset', rows[0].asset)
        .in('status', ['draft', 'queued'])
        .select('id')
        .single()
    );
  } else
    unwrap(
      await db().from('social_posts').upsert(rows, {
        onConflict: 'account_id,request_id,asset',
        ignoreDuplicates: true,
      })
    );
}
export async function change(a: string, key: string, retry: boolean) {
  unwrap(
    await db()
      .from('social_posts')
      .update(
        retry
          ? {
              status: 'queued',
              due: new Date().toISOString(),
              attempts: 0,
              error: null,
              container: null,
            }
          : { status: 'cancelled' }
      )
      .eq('account_id', a)
      .eq('id', uuid(key))
      .in(
        'status',
        retry ? ['dead', 'review'] : ['draft', 'queued', 'dead', 'review']
      )
      .select('id')
      .single()
  );
}
type Attachment = { url: string; video: boolean };
export async function facebook(
  page: string,
  token: string,
  body: string,
  url: string | null,
  item?: Attachment
) {
  if (item?.video)
    return graph(
      page + '/videos',
      token,
      { file_url: item.url, description: body },
      true
    );
  if (item)
    return graph(
      page + '/photos',
      token,
      { url: item.url, message: body },
      true
    );
  return graph(
    page + '/feed',
    token,
    { message: body, ...(url ? { link: url } : {}) },
    true
  );
}
export async function runOne() {
  const p = unwrap(await db().rpc('claim_social'))?.[0];
  if (!p) return false;
  let patch: Record<string, unknown>;
  try {
    const items = await media(p.account_id, p.media);
    const target = unwrap(
      await scoped(p.account_id, 'meta_assets').eq('id', p.asset).single()
    );
    if (target.kind === 'instagram') {
      const ig = await asset(p.account_id, p.asset, 'instagram');
      patch = await instagram(
        ig.remote,
        ig.token,
        p.body,
        items,
        p.container,
        p.attempts
      );
    } else {
      const a = await asset(p.account_id, p.asset, 'facebook');
      const result = await facebook(
        a.remote,
        a.token,
        p.body,
        p.link,
        items[0]
      );
      if (!result.id) throw new Error();
      patch = { status: 'published', result: result.id, error: null };
    }
  } catch (e) {
    const retry = e instanceof GraphError && e.retry && p.attempts < 6;
    patch = {
      status: retry ? 'queued' : e instanceof Problem ? 'dead' : 'review',
      error:
        e instanceof Problem
          ? e.message
          : 'Check remote status before retrying',
      ...(retry
        ? { due: new Date(Date.now() + 60000 * 2 ** p.attempts).toISOString() }
        : {}),
    };
  }
  unwrap(
    await db()
      .from('social_posts')
      .update(patch)
      .eq('id', p.id)
      .eq('lease', p.lease)
      .eq('status', 'running')
      .select('id')
      .single()
  );
  unwrap(
    await db()
      .from('publishing_attempts')
      .update({ outcome: patch.status })
      .eq('lease', p.lease)
  );
  return true;
}
export async function instagram(
  remote: string,
  token: string,
  caption: string,
  items: Attachment[],
  container: string | null,
  attempts: number
) {
  check(items.length && attempts <= 30, 'Instagram processing expired');
  const wait = (container: string) => ({
    container,
    status: 'queued',
    due: new Date(Date.now() + 60000).toISOString(),
    error: null,
  });
  const carousel = items.length > 1;
  if (!container) {
    const ids = await Promise.all(
      items.map(async (item) => {
        const r = await graph(
          remote + '/media',
          token,
          {
            ...(item.video
              ? {
                  media_type: carousel ? 'VIDEO' : 'REELS',
                  video_url: item.url,
                }
              : { image_url: item.url }),
            ...(carousel ? { is_carousel_item: 'true' } : { caption }),
          },
          true
        );
        return str(r.id);
      })
    );
    return wait(carousel ? 'children:' + ids.join(',') : ids[0]);
  }
  const children = container.startsWith('children:');
  const ids = container.replace(/^children:/, '').split(',');
  const states = await Promise.all(
    ids.map((k) => graph(k, token, { fields: 'status_code' }))
  );
  check(
    !states.some((s) => ['ERROR', 'EXPIRED'].includes(s.status_code)),
    'Instagram rejected media'
  );
  if (states.some((s) => s.status_code === 'PUBLISHED')) throw new Error();
  if (states.some((s) => s.status_code !== 'FINISHED')) return wait(container);
  if (children)
    return wait(
      str(
        (
          await graph(
            remote + '/media',
            token,
            { media_type: 'CAROUSEL', children: ids.join(','), caption },
            true
          )
        ).id
      )
    );
  const result = await graph(
    remote + '/media_publish',
    token,
    { creation_id: container },
    true
  );
  if (!result.id) throw new Error();
  return { status: 'published', result: result.id, error: null };
}

type AdRequest = {
  action: string;
  asset: string;
  since: string;
  until: string;
  name: string;
  objective: string;
  parent: string;
  country: string;
  placement: string;
  start: string;
  end: string;
  page: string;
  image: string;
  body: string;
  link: string;
  instagram: string;
  level: string;
  remote: string;
  status: string;
  budget: number;
  confirm: boolean;
};
import {
  asset,
  audit,
  check,
  graph,
  id,
  link,
  list,
  scoped,
  str,
  unwrap,
  uuid,
} from './core';
import { media } from './posts';
export function campaign(name: string, objective: string) {
  check(
    ['OUTCOME_TRAFFIC', 'OUTCOME_AWARENESS'].includes(objective),
    'Unsupported objective'
  );
  return {
    name: str(name, 120),
    objective,
    status: 'PAUSED',
    special_ad_categories: '[]',
    is_adset_budget_sharing_enabled: 'false',
  };
}
export function range(since: string, until: string) {
  for (const s of [since, until])
    check(
      /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s).toISOString().startsWith(s)
    );
  check(since <= until);
  return { time_range: JSON.stringify({ since, until }), level: 'campaign' };
}
function budget(b: AdRequest) {
  check(
    b.confirm === true && Number.isSafeInteger(b.budget) && b.budget > 0,
    'Confirm daily budget in account minor units'
  );
  return String(b.budget);
}
export async function ads(a: string, u: string, b: AdRequest) {
  const read = b.action === 'report';
  if ((b.action === 'status' && b.status === 'ACTIVE') || b.action === 'budget')
    check(
      process.env.META_ALLOW_SPEND === 'true',
      'Live spending controls are disabled'
    );
  const target = await asset(a, b.asset, read ? 'ads_read' : 'ads_manage');
  check(target.kind === 'ads');
  const base = 'act_' + id(target.remote);
  const token = target.token;
  const campaigns = () =>
    list(
      base + '/campaigns',
      token,
      'id,name,status,objective,effective_status,daily_budget'
    );
  const sets = () =>
    list(base + '/adsets', token, 'id,name,campaign_id,status,daily_budget');
  if (read) {
    const [rows, groups, adverts, metrics] = await Promise.all([
      campaigns(),
      sets(),
      list(base + '/ads', token, 'id,name,adset_id,status'),
      list(
        base + '/insights',
        token,
        'campaign_id,campaign_name,spend,impressions,reach,clicks,ctr,cpc,cpm,account_currency',
        range(b.since, b.until)
      ),
    ]);
    return { rows, groups, adverts, metrics };
  }
  const write = async (edge: string, fields: Record<string, string>) => {
    await audit(
      a,
      u,
      'ads ' + b.action,
      JSON.stringify({
        base,
        edge,
        status: fields.status,
        budget: fields.daily_budget,
      })
    );
    const result = await graph(edge, token, fields, true);
    return { id: result.id, success: result.success };
  };
  if (b.action === 'campaign')
    return write(base + '/campaigns', campaign(b.name, b.objective));
  if (b.action === 'set') {
    const parent = (await campaigns()).find((c) => c.id === id(b.parent));
    check(
      parent &&
        ['OUTCOME_TRAFFIC', 'OUTCOME_AWARENESS'].includes(parent.objective) &&
        !Number(parent.daily_budget),
      'Select an eligible ad-set budget campaign'
    );
    check(/^[A-Z]{2}$/.test(str(b.country, 2)));
    check(['facebook', 'instagram', 'both'].includes(b.placement));
    const start = new Date(b.start),
      end = new Date(b.end);
    check(start.getTime() > Date.now() && end > start, 'Choose future dates');
    return write(base + '/adsets', {
      campaign_id: parent.id,
      name: str(b.name, 120),
      daily_budget: budget(b),
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      billing_event: 'IMPRESSIONS',
      optimization_goal:
        parent.objective === 'OUTCOME_TRAFFIC' ? 'LINK_CLICKS' : 'REACH',
      bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
      status: 'PAUSED',
      targeting: JSON.stringify({
        geo_locations: { countries: [b.country] },
        publisher_platforms:
          b.placement === 'both' ? ['facebook', 'instagram'] : [b.placement],
        targeting_automation: { advantage_audience: 0 },
      }),
    });
  }
  if (b.action === 'ad') {
    const group = (await sets()).find((x) => x.id === id(b.parent));
    check(group);
    const page = unwrap(
      await scoped(a, 'meta_assets')
        .eq('kind', 'page')
        .eq('id', uuid(b.page))
        .single()
    );
    const permission = unwrap(
      await scoped(a, 'meta_asset_permissions', 'expires_at')
        .eq('asset', page.id)
        .gt('expires_at', new Date().toISOString())
        .limit(1)
    );
    check(permission.length);
    const [image] = await media(a, [b.image]);
    check(!image.video, 'Select a JPEG');
    const story: Record<string, unknown> = {
      page_id: page.remote,
      link_data: {
        message: str(b.body),
        link: link(b.link),
        picture: image.url,
      },
    };
    if (b.instagram) {
      const ig = unwrap(
        await scoped(a, 'meta_assets')
          .eq('kind', 'instagram')
          .eq('parent', page.remote)
          .eq('id', uuid(b.instagram))
          .single()
      );
      story.instagram_user_id = ig.remote;
    }
    const name = str(b.name, 120);
    const creative = await write(base + '/adcreatives', {
      name,
      object_story_spec: JSON.stringify(story),
    });
    return write(base + '/ads', {
      name,
      adset_id: group.id,
      creative: JSON.stringify({ creative_id: id(creative.id) }),
      status: 'PAUSED',
    });
  }
  const objects =
    b.level === 'campaign'
      ? await campaigns()
      : b.level === 'set'
        ? await sets()
        : b.level === 'ad'
          ? await list(base + '/ads', token, 'id,status')
          : [];
  const object = objects.find((row) => row.id === id(b.remote));
  check(object, 'Object unavailable on this account');
  if (b.action === 'rename') {
    check(b.level === 'campaign');
    return write(object.id, { name: str(b.name, 120) });
  }
  if (b.action === 'budget') {
    check(b.level === 'set' && Number(object.daily_budget) > 0);
    return write(object.id, { daily_budget: budget(b) });
  }
  check(
    b.action === 'status' &&
      (b.status === 'PAUSED' || (b.status === 'ACTIVE' && b.confirm === true)),
    'Confirm activation'
  );
  return write(object.id, { status: b.status });
}

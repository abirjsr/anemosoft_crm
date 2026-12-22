import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const p = new PGlite();
const sql = async (q) => (await p.query(q)).rows;
await p.exec(`
create role anon;create role authenticated;create role service_role bypassrls;
create table meta_assets(id uuid primary key default gen_random_uuid(),account_id uuid default gen_random_uuid(),unique(account_id,id));
insert into meta_assets default values;
create function meta_touch() returns trigger language plpgsql as $$ begin new.updated_at=now();return new;end $$;
create table social_posts(status text,due timestamptz,updated_at timestamptz);
create table social_worker_tickets(id uuid default gen_random_uuid(),probe boolean,expires_at timestamptz);
create schema net;
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$select 1::bigint$$;`);
await p.exec(
  readFileSync('supabase/migrations/062_instagram_comment_dm.sql', 'utf8')
);
const fields = '(account_id,asset,keywords,message,destination)';
await assert.rejects(
  sql(
    'insert into ig_comment_rules' +
      fields +
      " select gen_random_uuid(),id,array['edit'],'hello','https://example.org' from meta_assets"
  ),
  { code: '23503' }
);
const [rule] = await sql(
  'insert into ig_comment_rules' +
    fields +
    " select account_id,id,array['edit'],'hello','https://example.org' from meta_assets returning enabled"
);
assert.equal(rule.enabled, false);
assert.equal((await sql('select dispatch_social() value'))[0].value, null);
const insert = (comment, peer) =>
  sql(`insert into ig_comment_deliveries(account_id,asset,rule_id,comment_id,media,peer,keyword,event_time,destination,tracking)
select account_id,asset,id,'${comment}','222','${peer}','edit',now(),destination,tracking from ig_comment_rules`);
await insert(1, 2);
await assert.rejects(insert(1, 3), { code: '23505' });
await assert.rejects(insert(2, 2), { code: '23505' });
assert.equal((await sql('select dispatch_social() value'))[0].value, 1);
await p.exec('set role service_role');
assert.equal((await sql('select * from claim_ig_comment()')).length, 1);
assert.equal((await sql('select * from claim_ig_comment()')).length, 0);
await p.exec(
  "update ig_comment_deliveries set started_at=now()-interval '11 minutes'"
);
assert.equal((await sql('select * from claim_ig_comment()')).length, 0);
assert.equal(
  (await sql('select status from ig_comment_deliveries'))[0].status,
  'review'
);
await p.exec('reset role;set role authenticated');
await assert.rejects(sql('select * from ig_comment_deliveries'), {
  code: '42501',
});
await assert.rejects(sql('select * from claim_ig_comment()'), {
  code: '42501',
});
await p.close();
console.log(
  'Comment schema, tenant boundaries, scheduler, replay and stale lease checks passed.'
);

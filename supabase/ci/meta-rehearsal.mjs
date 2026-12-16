import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const p = new PGlite();
await p.exec(
  'create role anon;create role authenticated; create role service_role bypassrls;create table accounts(id uuid primary key);create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);'
);
await p.exec('create table account_invitations(id uuid);');
const source = readFileSync(
  'supabase/migrations/047_account_membership_integrity.sql',
  'utf8'
);
await p.exec(
  source.slice(
    source.indexOf('CREATE OR REPLACE FUNCTION public.redeem_invitation('),
    source.indexOf('ALTER FUNCTION public.redeem_invitation(')
  )
);
await p.exec(readFileSync('supabase/migrations/060_meta.sql', 'utf8'));
await p.exec(
  "insert into accounts values(gen_random_uuid()),(gen_random_uuid());insert into meta_assets(account_id,kind,remote,name) select id,'page','123','test' from accounts limit 1"
);
const insert =
  "insert into social_posts(account_id,asset,request_id,body,zone,due,status) select a.id,b.id,gen_random_uuid(),'test','UTC',now(),'queued' from accounts a,meta_assets b where a.id";
async function fails(q, c) {
  try {
    await p.exec(q);
    throw Error('accepted');
  } catch (e) {
    if (e.code !== c) throw e;
  }
}
await fails(insert + '<>b.account_id', '23503');
await p.exec(insert + '=b.account_id');
await fails(
  'insert into social_posts(account_id,asset,request_id,body,zone,due,status) select account_id,asset,request_id,body,zone,due,status from social_posts',
  '23505'
);
await p.exec('set role service_role');
for (const count of [1, 0])
  if ((await p.query('select * from claim_social()')).rows.length !== count)
    throw Error('claim');
const deliver = async (mid) =>
  (
    await p.query(
      "select meta_inbound(account_id,id,'77',now(),$1,'hello') as reply from meta_assets",
      [mid]
    )
  ).rows[0].reply;
if (!(await deliver('one')) || (await deliver('one')))
  throw Error('webhook idempotency');
await p.exec('update social_conversations set human=true');
if (await deliver('two')) throw Error('takeover ignored');
if ((await p.query('select * from social_messages')).rows.length !== 2)
  throw Error('history');
await p.exec('reset role;set role authenticated');
await fails('select * from meta_asset_permissions', '42501');
await fails('select * from claim_social()', '42501');
console.log('SQL checks passed');
await p.close();

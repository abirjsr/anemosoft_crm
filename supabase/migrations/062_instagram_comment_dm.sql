-- After 060 and 061. No rule is created or enabled by this migration.
begin;
set local lock_timeout='3s';
create table public.ig_comment_rules (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null, asset uuid not null,
  foreign key(account_id,asset) references public.meta_assets(account_id,id) on delete cascade,
  unique(account_id,asset,id),
  media text, keywords text[] not null check(cardinality(keywords) between 1 and 20),
  message text not null, destination text not null check(destination like 'https://%'),
  variants text[] not null default '{}', tracking boolean not null default false,
  enabled boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create trigger touch_ig_rule before update on public.ig_comment_rules for each row execute function public.meta_touch();
create table public.ig_comment_deliveries (
  id uuid primary key default gen_random_uuid(), account_id uuid not null, asset uuid not null,
  rule_id uuid not null, foreign key(account_id,asset,rule_id) references public.ig_comment_rules(account_id,asset,id) on delete cascade,
  comment_id text not null, media text not null, peer text not null, handle text, keyword text not null,
  event_time timestamptz not null, created_at timestamptz not null default now(),
  started_at timestamptz, sent_at timestamptz, replied_at timestamptz, clicked_at timestamptz,
  destination text not null, tracking boolean not null, click_key uuid unique default gen_random_uuid(),
  status text not null default 'queued' check(status in ('queued','running','sent','skipped','failed','review')),
  error text, unique(account_id,asset,comment_id), unique(account_id,asset,rule_id,media,peer)
);
create index ig_ready on public.ig_comment_deliveries(created_at) where status in ('queued','running');
create index ig_recent on public.ig_comment_deliveries(account_id,created_at desc);
alter table public.ig_comment_rules enable row level security;
alter table public.ig_comment_deliveries enable row level security;
revoke all on public.ig_comment_rules, public.ig_comment_deliveries from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.ig_comment_rules to service_role;
grant select,insert,update on public.ig_comment_deliveries to service_role;

create function public.claim_ig_comment() returns setof public.ig_comment_deliveries
language plpgsql security invoker set search_path='' as $$
begin
 update public.ig_comment_deliveries set status='review',error='Interrupted. Check Instagram before any manual reply.'
 where status='running' and started_at<now()-interval '10 minutes';
 return query update public.ig_comment_deliveries set status='running',started_at=now()
 where id=(select id from public.ig_comment_deliveries where status='queued' order by created_at for update skip locked limit 1)
 returning *;
end $$;
revoke all on function public.claim_ig_comment() from public,anon,authenticated;
grant execute on function public.claim_ig_comment() to service_role;

-- Reuse the existing authenticated production worker, even when only comments are pending.
create or replace function public.dispatch_social(probe_only boolean default false)
returns bigint language plpgsql security invoker set search_path='' as $$
declare ticket uuid;
begin
 delete from public.social_worker_tickets where expires_at <= now();
 if not probe_only and not exists (
   select 1 from public.social_posts
   where (status='queued' and due<=now())
      or (status='running' and updated_at<now()-interval '10 minutes')
 ) and not exists (
   select 1 from public.ig_comment_deliveries where status='queued'
   or (status='running' and started_at<now()-interval '10 minutes')
 ) then return null; end if;
 insert into public.social_worker_tickets(probe) values(probe_only) returning id into ticket;
 return net.http_post(
   url:='https://anemosoftcrm.vercel.app/api/meta/cron',
   headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||ticket::text),
   body:='{}'::jsonb,timeout_milliseconds:=60000);
end $$;
revoke all on function public.dispatch_social(boolean) from public,anon,authenticated,service_role;

commit;

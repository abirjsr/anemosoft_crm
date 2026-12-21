-- Production only. Run once after 060_meta.sql and deployment of the POST worker.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table public.social_worker_tickets (
 id uuid primary key default gen_random_uuid(),
 expires_at timestamptz not null default now() + interval '90 seconds',
 probe boolean not null default false
);
alter table public.social_worker_tickets enable row level security;
revoke all on public.social_worker_tickets from public,anon,authenticated,service_role;
grant select,delete on public.social_worker_tickets to service_role;

create function public.dispatch_social(probe_only boolean default false)
returns bigint language plpgsql security invoker set search_path='' as $$
declare ticket uuid;
begin
 delete from public.social_worker_tickets where expires_at <= now();
 if not probe_only and not exists (
   select 1 from public.social_posts
   where (status='queued' and due<=now())
      or (status='running' and updated_at<now()-interval '10 minutes')
 ) then return null; end if;
 insert into public.social_worker_tickets(probe) values(probe_only) returning id into ticket;
 return net.http_post(
   url:='https://anemosoftcrm.vercel.app/api/meta/cron',
   headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||ticket::text),
   body:='{}'::jsonb,timeout_milliseconds:=60000);
end $$;
revoke all on function public.dispatch_social(boolean) from public,anon,authenticated,service_role;

select cron.schedule('anemosoft-social-minute','* * * * *','select public.dispatch_social()');

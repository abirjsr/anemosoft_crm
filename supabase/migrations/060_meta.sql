begin;
set local lock_timeout='3s';
create function public.meta_touch() returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now(); return new; end $$;
create table public.meta_connections (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(account_id,id),
 actor uuid not null, module text not null, token text not null, expires_at timestamptz not null, unique(account_id,module)
);
alter table public.meta_connections enable row level security;
revoke all on public.meta_connections from public, anon, authenticated;
grant select,insert,update,delete on public.meta_connections to service_role;
create trigger touch_meta_connections before update on public.meta_connections for each row execute function public.meta_touch();
create table public.meta_states (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(account_id,id),
 actor uuid not null, module text not null, nonce text unique not null
);
alter table public.meta_states enable row level security;
revoke all on public.meta_states from public, anon, authenticated;
grant select,insert,update,delete on public.meta_states to service_role;
create trigger touch_meta_states before update on public.meta_states for each row execute function public.meta_touch();
create table public.meta_assets (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(account_id,id),
 kind text not null check(kind in ('page','instagram','ads')), remote text not null, name text not null, parent text, info jsonb default '{}', unique(account_id,kind,remote)
);
alter table public.meta_assets enable row level security;
revoke all on public.meta_assets from public, anon, authenticated;
grant select,insert,update,delete on public.meta_assets to service_role;
create trigger touch_meta_assets before update on public.meta_assets for each row execute function public.meta_touch();
create table public.meta_asset_permissions (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(account_id,id),
 asset uuid not null, module text not null, token text not null, expires_at timestamptz not null, foreign key(account_id,asset) references public.meta_assets(account_id,id) on delete cascade, unique(account_id,asset,module)
);
alter table public.meta_asset_permissions enable row level security;
revoke all on public.meta_asset_permissions from public, anon, authenticated;
grant select,insert,update,delete on public.meta_asset_permissions to service_role;
create trigger touch_meta_asset_permissions before update on public.meta_asset_permissions for each row execute function public.meta_touch();
create table public.media_assets (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(account_id,id),
 path text unique not null, mime text not null, name text not null
);
alter table public.media_assets enable row level security;
revoke all on public.media_assets from public, anon, authenticated;
grant select,insert,update,delete on public.media_assets to service_role;
create trigger touch_media_assets before update on public.media_assets for each row execute function public.meta_touch();
create table public.social_posts (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(account_id,id),
 asset uuid not null, foreign key(account_id,asset) references public.meta_assets(account_id,id), request_id uuid not null, unique(account_id,request_id,asset), body text not null, link text, media uuid[] not null default '{}', zone text not null, due timestamptz not null, status text not null check(status in ('draft','queued','running','published','cancelled','dead','review')), lease uuid, attempts int default 0, container text, result text, error text
);
alter table public.social_posts enable row level security;
revoke all on public.social_posts from public, anon, authenticated;
grant select,insert,update,delete on public.social_posts to service_role;
create trigger touch_social_posts before update on public.social_posts for each row execute function public.meta_touch();
create table public.publishing_attempts (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(account_id,id),
 post uuid not null, foreign key(account_id,post) references public.social_posts(account_id,id), lease uuid unique not null, outcome text default 'running'
);
alter table public.publishing_attempts enable row level security;
revoke all on public.publishing_attempts from public, anon, authenticated;
grant select,insert,update,delete on public.publishing_attempts to service_role;
create trigger touch_publishing_attempts before update on public.publishing_attempts for each row execute function public.meta_touch();
create table public.social_conversations (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(account_id,id),
 asset uuid not null, foreign key(account_id,asset) references public.meta_assets(account_id,id), peer text not null, human boolean default false, inbound timestamptz not null, unique(account_id,asset,peer)
);
alter table public.social_conversations enable row level security;
revoke all on public.social_conversations from public, anon, authenticated;
grant select,insert,update,delete on public.social_conversations to service_role;
create trigger touch_social_conversations before update on public.social_conversations for each row execute function public.meta_touch();
create table public.social_messages (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(account_id,id),
 thread uuid not null, foreign key(account_id,thread) references public.social_conversations(account_id,id), mid text not null, body text not null, direction text not null, unique(account_id,thread,mid)
);
alter table public.social_messages enable row level security;
revoke all on public.social_messages from public, anon, authenticated;
grant select,insert,update,delete on public.social_messages to service_role;
create trigger touch_social_messages before update on public.social_messages for each row execute function public.meta_touch();
create table public.social_rules (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(account_id,id),
 asset uuid not null, foreign key(account_id,asset) references public.meta_assets(account_id,id), keyword text not null, response text not null, exact boolean default false, unique(account_id,asset,keyword)
);
alter table public.social_rules enable row level security;
revoke all on public.social_rules from public, anon, authenticated;
grant select,insert,update,delete on public.social_rules to service_role;
create trigger touch_social_rules before update on public.social_rules for each row execute function public.meta_touch();
create table public.integration_audit_logs (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(account_id,id),
 actor uuid, action text not null, target text
);
alter table public.integration_audit_logs enable row level security;
revoke all on public.integration_audit_logs from public, anon, authenticated;
grant select,insert,update,delete on public.integration_audit_logs to service_role;
create trigger touch_integration_audit_logs before update on public.integration_audit_logs for each row execute function public.meta_touch();
create index social_due on public.social_posts(due) where status='queued';
create unique index meta_single_inbox on public.meta_assets(kind,remote) where kind in ('page','instagram');
create index meta_remote on public.meta_assets(kind,remote);
create index social_history on public.social_messages(account_id,thread,created_at);
create function public.claim_social() returns setof public.social_posts language plpgsql set search_path='' as $$
declare item public.social_posts;
begin
 update public.social_posts set status='review',error='Lease expired. Check Meta before retrying.' where status='running' and updated_at<now()-interval '10 minutes';
 select * into item from public.social_posts where status='queued' and due<=now() order by due limit 1 for update skip locked;
 if found then
 update public.social_posts set status='running',lease=gen_random_uuid(),attempts=attempts+1 where id=item.id returning * into item;
 insert into public.publishing_attempts(account_id,post,lease) values(item.account_id,item.id,item.lease);
 return next item;
 end if;
end $$;
revoke all on function public.claim_social() from public,anon,authenticated;
grant execute on function public.claim_social() to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('meta-library','meta-library',false,4000000,array['image/jpeg','video/mp4']);
create function public.meta_inbound(tenant uuid, channel uuid, sender_id text, sent_at timestamptz, message_id text, content text)
returns uuid language plpgsql set search_path='' as $$
declare conversation uuid;
begin
 if sent_at>now()+interval '1 minute' then return null; end if;
 insert into public.social_conversations(account_id,asset,peer,inbound) values(tenant,channel,sender_id,least(now(),sent_at))
 on conflict(account_id,asset,peer) do update set inbound=greatest(social_conversations.inbound,excluded.inbound)
 returning id into conversation;
 insert into public.social_messages(account_id,thread,mid,body,direction) values(tenant,conversation,message_id,content,'in')
 on conflict(account_id,thread,mid) do nothing;
 if found and exists(select from public.social_conversations where id=conversation and not human and inbound<=sent_at) then return conversation; end if;
 return null;
end $$;
revoke all on function public.meta_inbound(uuid,uuid,text,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.meta_inbound(uuid,uuid,text,timestamptz,text,text) to service_role;
commit;

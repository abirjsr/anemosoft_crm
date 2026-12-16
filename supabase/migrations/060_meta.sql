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
-- Preserve migration 047, stopping if the deployed routine has diverged.
do $$
begin
 if (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='public.redeem_invitation(text)'::regprocedure) is distinct from 'b524e67143b79da66c7b6918ca392f85' then
  raise exception 'Review the existing invitation routine before migrating';
 end if;
end $$;
CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_other_members BOOLEAN;
  v_has_data BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;

  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM profiles p
  JOIN accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id
  FOR UPDATE OF p, a;

  IF v_old_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no profile' USING ERRCODE = '42501';
  END IF;

  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;

  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE account_id = v_old_account_id
      AND user_id <> v_caller_id
  ) INTO v_has_other_members;

  IF v_has_other_members THEN
    RAISE EXCEPTION 'Your account has other members; remove them or transfer ownership before joining another account'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_pending_executions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flow_runs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM pipelines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deals WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_config WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM api_keys WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM webhook_endpoints WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quick_replies WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM notifications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_documents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_chunks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM meta_connections WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM meta_states WHERE account_id = v_old_account_id AND created_at > now() - interval '10 minutes'
    UNION ALL SELECT 1 FROM meta_assets WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM meta_asset_permissions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM media_assets WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_posts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM publishing_attempts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_messages WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_rules WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM integration_audit_logs WHERE account_id = v_old_account_id AND action = 'authorized'
    UNION ALL SELECT 1 FROM ai_usage_log WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;

  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  UPDATE profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;

  UPDATE account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;

  DELETE FROM accounts WHERE id = v_old_account_id;

  RETURN v_inv.account_id;
END;
$$;
commit;

-- Disabled by default. Disconnecting the DM grant deletes its consent.
alter table public.meta_asset_permissions
  add column if not exists ai_since timestamptz;
alter table public.social_conversations
  add column if not exists ai_count smallint not null default 0 check (ai_count between 0 and 3);

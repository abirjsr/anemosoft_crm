-- Account is bound by the trusted scheduler, never by an HTTP request.
alter table public.social_worker_tickets add column if not exists ai_probe_account uuid check (ai_probe_account is null or probe);

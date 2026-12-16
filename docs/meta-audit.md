# Phase 0 · Anemosoft
Baseline main e7ba815e1d7b7479b8eeea26fe7f98dac4660099, verified full Git bundle. Clean npm ci with a local Windows Rolldown binary supplement. 158 Vitest files, 1695 passing tests. This is a source backup only. Verify a restorable Supabase snapshot and Storage backup before applying SQL.

## Architecture
Next 16.3.8 App Router and React 19, next-intl with four catalogs, Tailwind 4 and Base UI. DashboardShell and layout sidebar under src. Supabase SSR auth refreshes in middleware. getCurrentAccount reads the profile and account, requireRole enforces viewer, agent, admin and owner. Cookie APIs coexist with key-based /api/v1 and separate MCP tooling. Existing automations and flows have cron endpoints. Docker support and GitHub workflows are tracked. No vercel.json in main. Production runtime settings and deployed revision are unverified.

## Data
Read-only catalog inspection of active wcrm on PostgreSQL 17 found 37 public tables with RLS enabled. The separate anemosoft project is inactive. Confirm the Vercel URL points to wcrm. Repository migrations through 059 include gaps 050 and 056. accounts.id and profiles.account_id/account_role already model organizations and membership. Existing domains cover invitations, presence, notifications, pipeline deals, contacts/tags/custom fields, conversations/messages/reactions, pending statuses, templates, broadcasts/recipients, quick replies, automation executions, flows, API keys, outbound webhooks, AI settings/knowledge/usage and WhatsApp. Table names match. Catalog checks do not establish every function or policy is identical.

## Meta
whatsapp_config includes account_id, WABA and phone IDs, encrypted access token, verify token, registration, subscription and mirroring state. src/lib/whatsapp/meta-api.ts pins v21.0. /api/whatsapp/webhook verifies signatures with potentially multiple app secrets and routes by phone. Config, health, send, media, broadcast, reaction and template endpoints must stay intact. No separate social OAuth or ads service found. Confirm deployed Tech Provider setup independently. Do not rotate ENCRYPTION_KEY or repoint this callback.

## Migration and risk
1. Add service-only RLS tables linked to accounts, typed Graph transport and feature gate. No WhatsApp backfill.
2–5. Add state-bound Facebook Login and Page selection, persistent publishing queue, linked professional profiles and staged Instagram publishing.
6. Separate signed webhook and scoped inbox, explicit takeover and user-initiated replies.
7–8. Add read and write ads scopes independently, paused creation, spend confirmations, reporting and dashboard.
9. Exercise SQL on disposable Postgres, regression checks and preview with test assets before enabling production.
Risks include service-role bypass, duplicate remote writes after timeouts, wrong app secret in multi-app deployments, stale tokens, review rejection, task limits and spend. Scope queries by authenticated account, quarantine ambiguous sends, require explicit app version and gate live functionality. Roll back by disabling new routes and reverting the application. Retain new rows for reconciliation. No remote mutation in this audit.

# Anemosoft · Meta marketing rollout
Release candidate for the existing abirjsr/anemosoft_crm repository. No production migration, external publishing, ad activation or deployment was performed. The source ZIP includes the whole updated repository without .git. The patch is the same change against e7ba815e1d7b7479b8eeea26fe7f98dac4660099. Use one delivery method. The Git bundle contains the phased history and original main. Treat it as private source.

## 1. Review the feature branch
From a clean checkout of the existing CRM, use the downloaded patch or fetch the branch from the local bundle. For example, with the bundle in the parent directory run

```sh
git fetch ../Anemosoft.bundle refs/heads/feature/meta-marketing:refs/heads/feature/meta-marketing
git switch feature/meta-marketing
git diff --stat e7ba815 HEAD
npm ci
npm test
npm run typecheck
npm run lint
npm run build
```

Use the final tree as one release. Intermediate commits are development checkpoints. Do not apply intermediate SQL. Supply the usual build-time Supabase environment. The Windows test machine needed the matching optional Rolldown binary @rolldown/binding-win32-x64-msvc@1.2.14 outside the project. Production dependencies and lockfile are unchanged.

## 2. Supabase SQL
The active wcrm database matched the repository. Match its project ref to NEXT_PUBLIC_SUPABASE_URL in the existing Vercel project before changes. The inactive project named anemosoft was not used. Confirm a restorable database backup and separate Storage backup. Test on a staging copy with migrations through 059 first.

Open Supabase SQL Editor, start a new query, paste the **entire contents of 060_meta.sql** and run once as the project database administrator. The same script is tracked at supabase/migrations/060_meta.sql. Do not combine SQL Editor execution with a second CLI replay. Keep your migration ledger in sync with your existing workflow. No need to rerun historical migrations. The transaction has a three-second lock timeout. A failure aborts the transaction. Resolve conflicts or drift before retrying. Do not bypass the invitation-function checksum.

The migration creates 11 service-only RLS tables, indexes, functions, triggers and a private meta-library bucket. It extends the empty-account check in redeem_invitation from migration 047. Local identity and WhatsApp records remain unchanged. No existing table is dropped or recreated. Before release, run the following verification queries.

```sql
select tablename, rowsecurity,
 has_table_privilege('authenticated', 'public.' || tablename, 'select') as browser_select
from pg_tables where schemaname='public' and tablename in
('meta_connections','meta_states','meta_assets','meta_asset_permissions','media_assets',
 'social_posts','publishing_attempts','social_conversations','social_messages',
 'social_rules','integration_audit_logs');
select id, public, file_size_limit from storage.buckets where id='meta-library';
select has_function_privilege('authenticated','public.claim_social()','execute');
```

Expect 11 rows with RLS true and browser_select false, one private bucket and false for the last check. The disposable rehearsal uses a minimal accounts, invitation and storage fixture. To repeat it in a throwaway checkout install @electric-sql/pglite@0.6.3 with npm install --no-save --package-lock=false, then run node supabase/ci/meta-rehearsal.mjs. It runs entirely in memory.

## 3. Existing Vercel project
Keep the domain and all existing variables. Verify the current META_APP_ID, META_APP_SECRET, ENCRYPTION_KEY, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY. The first secret in a comma-separated list must belong to the reused social app. Do not reorder or rotate WhatsApp secrets during this release. If the first secret does not match, keep the marketing feature off until separately configured.

| New or reused setting | Value |
| --- | --- |
| NEXT_PUBLIC_META_ENABLED | Set false and rebuild to disable. If unset, only the Vercel production build with VERCEL_PROJECT_PRODUCTION_URL equal to anemosoftcrm.vercel.app enables Marketing by default. Set true explicitly for staging Preview. |
| META_SOCIAL_ORIGIN | Exact HTTPS origin. The designated production deployment defaults to https://anemosoftcrm.vercel.app. Preview also accepts its exact Vercel branch and deployment hosts. |
| META_SOCIAL_VERSION | The designated production deployment defaults to v25.0. Verify app support and set an explicit version when needed. Independent of WhatsApp. |
| META_APP_ID | The social login dialog and token exchange use the server setting first. Only Anemosoft production falls back to public App ID 29516408797990028 from src/lib/meta/anemosoft.public.json. The matching META_APP_SECRET must be configured separately on the server. |
| META_FACEBOOK_CONFIG_ID | Optional server override for Facebook Page publishing. Anemosoft production uses public configuration ID 2141600226471267 by default. Use a matching user-token configuration in staging. Never use the WhatsApp signup ID. |
| META_SOCIAL_VERIFY_TOKEN | Fresh random secret for the new webhook verification only |
| CRON_SECRET | Reuse existing value if configured, otherwise set a high-entropy server-only secret. |
| META_ALLOW_SPEND | Leave unset. Only set true after separate spending review. Activation and existing budget edits still require confirmation. Creating a paused ad set with a budget requires confirmation. |

Keep secrets out of client variables and source. For preview use isolated test credentials and an exact stable HTTPS preview origin. Verify preview protection allows Meta callbacks without sharing credentials. Never point a preview worker at live jobs.

Configure **one scheduler**. Merge the crons entry in docs/vercel.meta.example.json into root vercel.json if your plan supports one-minute triggers. Keep other schedules. Alternatively configure an external scheduler on a minute cadence using authenticated GET /api/meta/cron with Authorization header Bearer followed by a space and the CRON_SECRET value. The example is deliberately inactive in the source tree to avoid changing existing deployment schedules. Review [Vercel cron management](https://vercel.com/docs/cron-jobs/manage-cron-jobs) and [frequency limits](https://vercel.com/docs/cron-jobs/usage-and-pricing). No scheduler means queued posts will wait indefinitely.

## 4. Reuse the Meta app
Register the exact Facebook Login redirect https://anemosoftcrm.vercel.app/api/meta/callback and the corresponding preview URI. Configure Page and Instagram message events on https://anemosoftcrm.vercel.app/api/meta/webhook using the new verification secret. Do not change /api/whatsapp/webhook. Ensure existing app subscriptions are compatible before connecting any production Page. Test Page subscription fields in development mode. Instagram uses Facebook Login for linked Business or Creator profiles.

| Feature | Requested permissions |
| --- | --- |
| Facebook publishing | pages_show_list, pages_read_engagement, pages_manage_posts |
| Linked Instagram publishing | pages_show_list, pages_read_engagement, instagram_basic, instagram_content_publish |
| Messenger | pages_show_list, pages_manage_metadata, pages_messaging |
| Instagram inbox | pages_show_list, pages_manage_metadata, pages_read_engagement, instagram_basic, instagram_manage_messages |
| Businesses, reports, changes | business_management, ads_read, ads_management respectively, separate authorization steps |

Facebook Page publishing uses config_id when configured and checks all three grants on return. Other modules continue using explicit scopes. Verify endpoint availability for your app type. Official examples include [Facebook Pages](https://www.postman.com/meta/facebook/documentation/r56bjfd/facebook-api), [Instagram](https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api), [Messenger](https://www.postman.com/meta/messenger-platform-api/documentation/iyp204x/messenger-platform-api) and [Marketing API](https://www.postman.com/meta/facebook-marketing-api/overview).

## 5. App Review and staging demonstration
- Confirm business verification, app domains, valid privacy policy, terms, data deletion instructions or callback, retention procedure, reviewer access and test assets. Request Advanced Access separately where required. Existing WhatsApp status does not grant social or Marketing access.
- Record each permission from sign-in through the exact feature using test users. In Marketing → Integrations choose a module, authorize, return, choose that same module again, list assets and connect selected items. Demonstrate denied grants, expiry, reconnect, access check and disconnect. Business managers are discovery-only.
- As two unrelated test tenants verify cross-account IDs fail. Repeat as viewer, agent and admin. Confirm WhatsApp login, template sync, webhook receipt and reply with test numbers. Verify a user with nonempty personal account cannot lose data by accepting an invitation.
- Draft, preview, edit and schedule content. Run the worker twice and verify one result per destination. Exercise Facebook text, link, JPEG and MP4 and eligible Instagram JPEG, carousel and Reel formats. Verify status in Meta itself. A Facebook video ID represents acceptance and processing may still fail.
- Send an inbound message from a test user. Show history, keyword response, duplicate delivery suppression, takeover, AI draft with human approval and expired-window rejection. AI drafts send recent messages to the configured account provider. Confirm consent and retention before enabling it.
- With test ad accounts only, show business discovery, reporting date ranges, spend and campaign performance. Authorize reporting and management on the same ad account. Create only paused test objects. Show and cancel the activation dialog. Never enable delivery for review tests. Review each placement and budget in Meta.
- After approval, repeat the staging checks, migrate the confirmed live database, deploy to the existing Vercel project with the flag off, then enable and rebuild for rollout. Monitor errors and verify WhatsApp before and after. Keep spending disabled until independently approved.

## 6. Operations and limitations
- The social_posts row is both post and job, with one row per target and request UUID. It holds media references, processing state and lease. The worker claims up to ten per invocation using SKIP LOCKED. Rate-limit retries back off exponentially. Stale leases enter review after ten minutes on the next claim. Check remote posts before manual retry. A timeout after submission cannot guarantee exactly-once delivery. Inspect publishing_attempts and integration_audit_logs with restricted operator access.
- New messages are deduplicated by conversation and Meta message ID. The inbox handles text and attachment placeholders. Rules use first-match exact or substring checks. Failed automated replies are audited for manual intervention. No bulk sends. The send path enforces a conservative window just under 24 hours.
- Page and Instagram identities are reserved to one tenant for unambiguous webhook routing. Disconnect removes local asset grants. It retains history, account-level encrypted authorization and the reservation. Remote revocation, ownership transfer, data deletion and retention require operator procedures. Never remove the entire Meta app subscription to disconnect a social asset. Existing ads can keep spending in Meta after disconnect or rollback.
- Asset permissions use conservative user-token expiry. Reauthorize, rediscover and reconnect to renew. Access checks read object identity and do not guarantee write permission. Ads and insights are retrieved live. There is no historical warehouse. Ads support traffic and awareness, ad-set daily budgets in minor units, platform selection and JPEG link creatives. Confirm eligibility and special-category requirements in Meta. Never use this flow for special-category campaigns.
- The new workspace is English with a localized navigation entry. The existing WhatsApp dashboard remains separate. Billing and subscription processing are not implemented. Calendar display uses browser time, with local or UTC scheduling. The workspace limits lists to 500 recent posts and files, 200 conversations and 100 messages per selected thread. Media is capped at 4 MB, with MIME and signature checks only. Plan direct signed uploads and deeper inspection before large video use.
- Rollback by stopping the new schedule, disabling the feature and rebuilding or restoring the prior deployment. Check pending deliveries and active ads separately in Meta. Preserve the tables, credentials and audit records for investigation. Restore only from verified backups if necessary.

## 7. Phase record
The numbered migration above consolidates all phases. All phases use the deployment order above. No secrets or approvals are bundled. Each development checkpoint ran focused WhatsApp and marketing tests. The final checks supersede intermediate results.

| Phase | Principal paths and changes | Focused tests passed | Required setup |
| --- | --- | ---: | --- |
| 0 | docs/meta-audit.md and Git backup | 1695 baseline | Existing configuration |
| 1 | supabase/migrations/060_meta.sql, src/lib/meta/core.ts and meta.test.ts | 605 | Service role, encryption key and social version |
| 2 | src/lib/meta/oauth.ts and src/app/api/meta routes | 607 | Origin, flag, app credentials and Facebook grants |
| 3 | posts.ts, cron route, media and queue | 609 | Scheduler, CRON_SECRET and Page publishing |
| 4 | oauth.ts linked profiles | 610 | Instagram publishing grant |
| 5 | posts.ts staged containers | 611 | Same grants and worker |
| 6 | dm.ts, webhook route and meta_inbound SQL | 613 | Message grants, verification token, optional AI |
| 7 | ads.ts, oauth.ts and API | 614 | Business and ad grants, spending disabled |
| 8 | src/app/(dashboard)/marketing, sidebar, middleware and messages | 614 | Preview feature flag |
| 9 | Invitation safeguard, role tests, health checks, spending gate, SQL rehearsal, rollout and cron example | 1711 full | Review, staging and production checks remain external |

Final verification on Windows with Node 26.14.0 included TypeScript, production build with dummy public Supabase configuration, 160 Vitest files, lint with 40 warnings and zero errors, plus PostgreSQL fixture checks for cross-tenant foreign keys, duplicate job keys, claim locking, duplicate messages, takeover and restricted browser roles. Local production smoke tests returned a login redirect for /marketing, 403 for unauthenticated cron and unsigned webhook, and 400 for missing origin. No authenticated browser walkthrough, live OAuth, live messaging, real media processing, live spending or production deployment was verified.

### Supabase scheduler for anemosoftcrm.vercel.app
For production with 060 installed, deploy the POST worker before applying 061_social_scheduler.sql once. Use this instead of an external cron. Only the database scheduler issues 90-second single-use tickets. Due jobs and expired leases cause a worker request. Drafts stay in the database. To check connectivity without publishing run `select public.dispatch_social(true);` as postgres and check the returned request ID in net._http_response for HTTP 200 and a true probe. Check cron.job_run_details for actual runs. Pause via `select cron.alter_job(jobid,active := false) from cron.job where jobname='anemosoft-social-minute';`. Already dispatched work may still complete.

### Instagram DM setup
Use the Instagram webhook object and subscribe to messages at https://anemosoftcrm.vercel.app/api/meta/webhook/instagram. Preserve the WhatsApp and Page callbacks. Use the separately delivered Instagram verification token for Anemosoft. To rotate, set META_INSTAGRAM_VERIFY_TOKEN on the server, redeploy and verify again. Other installations require their own variable. All inbound POST requests still require the Meta App signature.

In Integrations authorize Instagram DMs separately and connect the linked account. Keep Automation rules empty for inbound testing. Send a DM from a second eligible account and refresh Social inbox. Never paste credentials into chat or commit the token file.

### Instagram comment to DM

Apply 062 after 060 and 061. The existing minute worker also picks up queued comment replies. Check delivery statuses before a manual resend. Timeouts go to review to avoid duplicates. This migration targets the existing Anemosoft production callback. For another installation change the scheduler URL in both 061 and 062 first.

1. In the Meta Instagram webhook object enable comments alongside messages. Leave the existing Instagram callback and WhatsApp callback in place. Check access to instagram_manage_comments and instagram_manage_messages with Meta before onboarding other businesses.
2. In Marketing → Integrations choose Instagram comments + DM, authorize the linked account, then list and connect the profile. Existing DM and publishing grants remain separate.
3. In Automation rules select the account and load recent posts or enter a numeric media ID. Blank targets all posts and Reels. Enter exact keywords separated by commas, the DM and an HTTPS destination. Optional public replies use one variation per line. AI drafts use the configured provider and can be edited before enabling.
4. Test the draft locally in the preview, save paused, then explicitly enable only after reviewing the exact audience and content. For a live test use a dedicated post and a unique keyword from an eligible test account. Refresh to inspect leads, DM confirmations, public replies and link opens among the latest 500 matches.
5. Pausing stops unsent work when the worker checks the rule. In-flight requests may complete. Deleting a paused rule removes its delivery history and disables tracked links. A confirmed click is counted once per delivery after Continue. Treat Instagram handles and IDs as personal information and restrict access and retention accordingly.

One top-level match per commenter per post per rule. The most specific matching rule takes precedence, then the oldest. Human takeover suppresses sending. Private replies are addressed by comment ID. A public reply is attempted only after Meta confirms the DM. No automatic second DM is scheduled. A later inbound DM can trigger separate direct message rules.

### Facebook Page Messenger and comment replies

The Page object uses https://anemosoftcrm.vercel.app/api/meta/webhook/facebook with its own private Facebook verification token. Keep the Instagram and WhatsApp callbacks. If the Page object already has another integration, check its owner before replacing the callback. To rotate the verification token set META_FACEBOOK_VERIFY_TOKEN in the production environment and reverify. Keep tokens out of source control.

1. Configure the Page webhook fields messages and feed. Grant pages_messaging, pages_manage_metadata, pages_show_list, pages_read_engagement, pages_read_user_content and pages_manage_engagement for the combined connection. Check app review and access levels for use outside app roles.
2. Use Marketing → Integrations → Facebook Messenger + Comments. Authorize, list and connect a Page by ID. This registers both grants for that Page and retains other subscribed fields. Messenger only is also available separately.
3. Test a new incoming Page message from an eligible secondary account in Social inbox. For comments, select the Page in Automation rules and load its published posts. Pick a dedicated test post, enter an exact keyword, DM and HTTPS URL. Save paused. Review the audience before enabling. A top-level matching comment queues one private reply. Optional public replies follow successful delivery. Existing direct message rules are separate.
4. Existing 060–062 tables and the worker support both networks. The ig_comment tables are scoped to the tenant and asset. Never route jobs based on display names. Check Comment leads and verify the private reply in Messenger. No live automation is enabled by deployment.

# Front Desk Facebook connection handoff — December 2, 2026

## Current truth
- The first approved organic image/caption was published manually through Meta Business Suite. Public Page: https://www.facebook.com/profile.php?id=61596812626158.
- Matching profile mark and cover are now saved on only Ebenova Front Desk. The user selected and saved the profile; Windows computer-use confirmed the success notice and visually checked the circular crop. The cover was selected from `C:/Users/Itadmin/Documents/Codex/Ebenova-Facebook-Images/cover.png`, uploaded, saved and visually verified. Saved cover URL: https://www.facebook.com/photo/?fbid=122107752297560420&set=a.122107752453560420 . The Page's normal Edit cover photo control returned after saving. The extension still timed out; the supported Windows `@oai/sky` method succeeded using screenshot-grounded controls and native picker keyboard input.
- Insights growth staging includes a tested identity-only Meta adapter and a separate simulated approval/scheduling workflow. No Meta token, new app grant or real publishing worker exists. All real publish/send routes remain absent. See [the scheduling runbook](SCHEDULING_STAGING_RUNBOOK.md) for simulated states and release evidence.
- Existing production Insights, Front Desk, Nigerian Page, clients and demo routing remain unchanged. No subscriptions or ads purchased.

## Confirmed external blocker
The signed-in Meta for Developers identity is Olumide Akinsola. Opening the official app dashboard redirected to https://developers.facebook.com/account_status/error/ with "You cannot access this service." Its official support link, https://developers.facebook.com/account_status/disputes/ , explicitly shows **Developer account suspended**, **Platform Term 7.e.i.2 — Negatively impacting platform, products, data, or users**. No specific app or incident was identified on this screen. History says no past submissions.

The appeal form asks whether the violation is understood and whether necessary changes have been made, and offers supporting-document upload. Following owner-authorized mail review and explicit submission approval, the factual appeal was submitted once. Meta history confirms **December 2, 2026 at 21:04 MST — In review**. It selected "No, I don't understand" and "No, I have not", included the approved factual letter and clarification request, and uploaded no attachments. No verified fix was claimed. No case ID was shown. Local owner-review evidence and confirmation are under the workspace outputs/meta-appeal-2026-12-02 folder; don't upload them incidentally.

The account remains suspended pending review. No new app, token or Page grant was created; do not evade the suspension with another identity. Complete official restoration before resuming the API connection. Existing Page publishing itself still works (the branding was saved before inspecting this account restriction).

## Prerequisites for actual connection
1. Preserve the completed Page branding and existing published post; neither needs uploading again. Wait for official developer-account restoration.
2. Inspect the owner's Meta developer apps/business assets. Reuse a suitable owner-controlled app only if its scope and ownership match; otherwise prepare a dedicated Insights app. Never reuse another product's token.
3. Review the displayed terms and exact permissions before any access grant. Pages publishing documentation names `pages_manage_posts` and `pages_read_engagement`; Page selection may require `pages_show_list`. Request only permissions actually required by the chosen endpoint/login flow. Do not request ad-account, advertising, inbox or other Page access. Meta documentation has differing permission lists across its guides; verify the actual app dashboard, app mode and review requirements. Do not promise public multi-customer onboarding from an internal app-role test.
4. Select only **Ebenova Front Desk**. Provider-verifiable API identity expected from the observed Business Suite asset is **1535057569681552**, exact name **Ebenova Front Desk**. Public profile ID is **61596812626158**. A mismatch must be investigated, not bypassed or retargeted to the Nigerian Page.
5. After exact access/storage approval, transfer the Page token privately into `GROWTH_FACEBOOK_PAGE_TOKEN` on only the isolated growth staging service. No key in chat, source, CLI arguments, screenshots or persistent local files. No token-entry HTTP endpoint was added.
6. Run `GROWTH_STAGE_MODE=staging node scripts/check-growth-facebook.js` inside that service. It performs one GET to the fixed Graph API `/me` identity endpoint, no redirects or writes. The protected HTTP equivalent is POST `/api/growth/facebook/connection/check` with an empty object, existing session, same origin and CSRF token. GET `/api/growth/facebook/connection` reports in-memory connection state without calling Meta.
7. `identityVerified=true` is **not publishing readiness**. A successful read does not verify token expiry, posting scopes or an external write. `publishingEnabled` always stays false in this slice.

## Approval and scheduling implementation still required
Bind the final reviewed PNG's SHA-256, full caption/source credits, alt text, exact Page and scheduled UTC time to an explicit approval record. Current `reviewed` draft status is not publication approval; edits invalidate the record. Failed Cloudflare samples must never be auto-selected. Publish/schedule only through a restricted adapter with no ad endpoint, record returned post/photo IDs and verify their Page/message/media/time/permalink. Mark timeouts or uncertain writes for reconciliation and do not automatically repeat a POST. Use Meta scheduling (documented 10 minutes to 30 days ahead), not recurring browser polling. Test the full pipeline with a fake provider before the first separately approved real post. Provide disconnect/cancel-before-dispatch behavior and token-expiry alerts.

## Verification and release
No new package, Redis key or ledger migration. Existing draft-only health and distribution gates stay unchanged. Adapter tests cover absent credentials, exact Page matching, fixed HTTPS host, bearer header, redirect refusal, secret-safe errors, response bounds, concurrency and invalidation after failed recheck. HTTP tests cover session/origin/CSRF, override rejection and absent publish route.

Baseline full suite on Node22 has an unrelated existing `sendOutboundWebhook: respects timeout` failure: remote test returned `fetch failed` instead of timeout/abort. It reproduced before these edits. Do not claim a green full release or deploy this branch as production-ready.

Current focused regression: 63 growth tests passed, zero failures on Node22.23.5. Syntax checks and `git diff --check` passed. No real Meta token or request was used.

Rollback: no hosted changes to roll back. Remove only this preparation's new adapter/routes/runtime injection if abandoning it; retain existing growth state, media, quotas and credentials. If deployed later, remove the staging-only Meta token and repin the previous staging commit; no production token or Page permissions should be altered incidentally.

Official references checked December 2: https://developers.facebook.com/documentation/pages-api/posts and https://developers.facebook.com/documentation/pages-api/getting-started .

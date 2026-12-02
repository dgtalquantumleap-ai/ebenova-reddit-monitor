# Insights growth desk — staging handover

Verified December 2, 2026. Draft PR: https://github.com/dgtalquantumleap-ai/ebenova-reddit-monitor/pull/98. Not merged into main.

## Open the desk

https://insights-growth-staging-staging.up.railway.app/

The Chrome handover tab is signed in for 30 minutes. Later sign-ins use `GROWTH_ACCESS_PASSWORD` from the new staging service's private variables. Its local private copy is `.superpowers/staging-access.json` in this checkout; never commit it or send its contents in chat. This is one internal operator, not customer onboarding or staff SSO.

Railway project: `Ebenova Insights Growth Staging` (`e66d82fa-8946-4b97-9b4d-cedfbb15a0d3`). Environment: `staging` (`5b93b0c9-1fc2-4d7a-8118-9b1e9b9b65f6`). Service: `insights-growth-staging` (`86cdcba0-86c6-45d1-9f8d-82c34d97350c`). Dedicated 500 MB volume `growth-staging-data` (`271215a9-3394-43c9-99c0-2e6f66187a0f`), mounted `/data`; exactly one us-west2 replica. State: `/data/growth/state.json`.

Last verified deployed code: `9ea849981949339471469947215bd49e0a7c6ccc`, deployment `2de0507a-f6c3-47e4-ade3-14eedd3251a5`, SUCCESS. The service is pinned, so later documentation commits do not deploy themselves.

## Use

1. Review/select the owned website snapshots, or add a first-party note with its permission affirmation. Do not enter customer contact details or private conversations. Mark invented scenarios as synthetic.
2. Prepare a pack: three social drafts (LinkedIn, Facebook, Instagram), themes separating interpretation and buyer hypotheses, and one website improvement brief. The service has no collector, publisher, outreach or billing connection.
3. Check every claim and cited source, edit one draft at a time, and save its review. Save before editing a sibling draft because saving reloads the pack. Reviewed does not mean independently verified or published.
4. All content remains internal. Copying a draft is optional and does not authorize sending it. No content was distributed during testing.

Starting evidence is curated Ebenova website information, not discovered buyer complaints. Owner notes are self-attested, not independently verified. A useful next content-quality step is to add permission-confirmed buyer research; automated third-party discovery, search analytics, publishing and outreach remain outside this release.

## Evidence and execution controls

- Exact owned-domain source URLs only; no arbitrary fetch/RSS/scraper endpoint. Reddit remains disconnected.
- Fixed internal workspace, password sessions, same-origin mutations and CSRF checks.
- Provider attempts are reserved durably before access; five total per installation, 2,400 output tokens each, no provider fallback or automatic retries. This is not a guaranteed dollar spending cap.
- One accepted pack is saved: `9072d521-75ae-4612-bc0f-c06f467a4102`. Attempt count is two: the first provider response failed the output contract; the second passed after explicit bounds were added to the prompt. The first response was not retained because diagnostics had not yet been added. Its precise rejection reason cannot be reconstructed; logs established that the provider itself responded successfully. Subsequent invalid outputs are quarantined with safe contract diagnostics and cannot enter the review queue.
- Duplicate concurrent requests and completed retries do not generate another pack. Uncertain/incomplete attempts are retained and fail closed. The browser retains pending request identity across refresh.
- Corrupt/inconsistent state, expired evidence, unknown citations and missing hosted volume fail closed. A failure appears in the UI/audit. No email alerts are wired because sending is excluded.

## Verification

Full suite: 944 tests, 943 passed, zero failed, one pre-existing skip. Includes authentication/CSRF, scope rejection, source permission/PII screening, provider failure, malformed output, concurrency, quota consistency, restart behavior and review version conflicts. No packages added.

Chrome: local synthetic provider fixture exercised generation, saved review and reload; 390 × 844 mobile viewport had no horizontal overflow. Hosted Chrome sign-in then showed the real Groq pack, three draft editors, source links, unverified-claim labels and attempt count 2/5.

Hosted API: public health 200, unauthenticated state 401, unknown evidence rejected, publishing/send/search/billing endpoints 404. Two simultaneous requests returned 200/409 and one saved pack. A controlled restart preserved the same pack and quota. Replaying completed requests after restart returned cached results (200/200) without a new model call.

Independent review completed; important findings fixed with regression tests. Deferred minor limitations: sibling unsaved edits are lost on save/reload, and failed-login throttling is global for this single internal staging desk. Citation presence does not prove factual entailment; generated website recommendations may repeat information already on the source page and need editorial review. Not production-ready multi-tenant marketing automation.

## Deployment and rollback

Use the feature branch `feat/insights-growth-drafts`; never repoint production Insights or Front Desk at this staging service. Start command is `node growth-staging.js`; the legacy launcher is also guarded to run only this entry point if explicitly given `GROWTH_STAGE_MODE=staging`. No Redis, Stripe, Resend, Twilio or publishing credentials exist on this service.

Pause drafting: set only this service's `GROWTH_LIVE_AI_ENABLED=false` and redeploy. Stop hosting: stop/disconnect only this new staging service, retaining its volume for inspection. Do not delete state to reset the quota. Restore a known-good state copy if corruption is reported; do not initialize a blank file over evidence. A tested automatic backup program is not part of this staging release.

Production Insights remained on deployment `82ea2088-bec3-4983-b98f-ae4295d828e4` from November 26; its source remains main and there are no staged changes. The earlier unused draft volume in its project was discarded without provisioning. Front Desk services, existing clients, bookings and demo routing were not changed.

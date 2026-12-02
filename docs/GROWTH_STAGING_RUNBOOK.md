# Insights growth desk — staging handover

Verified December 2, 2026. Draft PR: https://github.com/dgtalquantumleap-ai/ebenova-reddit-monitor/pull/98. Not merged into main.

## Open the desk

https://insights-growth-staging-staging.up.railway.app/

The Chrome handover tab is signed in for 30 minutes. Later sign-ins use `GROWTH_ACCESS_PASSWORD` from the new staging service's private variables. Its local private copy is `.superpowers/staging-access.json` in this checkout; never commit it or send its contents in chat. This is one internal operator, not customer onboarding or staff SSO.

Railway project: `Ebenova Insights Growth Staging` (`e66d82fa-8946-4b97-9b4d-cedfbb15a0d3`). Environment: `staging` (`5b93b0c9-1fc2-4d7a-8118-9b1e9b9b65f6`). Service: `insights-growth-staging` (`86cdcba0-86c6-45d1-9f8d-82c34d97350c`). Dedicated 500 MB volume `growth-staging-data` (`271215a9-3394-43c9-99c0-2e6f66187a0f`), mounted `/data`; exactly one us-west2 replica. State: `/data/growth/state.json`.

Last verified deployed code: `2263aa1c1c36055ebab4b32213fe726f6c797470`, deployment `17e52211-535a-400a-a0bd-48b8454d0794`, SUCCESS. The service is pinned, so later documentation commits do not deploy themselves.

## Use

1. Click **Find salon problems** for one reviewed CC BY 4.0 aggregate research source. It ranks website-information gaps and suggests product plus the top two research topics. Review its sample/limits. Alternatively select owned snapshots or permission-confirmed first-party notes. Do not enter contact details or private conversations. Mark invented scenarios as synthetic.
2. Prepare a pack: three social drafts (LinkedIn, Facebook, Instagram), themes separating interpretation and buyer hypotheses, visual briefs (not generated images) and one website improvement brief. The service has no publisher, outreach or billing connection.
3. Check every claim and cited source, edit one draft at a time, and save its review. Save before editing a sibling draft because saving reloads the pack. Reviewed does not mean independently verified or published.
4. All content remains internal. Copying a draft is optional and does not authorize sending it. No content was distributed during testing.

Starting evidence is curated Ebenova information plus discovered aggregate research, not discovered buyer complaints. The reviewed source is [Clikiti's October 2026 salon audit](https://clikiti.com/research/salons), licensed CC BY 4.0. Its nonrandom 193-US-site sample does not establish Canadian prevalence, individual business need, lost sales or buyer intent. Only four aggregate findings are retained; scanned-business identities/contact data are not imported. Owner notes remain self-attested. Wider sources, search analytics, publishing and outreach remain outside this release.

## Evidence and execution controls

- Curated owned-domain facts and one pinned public JSON endpoint only; redirects, unexpected license/schema, oversize/non-JSON and stale/future publication fail closed. No arbitrary fetch/RSS/scraper endpoint. Reddit remains disconnected.
- Discovery has its own durable three-attempt ledger. It does not use the AI budget. Repeated requests/content are deduplicated; evidence retains dates, scope, license and normalized fingerprints. Research-driven drafts must also cite product evidence. Copy adds required attribution.
- Fixed internal workspace, password sessions, same-origin mutations and CSRF checks.
- Provider attempts are reserved durably before access; five total per installation, 2,400 output tokens each, no provider fallback or automatic retries. This is not a guaranteed dollar spending cap.
- Two accepted packs are saved: original `9072d521-75ae-4612-bc0f-c06f467a4102` and research-led `561467b4-c9b0-4781-85c0-2876b66a8dcc`. Attempt count is three (two accepted, one original rejection); discovery checks 1/3. The first response was not retained because diagnostics had not yet been added. Its precise rejection reason cannot be reconstructed; logs established that the provider itself responded successfully. Subsequent invalid outputs are quarantined with safe contract diagnostics and cannot enter the review queue.
- Duplicate concurrent requests and completed retries do not generate another pack. Uncertain/incomplete attempts are retained and fail closed. The browser retains pending request identity across refresh.
- Corrupt/inconsistent state, expired evidence, unknown citations and missing hosted volume fail closed. A failure appears in the UI/audit. No email alerts are wired because sending is excluded.

## Verification

Full suite: 956 tests, 955 passed, zero failed, one pre-existing skip. Includes authentication/CSRF, scope rejection, source permission/PII screening, source parsing/size/redirect/license changes, provider failure, malformed output, concurrency, quota consistency, retained state and review version conflicts. No packages added.

Chrome: local synthetic provider fixture exercised generation, saved review and reload; 390 × 844 mobile viewport had no horizontal overflow. Hosted Chrome sign-in then showed the real Groq pack, three draft editors, source links, unverified-claim labels and attempt count 2/5.

Discovery extension: local Chrome verified four findings, suggested focus, visual briefs, copied attribution and saved review. Hosted live discovery and Groq generation passed; old pack/quota survived the code deployment, and completed retries consumed no new attempts. Three model drafts needed editorial correction to remove unsupported claims about customer confusion/daily friction and to add concrete tips. Corrected drafts were saved and read back, without new model calls; claims remain unverified and distribution stays off. The updated hosted page was opened in Chrome but deployment expired its session; no signed-in hosted visual check of the new pack is claimed. Sign in again to review it.

Hosted API: public health 200, unauthenticated state 401, unknown evidence rejected, publishing/send/search/billing endpoints 404. Two simultaneous requests returned 200/409 and one saved pack. A controlled restart preserved the same pack and quota. Replaying completed requests after restart returned cached results (200/200) without a new model call.

Independent review completed; important findings fixed with regression tests. Deferred minor limitations: sibling unsaved edits are lost on save/reload, and failed-login throttling is global for this single internal staging desk. Citation presence does not prove factual entailment; generated website recommendations may repeat information already on the source page and need editorial review. Not production-ready multi-tenant marketing automation.

Discovery freshness limit: unchanged source findings retain their original observedAt. After 90 days generation will stop until explicit refresh behavior is implemented, even if the underlying edition is still within its one-year validity. Do not reset storage/budgets to bypass this. The current source is content research, not an always-on complaint or sales-lead feed.

## Deployment and rollback

Use the feature branch `feat/insights-growth-drafts`; never repoint production Insights or Front Desk at this staging service. Start command is `node growth-staging.js`; the legacy launcher is also guarded to run only this entry point if explicitly given `GROWTH_STAGE_MODE=staging`. No Redis, Stripe, Resend, Twilio or publishing credentials exist on this service.

Pause drafting: set only this service's `GROWTH_LIVE_AI_ENABLED=false` and redeploy. Stop hosting: stop/disconnect only this new staging service, retaining its volume for inspection. Do not delete state to reset the quota. Restore a known-good state copy if corruption is reported; do not initialize a blank file over evidence. A tested automatic backup program is not part of this staging release.

Production Insights remained on deployment `82ea2088-bec3-4983-b98f-ae4295d828e4` from November 26; its source remains main and there are no staged changes. The earlier unused draft volume in its project was discarded without provisioning. Front Desk services, existing clients, bookings and demo routing were not changed.

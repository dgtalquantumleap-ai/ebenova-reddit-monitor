# Insights growth desk — staging handover

Verified December 2, 2026. Draft PR: https://github.com/dgtalquantumleap-ai/ebenova-reddit-monitor/pull/98. Not merged into main.

## Open the desk

https://insights-growth-staging-staging.up.railway.app/

The Chrome handover tab is signed in for 30 minutes. Later sign-ins use `GROWTH_ACCESS_PASSWORD` from the new staging service's private variables. Its local private copy is `.superpowers/staging-access.json` in this checkout; never commit it or send its contents in chat. This is one internal operator, not customer onboarding or staff SSO.

Railway project: `Ebenova Insights Growth Staging` (`e66d82fa-8946-4b97-9b4d-cedfbb15a0d3`). Environment: `staging` (`5b93b0c9-1fc2-4d7a-8118-9b1e9b9b65f6`). Service: `insights-growth-staging` (`86cdcba0-86c6-45d1-9f8d-82c34d97350c`). Dedicated 500 MB volume `growth-staging-data` (`271215a9-3394-43c9-99c0-2e6f66187a0f`), mounted `/data`; exactly one us-west2 replica. State: `/data/growth/state.json`.

Last verified deployed code: `d357231654f318643c51874604e7100af0b9f449`, deployment `0c383094-d981-477d-be04-3aabf0dd8d88`, SUCCESS. The service is pinned, so later documentation commits do not deploy themselves.

## Use

1. The top of the desk shows at most three ranked content opportunities. **Check salon research** fetches the reviewed Clikiti JSON; **Check occupational context** checks O*NET OnLine's license and two native occupation-task pages. The latter supports scheduling/recordkeeping context, not evidence of pain or demand. Existing findings are already saved; checking sources consumes the shared three-check allowance, so do not repeat unnecessarily.
2. Choose **Draft this angle** to bind its exact evidence and prepare three social drafts (LinkedIn, Facebook, Instagram), visual briefs (not images), themes and a website proposal. **Open prepared drafts** reopens a saved pack without an AI call. **Not now** durably dismisses an angle and promotes the next available candidate. Source library/custom drafting and older packs are collapsed to keep the review queue short. No publisher, outreach or billing connection exists.
3. Check every claim and cited source, edit one draft at a time, and save its review. Save before editing a sibling draft because saving reloads the pack. Reviewed does not mean independently verified or published.
4. All content remains internal. Copying a draft is optional and does not authorize sending it. No content was distributed during testing.

Starting evidence is curated Ebenova information plus discovered aggregate research, not discovered buyer complaints. The reviewed source is [Clikiti's October 2026 salon audit](https://clikiti.com/research/salons), licensed CC BY 4.0. Its nonrandom 193-US-site sample does not establish Canadian prevalence, individual business need, lost sales or buyer intent. Only four aggregate findings are retained; scanned-business identities/contact data are not imported. Owner notes remain self-attested. Wider sources, search analytics, publishing and outreach remain outside this release.

## Evidence and execution controls

- Curated owned-domain facts and one pinned public JSON endpoint only; redirects, unexpected license/schema, oversize/non-JSON and stale/future publication fail closed. No arbitrary fetch/RSS/scraper endpoint. Reddit remains disconnected.
- Discovery has its own durable three-attempt ledger. It does not use the AI budget. Repeated requests/content are deduplicated; evidence retains dates, scope, license and normalized fingerprints. Research-driven drafts must also cite product evidence. Copy adds required attribution.
- Fixed internal workspace, password sessions, same-origin mutations and CSRF checks.
- Provider attempts are reserved durably before access; five total per installation, 2,400 output tokens each, no provider fallback or automatic retries. This is not a guaranteed dollar spending cap.
- Three accepted packs are saved: original `9072d521-75ae-4612-bc0f-c06f467a4102`, research-led `561467b4-c9b0-4781-85c0-2876b66a8dcc` and queue-bound `e8879671-90cf-43d6-84ee-fe47c10d5304`. Attempt count is now **5/5** (three accepted, two rejected); source checks **2/3**. Further AI generation is capped; saved packs reopen and remain editable. Do not reset state/quotas. Any larger live allowance requires a separately reviewed cost policy and authorization.
- The first original rejected response predates quarantine diagnostics and cannot be reconstructed. The first queue-bound response was quarantined for sampled percentages in post bodies and incomplete citations; the final response passed after qualitative-only input projection and exact copy requirements were added. Full source figures remain stored for human review. No automatic retry occurred.
- Duplicate concurrent requests and completed retries do not generate another pack. Uncertain/incomplete attempts are retained and fail closed. The browser retains pending request identity across refresh.
- Corrupt/inconsistent state, expired evidence, unknown citations and missing hosted volume fail closed. A failure appears in the UI/audit. No email alerts are wired because sending is excluded.

## Verification

Full suite: 973 tests, 972 passed, zero failed, one pre-existing skip. Includes authentication/CSRF, source permission/PII screening, parsing/size/redirect/license/task changes, partial-source failure, queue ranking/limit/dismissal/freshness, exact saved opportunity binding, qualitative prompt projection, copy requirements, image provider/routing/gating/ledger/integrity checks, concurrency, quota consistency, retained state and review version conflicts. No packages added.

Chrome: local synthetic provider fixture exercised generation, saved review and reload; 390 × 844 mobile viewport had no horizontal overflow. Hosted Chrome sign-in then showed the real Groq pack, three draft editors, source links, unverified-claim labels and attempt count 2/5.

Discovery extension: local Chrome verified four findings, suggested focus, visual briefs, copied attribution and saved review. Hosted live discovery and Groq generation passed; old pack/quota survived the code deployment, and completed retries consumed no new attempts. Three model drafts needed editorial correction to remove unsupported claims about customer confusion/daily friction and to add concrete tips. Corrected drafts were saved and read back, without new model calls; claims remain unverified and distribution stays off. The updated hosted page was opened in Chrome but deployment expired its session; no signed-in hosted visual check of the new pack is claimed. Sign in again to review it.

Queue extension: local Chrome exercised three ranked opportunities, one-click generation, durable dismissal/reload and saved-pack reopening with no extra attempt. Mobile 390x844 had no horizontal overflow. Real hosted O*NET checks added two task summaries; all nine evidence records and earlier packs survived deployment. Concurrent generation returned 200/409, one saved pack; both same-ID retry and new-ID reopen reused it. All three bodies included the practical tip and demo link, were below 500 characters and cited both publishers; credits retained. Actual saved copy was read back. Source figures are not sent in queue public-copy prompts. Independent review found and regression-tested exact saved-pack source binding and the 500-character limit; follow-up review cleared both, then cleared the prompt projection. The latest signed-in hosted UI was not visually checked; its APIs and local UI were checked separately.

Hosted API: public health 200, unauthenticated state 401, unknown evidence rejected, publishing/send/search/billing endpoints 404. Two simultaneous requests returned 200/409 and one saved pack. A controlled restart preserved the same pack and quota. Replaying completed requests after restart returned cached results (200/200) without a new model call.

Independent review completed; important findings fixed with regression tests. Deferred minor limitations: sibling unsaved edits are lost on save/reload, and failed-login throttling is global for this single internal staging desk. Citation presence does not prove factual entailment; generated website recommendations may repeat information already on the source page and need editorial review. Not production-ready multi-tenant marketing automation.

Discovery freshness limit: unchanged source findings retain their original observedAt. After 90 days generation will stop until explicit refresh behavior is implemented, even if the underlying edition is still within its one-year validity. Do not reset storage/budgets to bypass this. The current source is content research, not an always-on complaint or sales-lead feed.

## Deployment and rollback

### Social packages and image-provider preparation

Saved drafts now expose channel-specific caption/hashtag/keyword/alt-text packages with retained source credits. Defaults are editorial choices: Facebook zero hashtags, LinkedIn two, Instagram three. They are not guaranteed ranking factors, a trend-discovery feed or platform-mandated counts. Keywords describe the content; alt text describes the proposed visual for accessibility. Operators must compare it with the actual image. The UI supports copying packages and reviewing/downloading private images. No social accounts are connected.

Hosted verification: all nine existing drafts expose packages; old packs, source evidence and budgets are unchanged (text5/5, source2/3). `imageEnabled=false`, media attempts0/2; an authenticated image request returns503 before any reservation. No image API key was copied, created or stored; no paid image request was made. Production stayed at 82ea2088/main. The image workflow was exercised only with local synthetic providers, including a pre-existing graphic generated outside Insights, clearly labelled synthetic_test. It displayed via an authenticated image route and survived reload. Copy controls displayed success; clipboard contents were not independently confirmed in that browser check. Automated tests confirm package strings contain hashtags and source credits.

Actual image generation needs a separate approved provider connection and cost allowance. Proposed configuration: `GROWTH_IMAGES_ENABLED=true` plus dedicated `GROWTH_IMAGE_API_KEY` only on this service. Neither is enabled/configured now. Fixed adapter: OpenAI `gpt-image-2`, one medium PNG at1024x1280, moderation auto, reviewed endpoint only, no external image URLs, no fallback/retry. All image calls use the named `growth_social_image` router task with its isolated provider catalog after durable reservation. Two attempts total are enforced; this is a request cap, not a guaranteed dollar cap. Provider organization eligibility and real-image quality remain unverified.

Media state is in the existing JSON ledger; PNG files live in `/data/growth/images`. Interrupted/failed attempts remain spent. Private image reads check length/hash and PNG structure/CRC/bounded decoded pixels. Only noninterlaced PNG encodings are accepted; an unsupported response fails closed and is not retried. Caption/visual changes mark images stale; status-only review changes preserve reuse. Generated proposals require human review and never publish. Independent review found and regression-tested status-only invalidation and malformed-PNG acceptance, then cleared both fixes and router alignment.

To keep media off, leave the two image variables absent/off; saved packages remain usable. Before enabling, review credential scope, estimated per-image cost, request allowance and approval flow. Do not enable more text requests by resetting existing state. Rollback can repin only this staging service to a519a82; preserve the volume and media ledger/files. Earlier code ignores the added ledger, so avoid old-version mutations during rollback and retain a state copy before resuming newer code.

Use the feature branch `feat/insights-growth-drafts`; never repoint production Insights or Front Desk at this staging service. Start command is `node growth-staging.js`; the legacy launcher is also guarded to run only this entry point if explicitly given `GROWTH_STAGE_MODE=staging`. No Redis, Stripe, Resend, Twilio or publishing credentials exist on this service.

Pause drafting: set only this service's `GROWTH_LIVE_AI_ENABLED=false` and redeploy. Stop hosting: stop/disconnect only this new staging service, retaining its volume for inspection. Do not delete state to reset the quota. Restore a known-good state copy if corruption is reported; do not initialize a blank file over evidence. A tested automatic backup program is not part of this staging release.

Production Insights remained on deployment `82ea2088-bec3-4983-b98f-ae4295d828e4` from November 26; its source remains main and there are no staged changes. The earlier unused draft volume in its project was discarded without provisioning. Front Desk services, existing clients, bookings and demo routing were not changed.

### Cloudflare backgrounds and template-only PNGs (December 2)

User approved Sharp for the isolated staging branch. Sharp 0.35.6 is pinned; bundled unmodified Lato fonts include their SIL license. Images render on Linux without a browser or Windows graphics runtime. Template-only preview/download is authenticated and content-hash bound, uses a nine-entry cache and twelve uncached render attempts/minute limit, makes no AI request and leaves all provider budgets unchanged. Old hashes fail after a saved copy edit. Illustration text is escaped and fitted; valid existing multiline headlines are normalized only for display, preserving stored briefs and hashes. Images and accessibility descriptions still need human review; copying metadata cannot guarantee reach.

Cloudflare adapter: fixed `@cf/black-forest-labs/flux-1-schnell` REST endpoint, four steps, bounded JSON/base64, strict JPEG format/decode and 2048x2048/4MP limit, then branded 1080x1350 PNG rendering. It receives only an untrusted visual concept, not customer records or credentials. Text and brand overlays are deterministic. Provider requests still pass through `growth_social_image` with no retry/fallback and the same durable two-attempt ledger. Existing PNG assets/ledgers remain readable; new assets identify `cloudflare_flux_schnell`. Failure/interruption remains spent.

To enable the Cloudflare path only after account/allowance review and scoped-credential approval, configure only this staging service:

```
GROWTH_IMAGE_PROVIDER=cloudflare
GROWTH_CLOUDFLARE_ACCOUNT_ID=<selected account ID>
GROWTH_CLOUDFLARE_AI_TOKEN=<dedicated account-scoped Workers AI Read token>
GROWTH_IMAGE_SPEND_APPROVED=true
GROWTH_IMAGES_ENABLED=true
```

Both enable switches and the dedicated token/account are required. The spend flag records operator approval; it is not a provider-side billing limit. The two-request cap is not a dollar cap. Cloudflare's shared free allocation and plan must be checked before inference; no paid upgrade or quota reset is implicit. Never substitute another app's broad API token. Default hosted configuration keeps these variables absent and live inference off; template previews still work. Disabling `GROWTH_IMAGES_ENABLED` stops new inference. Prior optional OpenAI configuration is preserved but is never a fallback for Cloudflare.

Checks: 980 total, 979 passed, one existing skip, zero failures. One independent reviewer found the multiline compatibility issue; its persisted-state/API regression failed before the fix and passed afterward, followed by the full suite. Local Chrome loaded a private 1080x1350 template and its download/review controls. Clipboard UI reported success but clipboard contents were not independently confirmed. No live Cloudflare inference or credential was used in these tests. Hosted deployment/retention results are recorded after deployment below.

The first hosted deployment2034828 failed startup: the legacy Nixpacks default was Node18.20.5, below Sharp's minimum20.9. The staging branch now declares Node22.x (supported by Nixpacks); its full suite was repeated on official checksum-verified Node22.23.5:980 total/979passed/one existing skip/zero failures. This engine declaration is not merged into main; production is unchanged. Roll back to d357231 if the new runtime fails; do not replay the failed2034828 image. No state or provider budget changes occurred during failed startup.

Hosted result: commit48539b567693a2e76cf728424263a97fcdf226a4, deployment9b9f0a96-ce01-481e-92c1-dccae8c7b33c SUCCESS. Authenticated template endpoint returned a valid1080x1350 PNG from Linux; unauthenticated access401, cache-control no-store. All saved packs/evidence unchanged; text5/5, image0/2, discovery2/3 unchanged. Disabled image-generation endpoint503 before reservation; publish/send/billing/search404. Distribution and live image inference remain off. Production Insights stays82ea2088/main9f53208. Roll back this staging service only to d357231, retaining /data and all counters.

Provider preparation: the user signed into Cloudflare during implementation. Workers plans shows Free as Current plan, with10,000 AI neurons/day included; no upgrade was selected. The Workers AI landing page did not show a current consumed-neuron counter, so remaining allocation has not been asserted. Free-plan exhaustion must fail rather than trigger a paid upgrade. A new account-owned token is prepared at Review token, not created: Ebenova Insights Growth Staging Images, only Workers AI Read on the selected account, expires January1,2027(30days), no IP restriction because Railway egress is not fixed. Cloudflare labels this permission as allowing model invocation. Await exact creation/private-staging-storage approval; no token has been issued or live inference attempted. The proposed test uses at most two requests from the existing0/2 ledger, only under free allocation, with no paid upgrade.

Live connection/test follow-up: user created the prepared token. Confirmed its name and sole Workers AI Read permission in provider records; transferred privately only to GROWTH_CLOUDFLARE_AI_TOKEN on isolated staging. No local token file was written. Configuration deploymentacc75d01 succeeded. Two real Cloudflare requests completed via the application: walk-in Facebook assetf62007bf-8b52-41f6-a188-e944007741c8 and policy Facebook asset3e2dcbec-b3fb-4dcb-8d64-4e2d1ecccf3e. Both private PNGs are1080x1350 and remain review_required. Completed-request replay reused the first asset with no additional attempt; a third distinct image returned429. All original packs/evidence retained, text5/5, sources2/3, images2/2. No publishing/outreach, paid upgrade, other app key or production change.

Visual quality did not pass publication review: backgrounds invented lettering and QR-like marks despite exclusion instructions. Do not publish either sample as-is. Clean template-only output remains available. Live generation and spending switches were returned to false, deployment21982b18 SUCCESS; token remains privately connected for a future explicitly approved test. Strengthened future background prompts use only reviewed positive architectural art directions; arbitrary proposed concepts and forbidden-object lists no longer enter the Cloudflare prompt. RED/GREEN regression verifies this boundary, followed by981 total/980passed/one existing skip on Node22. New prompt quality is not live-verified because the two-request allowance is exhausted. Do not reset history, reuse an uncertain attempt or imply model prompts guarantee absence of artifacts. Next live batch needs a separately approved allowance/replacement-image process; all current images still require review.

The disabled-state UI now states that generation is switched off and displays the used quota, rather than incorrectly implying the already-connected provider is missing. Clean template preview remains available. This wording does not enable inference or change image review state.

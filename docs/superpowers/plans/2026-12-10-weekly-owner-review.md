# Weekly owner review implementation plan

> **For agentic workers:** Use superpowers:executing-plans. Execute inline; one independent review at the end. The user approved implementation of the linked design; routine implementation choices do not require renewed permission.

**Goal:** A protected staging review with up to three evidence-backed prospects and two existing post drafts, without sending or publishing.

**Architecture:** Add a validated weekly-review extension to the existing Growth store. A dedicated workflow projects the bounded queue and records optimistic, retry-safe review decisions. The existing server/session protects new routes; the plain-JavaScript UI renders an optional weekly view above the unchanged detailed desk.

**Tech stack:** Existing Node22, Express, Zod, node:test and HTML/CSS/JavaScript; no new packages.

**Spec:** ../specs/2026-12-10-weekly-owner-review-design.md (approved).

## Constraints

- Default-off GROWTH_WEEKLY_REVIEW_ENABLED on isolated staging only. No production deployment or source-key changes.
- Preserve seven posts, existing monitor/Redis data, suppression and backups; reviews cannot authorize distribution.
- Synthetic fixtures are visibly synthetic. Unknown suppression/contact readiness holds the prospect.
- No provider calls, new hosted services, outreach, publication, purchases or automatic polling.

## Review focus

- Untrusted source URLs/text must not become executable markup, navigation to unsafe origins or transport instructions.
- Concurrent/double-click decisions must be version checked and retry-safe.
- Corrupt/missing review data must not silently erase decisions on reopening.
- Feature-off and older Growth state must retain the original experience.
- Post previews/reviews must preserve exact pack versions and the existing seven drafts.

## Task 1 — Domain, persistence and safe projection

Create lib/growth/weekly-review.js and test/growth-weekly-review.test.js. Modify lib/growth/store.js only to validate the additive extension. Interfaces: validateWeeklyReviewState(state); createWeeklyReview({store,now,suppressionCheck}) with list(actor), curate(actor,prospect), decide(actor,{requestId,id,version,action}). Default suppressionCheck returns unknown. Prospect source/contact provenance is distinct from existing research EvidenceSchema. Review/dismiss never records a sent message.

- [ ] Tests first: cap/order; excluded sent/declined/held/stale/suppressed/unknown; auth; unsafe/oversized input; retries and conflicting requests; concurrent versions; reopen/corruption; originals preserved; encrypted backup roundtrip.
- [ ] Run Node22 --test test/growth-weekly-review.test.js; expect missing-module RED.
- [ ] Implement strict schemas, bounded records, transactional decisions/audit and at most two existing non-rejected Facebook drafts with unchanged pack IDs/versions.
- [ ] Rerun focused tests; expect green.

## Task 2 — Protected HTTP and default-off staging wiring

Modify lib/growth/server.js and growth-staging.js. Add test/growth-weekly-review-http.test.js. Routes: GET /api/growth/weekly-review; POST /api/growth/weekly-review/decision. Existing owner session, same-origin and CSRF checks apply. No HTTP prospect-import, sent-status, suppression-clear, send or publish endpoint. Expose weeklyReviewEnabled boolean in existing state, default false. Weekly review cannot invoke AI.

- [ ] RED HTTP tests: unauthenticated401, missing CSRF403, foreign origin403, strict payload400, disabled404, valid review persisted, no distribution routes.
- [ ] Implement routes and stage-only flag; rerun focused and existing server tests.

## Task 3 — Compact weekly UI and isolated rehearsal

Modify public/growth.html and public/growth.js; create public/growth-weekly.js and public/growth-weekly.css, served by existing asset allowlist. A separate script uses DOM textContent, not HTML interpolation. Review/dismiss prospect actions call only the new decision route. Post cards use existing pack review controls and authenticated branded-template previews. Original detailed views remain available, collapsed when the weekly view is active.

- [ ] Add static/HTTP checks for assets, feature-off markup and forbidden transports; RED before implementation.
- [ ] Implement responsive review panel, explicit sources/check dates, honest unknown outcomes and empty states.
- [ ] Add scripts/weekly-review-rehearsal.js: loopback-only synthetic fixtures, seven original editorial drafts, deterministic mock suppression; no real providers/credentials.
- [ ] Run full suite and local HTTP boot; inspect desktop and phone-sized layout through CUA; demonstrate review persistence and safe unavailable states.
- [ ] Independent review, fix material findings, rerun affected tests. Record exact counts/limitations and prepare branch; no merge, public staging grant or production deploy.

## Execution ledger

- Pre-flight: new store validator is consumed by both reopening and workflow writes; new HTTP routes consume list/decide and are wrapped by existing auth; separate UI consumes only explicit enabled state. Existing post review routes remain authoritative for packs.
- Ruling: reuse the existing linked worktree on a new feature branch, rather than creating another checkout. No live Railway changes are needed to prove this feature locally; hosted rollout remains a later reviewed action.
- Baseline: 1159 passed, 1 existing skip. Initial sandbox loopback EACCES failures reproduced in unchanged tests; network permission granted and clean baseline verified. No application workaround.
- Task 1: complete; six initial domain/recovery tests observed missing-module RED, then GREEN. Strict additive state, queue filtering, transactional retry/version checks and encrypted recovery passed.
- Task 2: complete; new HTTP tests observed 404/absent-panel RED, then GREEN; session/origin/CSRF guards and disabled paths verified.
- Task 3: complete locally; Chrome showed three synthetic prospects/two posts, protected1080x1350 graphic, preserved unsaved text after prospect review, dismissal persistence after reload, mobile390px content375px.
- Final independent review: three Important UI findings reproduced RED and fixed GREEN (edits during pending save, stale graphic, off-queue unsaved edit recovery). Contact provenance regraded Important before real-contact readiness and fixed with a required matching-source/check boundary. No review grants sending permission.
- Final suite after fixes:1172 passed,1 existing skip,0 failures; Node22.23.4. No new packages/provider requests, outreach or production changes.
- Hosted integration ruling: preserve the current staging pin9460a9 and its earlier profiles/mailbox work by selectively adding this feature on top, rather than deploying the production-based branch over it. Keep serverless sleep and the existing volume/backups intact. Cost of choosing incorrectly would be loss of staging capabilities, so verify focused and full regression suites before deployment.

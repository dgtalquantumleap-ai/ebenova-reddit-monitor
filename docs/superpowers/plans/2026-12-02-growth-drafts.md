# Growth draft workflow implementation plan

> For agentic workers: use superpowers:executing-plans task by task.

Goal: a protected internal staging desk that transforms permitted evidence into reviewable Front Desk growth content without distribution.

Architecture: isolated Express entry point, existing AI router, Zod contracts and volume-backed serialized store. No existing monitor or production routes changed.

Tech stack: existing Node ESM, Express, Helmet, Zod, node:test, vanilla HTML/CSS/JS; no dependencies added.

Spec: ../specs/2026-12-02-growth-drafts-design.md

Global constraints: staging only; fixed internal workspace; draft-only; no customer data, publishing, outreach, subscriptions or production deployment; no Redis key migration; all generation through existing router.

Review focus: duplicate simultaneous requests and restart; model-invented evidence/claims; source permission expiry and synthetic labels; unsafe rendered text/CSRF; fail-closed quota/storage/provider failures.

### Task 1: Domain, source policy and generation
- [x] Write `test/growth-workflow.test.js` with rejected sources, authorization scope, structured output and model failure cases. Run RED.
- [x] Create `lib/growth/domain.js`, `lib/growth/seeds.js`, `lib/growth/workflow.js`, `lib/growth/store.js`; register `growth_content_pack` in `lib/ai-router.js` with no fallback.
- [x] Test citations, hypotheses, durable request reservations, idempotency and five-call budget; run GREEN.

### Task 2: Protected staging app and desk
- [x] Write `test/growth-server.test.js` for authentication, CSRF, no distribution endpoints, workspace isolation and draft editing conflicts; run RED.
- [x] Add `growth-staging.js`, `lib/growth/server.js`, `public/growth.html`, `public/growth.js`, `public/growth.css`, and `railway.growth.toml`.
- [x] Run GREEN, boot locally, verify desk at desktop/mobile sizes.

### Task 3: Verification and isolated staging
- [x] Run full suite, independent branch review and diff/secret checks.
- [x] Push only feature branch; configure only separate staging service with isolated volume, private access secret and no distribution credentials/worker. Copy only existing Groq key after explicit approval.
- [x] Deploy, verify health/auth, evidence-to-draft flow and retained state; record exact verified limitations and rollback (stop only staging service, no production rollback required).

## Execution record

Baseline: 923 passed, one existing skip; sandbox-only network timeout passed with ordinary network access. Final: 943 passed, one existing skip, zero failed (944 tests). Native Bash workflow helpers are unavailable in this Windows environment; this record and the runbook preserve progress instead.

Independent review identified persisted quota consistency, missing-pack fallthrough, contact details in note titles, retry keys across refresh/tabs, required hosted volume, and item-level synthetic labels. Each important issue received a failing regression followed by a passing fix. Final diagnostics also retain rejected AI proposals privately without promoting them to drafts.

Rulings: use a dedicated Railway project/environment named staging after automatic review rejected password storage in the production-named environment; all earlier undeployed changes there were discarded. Use service settings because Railway rejected its deprecated Config-as-Code setting. Keep the reference TOML and add a tested staging guard to the legacy launcher so it cannot start collectors under staging configuration. No production deployment or Redis changes.

Deferred minor findings: save each draft before editing another (saving reloads sibling editors); the internal staging sign-in limiter is global. Source checks and citation validation are not independent claim verification. Single-replica JSON is staging scope only.

Hosted result: one Groq pack with three drafts and one website brief; simultaneous requests returned 200/409, completed retries reused the same pack. Restart retained the same pack and attempt count of two (one rejected response, one accepted response). Repeated verification after restart returned the cached result with no additional model calls. See `docs/GROWTH_STAGING_RUNBOOK.md`.

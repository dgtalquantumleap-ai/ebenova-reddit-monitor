# Growth draft workflow implementation plan

> For agentic workers: use superpowers:executing-plans task by task.

Goal: a protected internal staging desk that transforms permitted evidence into reviewable Front Desk growth content without distribution.

Architecture: isolated Express entry point, existing AI router, Zod contracts and volume-backed serialized store. No existing monitor or production routes changed.

Tech stack: existing Node ESM, Express, Helmet, Zod, node:test, vanilla HTML/CSS/JS; no dependencies added.

Spec: ../specs/2026-12-02-growth-drafts-design.md

Global constraints: staging only; fixed internal workspace; draft-only; no customer data, publishing, outreach, subscriptions or production deployment; no Redis key migration; all generation through existing router.

Review focus: duplicate simultaneous requests and restart; model-invented evidence/claims; source permission expiry and synthetic labels; unsafe rendered text/CSRF; fail-closed quota/storage/provider failures.

### Task 1: Domain, source policy and generation
- [ ] Write `test/growth-workflow.test.js` with rejected sources, authorization scope, structured output and model failure cases. Run RED.
- [ ] Create `lib/growth/domain.js`, `lib/growth/seeds.js`, `lib/growth/workflow.js`, `lib/growth/store.js`; register `growth_content_pack` in `lib/ai-router.js` with no fallback.
- [ ] Test citations, hypotheses, durable request reservations, idempotency and five-call budget; run GREEN.

### Task 2: Protected staging app and desk
- [ ] Write `test/growth-server.test.js` for authentication, CSRF, no distribution endpoints, workspace isolation and draft editing conflicts; run RED.
- [ ] Add `growth-staging.js`, `lib/growth/server.js`, `public/growth.html`, `public/growth.js`, `public/growth.css`, and `railway.growth.toml`.
- [ ] Run GREEN, boot locally, verify desk at desktop/mobile sizes.

### Task 3: Verification and isolated staging
- [ ] Run full suite, independent branch review and diff/secret checks.
- [ ] Push only feature branch; configure only separate staging service with isolated volume, private access secret and no distribution credentials/worker. Privately reference only existing Groq key if available.
- [ ] Deploy, verify health/auth, evidence-to-draft flow and retained state; record exact verified limitations and rollback (stop/delete staging service, no production rollback required).

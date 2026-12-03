# Growth Desk drafting and checking integration

> For agentic workers: use superpowers:executing-plans to implement this plan; final review requires a fresh reviewer.

**Goal:** Release owner-triggered Groq drafting followed by revised DeepSeek checking on separate copies in ebenova.org Growth Desk, with human review and no publishing.

**Architecture:** Extend the existing single-writer Growth store with an additive, validated `draftReviews` ledger. Each operation snapshots a saved draft and its cited evidence, durably reserves a maximum checker cost before Groq runs, then calls two explicit router tasks without fallbacks. New copies remain outside original packs and scheduling. The owner may mark the exact checked copy reviewed or rejected; no model output grants approval.

**Tech stack:** Existing Node 22, Express, Zod, atomic JSON file on the existing /data volume; no new packages, databases, services or credentials. Existing Insights Groq and DeepSeek keys only. Railway local-agent runs are unavailable; use the existing isolated local worktree and deployment connector.

**Approved scope/design:** The user authorized production integration after two staging experiments. Keep existing clients, Front Desk, bookings, demo routing, original posts and existing monitor behavior unchanged. PR100 Facebook transport preparation stays unmerged. The initial allowance is seven owner-triggered copy runs and at most US$0.05 reserved checker usage, not a recurring autonomous budget. Existing five-attempt generator and image/discovery allowances are preserved. Publishing and live image generation remain disabled. The new feature uses a separate flag and defaults off.

## Review focus

- Cross-owner/session/CSRF requests must fail before provider access.
- Two requests, browser retry, timeout, crash or restart cannot repeat a reserved provider stage automatically.
- Evidence permission/age or source version changes cannot authorize a stale copy; raw AI output is escaped and never treated as instructions.
- Checker failure or malformed output must retain a draft as unreviewed, not silently grant approval or fall back to a paid model.
- Cost reservations include byte-bounded prompts and maximum output, and are retained for uncertain/failed calls; model configuration cannot select an unpriced checker.
- Production rollback preserves data and turns the new feature off; older code ignores the additive ledger, and existing monitoring is unaffected.

## Task 1: Domain, ledger and provider workflow

Files: new `lib/growth/draft-check-rules.js`, `lib/growth/draft-review.js`, `test/growth-draft-review.test.js`; change `lib/growth/store.js` and `lib/ai-router.js`.

- [ ] Tests first: validated advisory rules, absent optional metadata, exact quotes/citations, model-supplied approval rejected; clone isolation, owner authorization, request and source dedupe under concurrency, lifetime run/cost caps, stale evidence, source change during inference, timeout/failure redaction, persisted restart recovery and corrupt ledger rejection.
- [ ] Implement exports `validateDraftReviewState(state,now)` and `createDraftReviewWorkflow({store,generate,enabled,now})` with `list(actor)`, `start(actor,{requestId,packId,index,version})`, and `review(actor,{id,version,status,acknowledge,notes})`. Statuses: drafting/checking/complete/failed/interrupted; human status draft/reviewed/rejected. No edit/publish/schedule execution path. Exact source/body/evidence hashes and rule version bind the copy and review.
- [ ] Add `growth_draft_copy` -> GROQ_FAST and `growth_check_copy` -> DEEPSEEK, both fallback []. Production only allows the tested model IDs. Each provider stage has a durable reservation; no automatic retry. Keep all existing task routing untouched.
- [ ] Run focused tests and commit.

## Task 2: Owner HTTP/UI and production wiring

Files: `lib/growth/server.js`, `lib/growth/production.js`, `growth-staging.js`, `public/growth.js`, `public/growth-pilot.css`; new/extended HTTP, production and UI tests.

- [ ] Test protected list/start/review endpoints, disabled flag and missing-key behavior, query/role/CSRF denial, original pack preservation, no publish route, synthetic end-to-end pair plus explicit human review. No provider calls in release checks.
- [ ] Expose `draftReview` state and POST `draft-reviews/start`, POST `draft-reviews/review`; keep actor server-derived. Enable only with `GROWTH_DRAFT_CHECK_ENABLED=true` and both existing provider keys, supported model IDs and the existing single-writer production guard. Keep old generator false and publishing absent.
- [ ] Add per-saved-draft “Draft and check a copy”, separate copy result with exact warnings/evidence and mandatory human-review controls. Persistent request IDs, clear running/failed/allowance states, no polling. Use textContent/textarea for all untrusted output. Copy action includes source credits. Original draft editor and scheduling are unchanged.
- [ ] Run focused tests, whole suite, local browser end-to-end using synthetic providers, and commit.

## Task 3: Review, staging release, production release and rollback

- [ ] Fresh independent whole-branch review; fix important findings with failing regression then green suite. Record decisions here/private ledger.
- [ ] Deploy only this branch to existing Growth staging, replacing its PR100-specific custom build test command with tests present in this release. Do not copy provider credentials into staging or make paid validation requests. Verify protected pages and original state preservation, and hosted synthetic checks in the build. Capture deployment/commit.
- [ ] Open a focused PR, verify CI and exact diff, merge only this PR under the user's integration authorization. Enable only `GROWTH_DRAFT_CHECK_ENABLED=true` on the existing ebenova.org Insights service, using its already configured keys. No secrets printed or rotated. Production deployment must match the reviewed merge.
- [ ] Verify production health/pages, owner-visible controls, unauthorized access denial, publishing disabled and seven original drafts unchanged. Do not trigger a live model call just to demonstrate it. If owner session unavailable, request only the necessary sign-in and complete other checks.
- [ ] Rollback: set `GROWTH_DRAFT_CHECK_ENABLED=false`, redeploy the prior Insights deployment e5938fd6-a91d-4531-bbde-6473ae34341c if needed, retain /data and all ledger reservations. Never revert/delete packs or reset budgets. Existing PR100 staging rollback requires both source pin and compatible build command; preserve its branch and documentation.

## Initial evidence

Base: main 906c2dc5ecb14d7e80284af9ee06d7ec7f5a921a. Open PR100 is draft-only Facebook delivery; excluded. Baseline: 1,024 passed, zero failed, one pre-existing skip. Prior calibration: seven copies checked, warnings 21 -> 3; benign control zero material findings, unsafe control four retained; checker remains advisory, not factual certification. Production keys already exist; no provider/key/account purchase is required.

# One week of Front Desk drafts

Owner requested seven salon/barbershop posts in Insights, unapproved, no publishing or ads. Facebook-first, with optional LinkedIn/Instagram adaptations, practical advice, truthful capability links and graphic briefs. Suggested Day 1–7 sequence only; no calendar dates or schedules.

Ruling: generation's five-attempt allowance is exhausted. Add a separate bounded editorial-import ledger rather than reset quotas, fake provider generation or overwrite existing packs. Import seven complete source-cited draft packs atomically with idempotency, authorization, validation and audit. Existing review and scheduling workflow handles imported packs normally, but no draft is approved or scheduled by this task.

Plan: (1) tests for import, quota preservation, retry conflict, authorization and restart integrity; (2) implement importer, backward-compatible store ledger and protected endpoint; (3) curate seven captions plus channel adaptations and visual briefs using owned product facts, no invented statistics/testimonials; (4) run suite, independent review and deploy only Insights staging; (5) import once, verify 21 draft variants/7 Facebook posts, unchanged quotas and zero schedules, save handover.

Completed: initial importer test failed with missing module; three importer tests then passed. Topic-specific template test failed before booking/number question mapping was added, then passed. All 14 editorial/server tests passed, and the final full Node22 suite passed: 1,005 passed, zero failed, one pre-existing skipped Nitter data-shape case. Fresh independent review found no actionable issues.

Hosted staging runtime: commit `029ce6cb9596e707392fda3f62d60622902929a8`, deployment `c21add1d-f1b1-43f5-aca5-e4cf7c06ef67`, exact staging environment only. Import `6c3e327b-c110-4d3b-b928-49c2b2d5f9d4` saved seven Day 1–7 packs / 21 channel variants, including seven Facebook drafts. Retrying returned the same seven IDs. All 21 statuses remain `draft`, claims unverified. All seven private PNG template endpoints passed. Existing packs, requests, image/discovery state, five-attempt generation count and schedules were unchanged. No new approvals, simulated schedules, provider requests, posts, emails, ads or purchases.

Review copy: `docs/content/FRONTDESK-WEEK-ONE.md`. In the staging review queue, Day 1 opens first; Day 2–7 are labelled expandable packs. Clean templates and captions require owner review before scheduling.

Storage/rollback note: the new editorial ledger distinguishes imported drafts from provider generation. Older code without this ledger cannot load imported packs. Keep the volume; use a forward fix or stop isolated staging rather than roll back its writer across this schema addition. No production deployment or data migration was performed.

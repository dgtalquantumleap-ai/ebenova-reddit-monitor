# Prioritized acquisition review queue implementation plan

> For agentic workers: use superpowers:executing-plans, native execution in the existing isolated staging worktree, then independent review.

Goal: reduce acquisition preparation to at most three source-backed opportunities and one selected draft pack. This extends the user's approved staging-only research-to-drafts workflow, not prospect scraping or autonomous distribution.

Design: retain licensed Clikiti aggregate research and add O*NET OnLine salon appointment and barber recordkeeping task context. Fetch only the license and two reviewed occupation URLs; require expected task text, occupation identity and CC BY link; discard page prose and contact details. Both occupations count as one publisher, not independent demand signals. Preserve existing source results, AI quota and packs. Existing discovery cap remains three total; each source check consumes one attempt, not one per URL. Source failure is explicit, with prior evidence retained.

Build a deterministic, derived queue grouped by topic, using current product facts plus relevant public evidence. Rank research gaps ahead of context-only ideas, explain ranking without sales probability or a confidence percentage, and cap at three. Each card carries evidence IDs, source scope, a practical tip, required capability caveats and next review action. Operator dismissal is durable and idempotent; changed evidence changes the opportunity identity. No eligible source means no invented opportunity. Source expiry/staleness excludes opportunities. Redis remains untouched.

Draft this angle reuses the existing AI router and five-attempt ledger. Bind generation to a server-derived queue item and exact evidence; include its reviewed tip and a fixed demo URL. Validate the tip, CTA and unsupported-statistic/generalization patterns before saving new queue packs. Require relevant limitations for booking; no automatic retries or fallback. Preserve old pack validation. Attribution is recomputed for each cited source, including edited O*NET attribution/no endorsement. All drafts remain unverified and review-required; template checks are not semantic fact verification.

UI: three opportunities first, source checks/last results visible, optional evidence and prior pack history collapsed. One chosen pack is prominent. No publish/send controls or credentials. Images remain visual briefs. Staging only; no subscriptions, outreach, production merges or changes to clients/demo.

## Tasks and acceptance
- [ ] Add source context adapter and backward-compatible provenance/results: RED for changed license/task/identity, redirects, oversize and partial failure; GREEN fixed two-task normalization, credit and source admission tests.
- [ ] Add queue derivation/dismissal and quality contracts: RED for duplicate topic grouping, <=3 limit, freshness, deterministic ranking, exact binding, practical tip/CTA/caveats; GREEN with durable authorized dismissal and retained quotas/packs.
- [ ] Integrate UI and API with protected routes; run full suite and independent review. Browser synthetic discovery/queue/dismiss/draft/history/mobile checks.
- [ ] Deploy only pinned staging commit. Run one new live source check and one queue pack within existing remaining two AI attempts, retry without more calls, retain old state. Record actual quality, limitations and rollback. Production must remain at its existing deployment.

Review focus: source metadata forgery, hidden instruction text in HTML, source count conflated with demand, stale evidence on queue replay, and old storage compatibility. No new packages. Existing staging JSON file remains single-replica scope, not multi-tenant production infrastructure.

Source review December 2, 2026: https://www.onetonline.org/help/license; https://www.onetonline.org/link/summary/39-5012.00; https://www.onetonline.org/link/summary/39-5011.00. All three returned 200 from the real source. General license exceptions exclude third-party material; connector retains only native occupation task statements.

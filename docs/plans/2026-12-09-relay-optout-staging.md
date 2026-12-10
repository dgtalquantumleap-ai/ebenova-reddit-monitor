# Synthetic hosted relay opt-out connection

Scope: existing isolated Insights Growth Staging only. No email sending, real mailbox ingestion, production change or outreach resumption.

1. Preserve the existing staging branch, volume, drafts and feature composition. Bring over only the reviewed relay/lookup/adapter fixes.
2. Prove failing tests for a separate synthetic-only Worker entrypoint and one-shot HTTP rehearsal.
3. The fixture has an expiring allowlist of reserved synthetic identities and an injected in-memory fetcher. It never uses the provider token or network fetch. Ordinary relay source stays separate.
4. Share only a new relay HMAC with exact staging; the real Hostinger token stays on the Worker. Temporarily deploy fixture on the existing isolated relay, then restore ordinary disabled relay in finally/cleanup.
5. Rehearse signed native event lookup, canonical body, opt-out, duplicate delivery, reopen/replay and blocked send checks in hosted staging. Use a separate synthetic ledger and compare the saved Growth file before/after.
6. Review and run full tests; deploy staging only; restore original launcher and disable rehearsal after success. Record exact deployments and sanitized results.

Ruling: branch from deployed f6fddfb instead of production-derived f4267a0. The latter lacks existing staging-only profiles/drafts; replacing the staging tree would violate preservation.

Baseline: production-derived tree had one timeout in monitor-setup-http (15 seconds); no assertion failure. Final staging suite must pass, with this test also checked in isolation if needed. No packages added.

This proves the synthetic connection, not live mailbox readiness, historical reconciliation, or production suppression rollout. All remain separately gated.

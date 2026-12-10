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

## Build-time finding

First hosted build 77d4a8f2 stopped before replacement at npm audit: three newly indexed css-what advisories propagated to eight moderate package entries. The old staging deployment and production were not replaced. Override only existing transitive css-what to 8.1.0; no new direct package or crawler activation. The Node22.23.4 runtime supports its ESM require interoperability. A 10,000-level parser/serializer reproducer failed with RangeError before updating and passed afterward, alongside real Cheerio/css-select consumer checks. Registry audit after install reports zero vulnerabilities. Full suite and hosted audit are still required for the revised pin.

References: https://github.com/advisories/GHSA-4x64-245j-54h4 ; https://github.com/advisories/GHSA-2xp8-p559-r942 ; https://github.com/advisories/GHSA-9j36-46c5-8qff .

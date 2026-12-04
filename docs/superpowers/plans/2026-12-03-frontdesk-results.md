# Front Desk result connection implementation plan

> Execute inline using superpowers:executing-plans, then request one fresh-context branch review.

**Goal:** Prepare a signed sandbox result connection without changing production.

**Architecture:** Add a bounded independent ledger and sandbox source adapter. Authenticate exact raw bytes before accepting events. Staging composition keeps ingestion disabled unless explicitly configured; production composition is unchanged.

**Tech stack:** Existing Node 22, Express, Zod and atomic file store; no packages.

**Spec:** ../specs/2026-12-03-frontdesk-results-design.md

## Tasks
- [x] Write failing tests for authoritative adapter, signed transport, scope, replay, restart integrity and API redaction.
- [x] Implement minimal sandbox adapter, ledger and receiver. Add optional store validation and protected summary projection.
- [x] Verify locally with actual HTTP, concurrent retries and store recovery; run the full suite and fresh review.
- [ ] Prepare isolated staging release with receiver off; record live wiring and approval gaps honestly.

## Review focus
Signature is not payment truth; reject workspace/environment mismatches. Never count test events as real, expose source IDs in general state, infer attribution or invent payment amounts. Reject invalid configuration and corrupted state at startup. No production deployment or credential copy.

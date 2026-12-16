# Relay production approval preparation

> **For agentic workers:** Use superpowers:executing-plans for implementation; no production execution is authorized by preparation.

**Goal:** Present one narrow production candidate and exact receipt-only connection/rollback scope for review.

**Architecture:** Port only previously tested native lookup, relay and adapter changes onto production main. Retain all default-off flags. Separate code release approval from data/credential/storage/intake approval and from any future sending.

**Tech Stack:** Node22.23.4, Express, existing journal/backup modules, Cloudflare Workers, Railway; no new direct dependency.

**Spec:** `docs/runbooks/relay-suppression-production-approval.md`.

## Constraints and review focus

- No email, production deployment/settings, live mailbox reads or client changes.
- Paused outreach; preserve current single/multi-workspace tracking and UI.
- No staging-only tree, fixture, launcher or synthetic records in production candidate.
- Reject ambiguous/changed message identity and preserve receipt hashes on contract switch.
- Never claim backup/source/history health from synthetic tests or old persisted status.

## Steps

- [x] Read roadmap/repo rules and inspect current live source/volume/hooks read-only.
- [x] Baseline main tests; branch from `aa7a689` in existing isolated linked worktree.
- [x] Selectively port three reviewed relay/lookup commits; retain patched existing css-what and compatibility tests.
- [x] Prepare exact flags, resource/credential destinations, data gates and non-destructive rollback.
- [x] Run candidate suite, audit and isolated actual API entrypoint smoke with network stubs.
- [x] Independent review; address blockers and verify exact diff excludes unrelated surfaces.
- [ ] Commit/push only review branch and create approval PR; do not merge or deploy.

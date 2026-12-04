# Business profiles implementation plan

> Use superpowers:executing-plans in the existing isolated worktree.

**Goal:** Prepare three separate pilot business profiles with three approval-required campaign proposals each.
**Architecture:** Optional strict profile revision ledger in the atomic JSON store; deterministic proposal renderer; staging-only injected workflow and protected UI.
**Stack:** Existing Node22/Express/Zod/node:test; no dependency or provider connection.
**Spec:** ../specs/2026-12-03-growth-business-profiles-design.md

## Constraints and review focus
- Keep original seven packs, budgets, production, clients and demo routing unchanged.
- Publishing disabled; every proposal requires owner/human review; no fabricated customer facts or ROI.
- Cross-profile reads/updates and retry IDs must not mix content.
- Restart must reject changed revisions or missing ledger/audit.
- Wrong-version edits must conflict; invalid URLs, contacts and unsupported claims reject.

## Task1: Profile workflow
- [x] Tests RED for three pending profiles/nine drafts, strict input, revision retry/concurrency, cross-profile isolation and restart.
- [x] Implement campaign-profiles.js plus optional store validation; run GREEN.
## Task2: Staging screen and release
- [x] HTTP RED for protected routes, absent production injection, sanitized overview and no send/publish path.
- [x] Implement staging composition, profile selector/editor and draft previews.
- [x] Full tests, synthetic desktop/mobile QA, independent review and important fixes.
- [ ] Push draft PR, deploy exact commit only to isolated staging, verify original state and no distribution. Preserve rollback pin and volume.

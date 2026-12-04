# Growth outcome tracking plan

> Execute with superpowers:executing-plans in the existing isolated worktree.

**Goal:** Prove duplicate-safe campaign correlation from enquiry to business outcome using synthetic staging events.
**Architecture:** Optional immutable campaign/event ledger over atomic JSON store, exact approved-content binding, protected synthetic adapter and separate UI. No live source or distribution connection.
**Stack:** Existing Node22, Express, Zod, node:test and browser UI. No dependency.
**Spec:** ../specs/2026-12-03-growth-outcome-tracking-design.md

## Constraints and review focus
- Ebenova only; existing Emmanuel demo unchanged; no client data or provider action.
- Fixtures must never populate real verified totals; publication approval remains separate.
- Delivery and logical-record deduplication, conflicting correlations and out-of-order observations.
- Strict canonical restart validation, timestamp/currency boundaries and encrypted recovery.
- HTTP session/origin/CSRF protection, absent production injection and no arbitrary live ingestion.

## Tasks
- [x] Write RED tests for approval-bound campaigns, event correlation/dedup/concurrency, input/currency/time gates, isolation, restart and recovery.
- [x] Implement tracking module and store validation; GREEN focused suite.
- [x] RED HTTP tests; wire staging-only commands and truthful rehearsal UI; browser checks.
- [x] Full tests, independent review and important corrections; prepare stacked draft PR.
- [x] Deploy exact tested commit to isolated staging; rehearse and replay synthetic journey, compare all prior records and production pin; document rollback and remaining live connection.

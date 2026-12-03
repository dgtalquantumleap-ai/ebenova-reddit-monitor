# Insights approval and scheduling — staging only

Authorization: user requested a finished staging approval/scheduling workflow with simulated Facebook responses, no publishing, ads or Nigerian Page changes.

Design: immutable caption + source credits + clean deterministic graphic + descriptive alt text + fixed Ebenova Front Desk Page. Explicit approval binds that snapshot to a UTC time (10 minutes–30 days ahead). Durable versioned commands, audit trail, cancellation, readback verification, and reconciliation after ambiguous responses. Simulated provider state survives restart. No real publishing transport exists. The identity-only Meta preflight remains separate.

Ruling: store the bounded PNG snapshot in the existing atomic staging ledger (maximum 20 jobs, 2 MiB per PNG), avoiding an inconsistent file/database write boundary. This is a small single-replica staging rehearsal, not a production scheduler architecture.

Steps:
1. RED/GREEN domain tests: approval, stale source, timing, concurrency, cancellation, ambiguous responses, restart and corruption.
2. Add authenticated, origin/CSRF-protected simulation APIs and exact-preview UI with local-time selection plus UTC confirmation.
3. Run regression and API checks; review once with fresh context; fix material findings.
4. Verify staging UI and deploy only the isolated staging service if checks pass. Document evidence and remaining real-Meta gate.

Known baseline: all 63 growth tests pass; full suite has pre-existing network-sensitive outbound webhook timeout assertion failure. No new packages, AI calls, subscriptions, outreach, ads or live posts permitted.

Execution: all four steps complete. 76 growth tests pass on Node22. Fresh independent review found one acceptance/edit race; reproduced RED, revalidated source inside acceptance transaction, GREEN. Full suite before that correction: 999 total / 997 pass / 1 skip / same pre-existing timeout failure. Chrome approval/timeout/reconcile/cancellation verified. Staging code 2d4e642 deployed as 3015561f-377a-49c6-8d94-3b2df50b7734; hosted full simulated lifecycle passed with unchanged AI budgets, no Meta writes and publishing disabled. See SCHEDULING_STAGING_RUNBOOK.md for fixture IDs and rollback constraints.

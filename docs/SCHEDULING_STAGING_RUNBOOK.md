# Approval and scheduling rehearsal

Scope: isolated Insights Growth Staging only. No real Meta write adapter exists, no ads API exists, no Nigerian Page is selectable. Meta developer restoration is still required before any live API connection. Identity checking is separate and does not enable posting.

## Owner flow
1. Review a saved Facebook draft and save its status as **reviewed**.
2. Choose **Prepare approval preview · simulation**. This freezes the exact credited caption, deterministic branded PNG, alt text and Front Desk Page identity. Generated Cloudflare images are not selected automatically.
3. Inspect the graphic and caption. Choose a local date/time and check its UTC confirmation. Select 10 minutes–30 days ahead. Explicitly acknowledge review and approve.
4. Choose a simulated response: successful scheduling, rejection or timeout after acceptance. Nothing is sent to Meta.
5. Reconcile an uncertain response. Acceptance survives a simulated timeout/restart; reconciliation reads the saved simulator record rather than creating another post.
6. Cancel before dispatch or after scheduling. A published simulation cannot be cancelled. **Simulate scheduled-time event** rehearses completion immediately; it is not an actual scheduled publication or clock worker.

## Guardrails and operational limits
- Version-checked commands; one create per job; identical active snapshots deduplicate; cancel/failure allows a new explicitly approved rehearsal.
- Editing caption/visual/credits or removing review invalidates pending dispatch. Validation runs both at reservation and simulated acceptance to close concurrent-edit races. Already accepted immutable schedules retain their own snapshot.
- Expired evidence rights and altered image bytes block submission. Ambiguous responses cannot be blindly retried. Unknown provider records remain uncertain for manual investigation.
- Atomic single-replica ledger under `/data/growth/state.json`, max 20 jobs and 2 MiB per PNG. Base64 PNG snapshots are bounded and not returned in state API; private image route requires session. This is a bounded internal rehearsal, not a scalable production scheduler.
- Existing password session, same-origin, CSRF and no-query-override protections cover every simulation mutation.
- No AI requests or paid provider operations are needed for this workflow.

## Verification and rollback
Node 22: **76 growth tests passed**, including API lifecycle, explicit approval, exact source binding, stale/expired/corrupt inputs, duplicate/concurrent commands, cancellation, restart, simulated rejection and ambiguous acceptance reconciliation. Independent review found a concurrent-edit race; the regression failed before correction and passed after correction.

Full repository check before final race correction: 999 tests, 997 passed, one skipped, one pre-existing failure (`sendOutboundWebhook: respects timeout`, external TEST-NET target returned `fetch failed` instead of timeout). The corrected growth suite passed afterward. No claim of an entirely green repository suite.

Rollback: stop the isolated staging service or redeploy prior build `0d642a8f-430f-45bc-85c7-a886ab65dc94`; retain the volume and a private snapshot of the current JSON ledger. Do not let older code write the ledger after scheduling records exist: it does not understand this ledger. Prefer a forward fix or a stopped service over concurrent writers or deleting audit/state. No production rollback required.

## Deferred live integration
After Meta restores access: use a Page-only approved token; verify exact Page identity/permissions; separately implement the actual scheduling and media transport, provider status/cancellation, real delivery evidence, ambiguous-request reconciliation and appropriate production storage. The simulator's correlation/readback guarantees must not be assumed to be supported by Meta. Live publishing still needs explicit release authorization.

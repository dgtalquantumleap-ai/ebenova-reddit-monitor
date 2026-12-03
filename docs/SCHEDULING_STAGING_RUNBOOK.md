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

## Hosted release evidence
- Tested code: `2d4e642dfff1a0052ebd485fabc1fdd8b95df866` on the isolated staging branch, PR #98 remains unmerged.
- Railway staging deployment: `3015561f-377a-49c6-8d94-3b2df50b7734`, environment `5b93b0c9-1fc2-4d7a-8118-9b1e9b9b65f6` only. Original live-connect request was rejected for possible all-environment scope; the accepted path staged one source change in this exact staging environment and committed only that patch.
- Hosted session/auth, private preview PNG, explicit approval, accepted-response timeout, reconciliation, repeated dispatch returning the same simulated post, simulated due event and cancellation all passed.
- Completion fixture `5b2ad7ae-03f9-4642-82a5-879b09b20825`: `published_simulated`. Cancellation fixture `9fee33c3-0f3c-4d0d-99e2-9b7a6b6047c6`: `cancelled`.
- Two existing saved Facebook drafts were marked reviewed with their copy unchanged for this rehearsal. Text/image/discovery attempt counters unchanged. No model generation, real Facebook write, email, ads or paid action was invoked. Real publish/ads endpoints returned 404 and `publishingEnabled=false`.
- Chrome local synthetic UI exercised exact-preview acknowledgement, timed approval, timeout, reconcile and cancellation; caption credits, PNG, alt text and UTC confirmation were visible.

## Final timeout-test correction and staging checks
The previously recorded timeout failure is resolved. The test incorrectly assumed a reserved IP would remain silent until the timeout; this environment rejects that connection first. It now uses a simulated stalled fetch that listens to the real `AbortSignal.timeout`, verifies the TimeoutError and exactly one attempt, and has a bounded watchdog. An independent immediate-network-failure case verifies that failure is not mislabeled or retried. The fire-and-forget test also uses a simulated response, eliminating its external request. Application delivery code and runtime behavior are unchanged.

Final Node22 full suite: **1,001 total; 1,000 passed; zero failed; one skipped**. Hosted final checks passed for health, authentication, CSRF, private PNG, retained simulated completion/cancellation, disconnected Meta and absent real publish/ads endpoints. Workflow state, audit and AI budgets were unchanged by those checks; no external provider operations were requested. The staging deployment stays pinned to tested runtime `2d4e642`; this follow-up changes tests and documentation only, so no application redeployment is required.

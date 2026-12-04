# Internal multi-workspace results production handover

The owner explicitly approved merging Insights PR #110 and deploying that receiver plus Front Desk PR #74 only to ebenova.org and the dedicated Canadian Front Desk service, with enrollment limited to internal Ebenova. Existing clients, bookings, the U.S. running service and demo routing are excluded. Human approval stays required; publishing stays disabled.

## Released versions

- Insights PR #110 squash merge: `8ccc6216a1c1bb5c0c4ff3fc9ca3f90b93f65589`; enabled receiver deployment `96c4114c-1b4c-4eac-9241-c8652ffff94a`, SUCCESS.
- Front Desk PR #74 merged only into `codex/internal-signup-payment`: `36281d81ebd081667dcf6b36c795d826f078aceb`; dedicated Canadian deployment `1c3d9d60-989d-4c0a-85b3-5cf097679781`, SUCCESS. This did not merge FieldOps master.
- Unchanged U.S. deployment: `d8086a86-a150-41cb-a831-c6caf4379dd1`.
- Unchanged FieldOps/demo deployment: `1edc8ea7-7ee9-4571-9c5b-e116831540da`.

Initial automatic approval review blocked the main-branch merge because it interpreted earlier production-unchanged instructions as active. The exact production merge/deploy/enrollment scope was then presented and explicitly approved. The blocked action was not bypassed.

## Scope and truthful results

Enrollment `77a45bf2-6907-4c37-b5fb-4bec599228fb` is CA/live, tenant `ebenova-internal`, principal `internal-owner`, source workspace `86fefa18-cb54-4ca7-85ed-2215267afcc1`. Exact owner hashes and signing values remain private variables; no source email or provider key is exported. Distinct CA/US signing credentials are stored on the receiver, but only the CA credential is on the Canadian source. No U.S. enrollment, source credential or deployment changed.

The existing source workspace has no authoritative historical registration timestamp. Its new binding was created explicitly without fabricating a `signup_registered` event or changing the workspace. `registered_at` on this existing-only binding records enrollment time and must never be represented as its historical signup. The older singleton observation remains intact. Fresh business enrollments must precede signup to capture actual transaction time through the signup hook.

Current new multi view: signups 0, first payments 0, both timestamps null. This means no new schema-3 signup or genuine first-payment event has been recorded; it is not evidence that the older workspace never existed. The existing singleton retains one historical signup observation. Workspace billing remains unpaid, with no number. Do not manufacture a subscription, payment, signup or number to populate the dashboard.

The source's committed payment hook and LISTEN worker are enabled for this binding. A genuine eligible payment can queue and deliver one immutable first-payment result. Synthetic two-country tests established retry/replay/restart deduplication; no real payment was made during rollout.

## Observed verification

- Existing owner key was resolved privately from the owner's existing Redis signup record, used only inside the running Insights service, and never printed or copied elsewhere. Real authenticated multi-result request returned 200 with only the internal enrollment; humanApprovalRequired=true and publishingEnabled=false.
- A CA request signed with the reserved US key returned 401. The same deliberately invalid `{}` body with the correct CA key returned 400, demonstrating authentication and validation without accepting an event. The Canadian source independently obtained 400 using its configured CA credential. No real result was submitted as a probe.
- Source has exactly one `ebenova-insights-workspaces` PostgreSQL listener. The internal source binding exists, with zero multi outbox events. Workspace SHA-256 remained `b7418f0c1979098a3d4099caa463f16fa9b8039e3a3c68bcb6d787fd204258ac`; empty-number SHA-256 remained `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` before/after enrollment.
- Insights state SHA-256 remained `feb153ccc336d77ac165fd4ad375661c97ba5d18ed379185ab91583223ae84c0`: seven packs, 21 draft variants, one existing singleton event, zero multi receipts. No existing drafts/monitor state was edited.
- Insights health and Canadian/U.S. signup pages returned HTTP 200. No form was submitted. This is page/health availability, not a new live payment, carrier or calendar verification.
- Existing-workspace synthetic enrollment rehearsal proved workspace unchanged, zero invented signup events, and exactly one first-payment export after replay. Prior full checks: source 1,444 pass / six optional skips; receiver 1,083 pass / one existing skip; native PostgreSQL concurrency check one pass / zero skips; independent review found no significant issue.
- RailQL is not enabled on this account. No claim of a clean provider-log audit is made from that unavailable API; health, deployment success, authenticated responses, state fingerprints and database listener were observed directly. Existing monitoring configuration was not changed.

## Rollback and recovery

Before cutover, a sanitized encrypted snapshot was saved on the production volume at `/data/growth/rollback/pre-multi-1796371974408.enc`, 5,167 bytes. It uses the existing approved public recovery recipient; no private recovery key was placed on Railway or plaintext state downloaded. Existing encrypted backup configuration remains unchanged. Canonical multi-ledger recovery was covered in staging.

Stop the source first: set `PILOT_MULTI_INSIGHTS_ENABLED=false` on the dedicated Canadian service only. Retain bindings/outboxes and credentials for recovery. Close receiver ingestion with `GROWTH_MULTI_RESULTS_INGEST_ENABLED=false` while preserving authenticated reads, or disable only the overall multi receiver if necessary. Keep existing singleton flags and keys untouched.

Receiver code must retain multi-ledger validators and redaction after the first accepted event. Do not blindly restore an old snapshot or older code that ignores the ledger: that could lose accepted events or expose raw identifiers. Reconcile immutable source outboxes and receiver receipts before reopening a sender. The previous Canadian code pin was `e2c99705e90993adaf7dd7df577636dd1c8dd219`; the previous Insights pin was `7be1c8638e809f4b56d59db04703e1006e1bf587`, but disabling the new feature on the current validator-capable code is preferred to a code rollback.

## Next real business

Obtain approval for the business and its existing Insights reader identity, then prepare one enrollment UUID, immutable country/environment/tenant mapping and matching source owner hash before signup. Check receiver configuration first, then source. Never reuse Ebenova's internal identity for a client. U.S. source rollout must start from its own current deployed runtime, with a separately scoped patch and review; the Canadian branch must not replace unrelated U.S. history. No blanket client enrollment is enabled by this release.

# Internal Front Desk live result connection — December 3, 2026

The production sender exports **verified initial paid checkout completions** for only the internal Ebenova workspace. The receiver is the isolated protected Growth staging workspace. This does not release the Growth feature stack to ebenova.org or enable publishing.

## What the result means
Before sending, Front Desk independently uses the existing Stripe `paidCheckout` adapter and checks the workspace, stored session, subscription, customer and active state. The receiver authenticates the sender and stores one immutable result per checkout. The signature authenticates the producer, not Stripe itself. These counts do not claim renewal revenue, net revenue, refunds, receptionist activation or campaign attribution. Those remain separate future contracts.

Sandbox fixtures stay separate. The new read-only result card and `/api/growth/frontdesk-results/state` expose only aggregate status/counts under internal sign-in. Source references are private in the encrypted-backup-covered ledger. Human approval is required and publishing remains disabled.

## Scope and configuration
Verified internal source workspace: `86fefa18-cb54-4ca7-85ed-2215267afcc1`, already enrolled into Core as `ebenova-frontdesk-internal-v1`. Source service is the dedicated Canada Front Desk service, not FieldOps/master or demo routing. Source origin and workspace are explicitly allowlisted in the composition. The initial read-only source check found `billing_status=unpaid`; no paid result is expected or fabricated.

Receiver configuration uses `GROWTH_FRONTDESK_LIVE_ENABLED`, `GROWTH_FRONTDESK_LIVE_WORKSPACE`, and a new `GROWTH_FRONTDESK_LIVE_SECRET`. It refuses simultaneous live/sandbox enabled modes or a persisted environment/workspace mismatch. The dedicated key has no Stripe, Twilio, AI, email, billing or publication permissions. Do not reuse a provider credential, login password, backup key or Core callback key.

## Recovery and rollback
Disable `PILOT_INSIGHTS_EXPORT_ENABLED` on only the source first. Retain the outbox and its immutable envelopes, then restore its previous pin if necessary. Disable the receiver's live flag second. Keep the complete encrypted Growth backup and validator-capable code if any result has been accepted; do not prune ledger/audit fields manually.

Failed sends retry the saved envelope using fresh authentication, with fenced leases and a maximum of five attempts. Expired fifth leases reconcile to terminal failure, including after restart before the deadline. Existing central monitoring receives sanitized failures. No idle polling interval is added. A signed connection probe creates no payment record or audit event and makes no Stripe, Twilio or AI request.

## Validation before release
Receiver tests cover live/sandbox separation, startup scope, raw-body signatures, nonce echo, zero-write probe, aggregate redaction, immutable duplicates and prior encrypted recovery. Source tests cover provider verification, atomic webhook capture, tenant exclusion, replay, lost acknowledgement, final-attempt crash recovery and central monitoring. Native PostgreSQL verified commit-only notifications, rollback, concurrent claims and stale-lease fencing. A real local HTTP roundtrip of synthetic payment fixtures recovered a lost acknowledgement and retained one checkout result and one synthetic assignment. No real payment was made.

Release pins and hosted evidence are appended after deployment. A successful signed probe proves connectivity and authentication; actual payment export remains awaiting a genuinely paid internal checkout if none exists.

## Released connection evidence
Receiver pin `5da5c88a2b2f161b9a5e3946f7e8d746cd268980`, deployment `f3331c6d-a577-428d-a5b2-aa2028c2878e`, [PR #108](https://github.com/dgtalquantumleap-ai/ebenova-reddit-monitor/pull/108). Source pin `90a54d496901cfec710f01169f3afaf55b8b1dc0`, deployment `45cebeab-35d4-4e79-80a0-86529832fcbe`, [PR #71](https://github.com/dgtalquantumleap-ai/fieldops-core/pull/71). Both succeeded; production ebenova.org and FieldOps/demo deployments are unchanged.

The dedicated signing key is privately configured on these two services only. A probe from the actual running source verified HTTPS authentication and nonce echo with live mode; no Stripe call, charge, booking, message or payment result was created. The source has one enrolled internal binding, zero result rows and one active notification listener. Its workspace/number fingerprints match their pre-release values. The internal workspace remains unpaid.

Final receiver suite: **1,103 passed, one existing skip**. Sender full suite: **1,434 passed, seven optional skips**; its native PostgreSQL concurrency/notification test passed separately. Independent review fixes were regression-tested, including final-lease crash recovery and renderer placement. Existing human approval and disabled publishing are preserved. Hosted before/after checks preserve the complete previous Growth state and all draft/profile content; verified paid checkout count is zero.

This is a production source connected to an isolated Growth receiver, not a general customer rollout or release of the stacked Growth PRs to main. Revenue, renewal/reversal reporting, campaign attribution and additional businesses require their own explicit contracts/enrollment.

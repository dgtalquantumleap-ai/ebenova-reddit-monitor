# Internal production sign-in trial — December 18, 2026

## Completed authorized trial

Only Insights/ebenova.org changed, on approved source 3040f66bea008cc0cdacc76a159c7a51524f9f38. A dedicated Resend Sending-only key restricted to ebenova.net is stored only on the production Insights service. Its value is excluded from this record. Existing staging credentials were not reused or changed.

Temporary enrollment admitted only info@ebenova.net. One requested production sign-in email arrived at 11:33:27 UTC (mailbox UID 4857). The pre-existing staging email was excluded. Same-browser redemption opened an internal trial workspace. A fictional callback draft saved successfully; repeat save retained one draft, and reload preserved its exact body. After sign-out the used sign-in link was rejected. No external business was invited.

Two authenticated encrypted production snapshots were separately downloaded, hash verified, decrypted locally and restored into empty isolated directories. Both restored the exact internal workspace and one draft, preserved delivery reservations, denied another owner's reads, survived reopening and held restored email delivery for reconciliation with zero provider calls. Temporary plaintext restore directories were removed; the recovery private key was never uploaded.

- Open-trial capture: 11:35:20 UTC; SHA256 7e383738d4ea328a0094fc6980ba85b4d7fb2d323723c80ca3355d47b8233329.
- Closed-trial capture: 11:39:24 UTC; SHA256 a413842d0626e6c8bb8ab27485ea13b82c691b196357087069f995e416ef5716; isolated recovery passed at 11:41:33 UTC.

The existing daily 09:00 UTC R2 job remains healthy. Its same-day immutable object predates this trial and was not overwritten. The fresh local encrypted captures above prove new-ledger recovery; inclusion in the next daily off-machine archive has not yet been observed.

## Final closed state

Deployment 06063ab6-473f-4fb0-b393-606f3113f183 succeeded with business workspaces, invitation pilot and sign-in email disabled and enrollment empty. The restricted key remains privately stored for a future approved activation. Funnel email remains off, human approval required, publishing disabled and recurring outreach paused.

Business page, assets and auth routes return closed 404 responses; anonymous owner state is 401. Signup-ingestion, retention and backup health pass. Independent Railway verifiers reported verified for the open owner trial and closed-access checks. All 21 original owner caption fields and review selections match the before snapshot exactly. Internal saved data is retained, not deleted. Existing clients, bookings, demo routing and Front Desk services were unchanged.

## Restart issue found — next release remains blocked

The production API did not call the Growth gateway's close method on SIGTERM/SIGINT. After the trial shutdown deployment, writer.lock and pilot-signin.lock remain in /data/growth/business-workspaces-production. Closed access and read-only backup remain functional. Re-enabling the business writer would fail closed. Neither file was deleted or bypassed.

The separate staging/business-shutdown-20261218 branch adds a production API shutdown handler. It stops accepting HTTP, drains responses and queued store operations, then invokes existing close methods to release owned locks. Repeated signals share one operation. A two-second deadline fits the launcher's three-second allowance; failure or timeout exits unsuccessfully without forcibly deleting locks or logging private errors. SIGKILL/crash and requests longer than the drain deadline still require operator reconciliation. This is not automatic stale-lock recovery or distributed tenancy.

Local regression uses real HTTP, production-scope synthetic durable stores and a fake email provider: an in-flight save completes, both lock files are removed by their owners, reopening preserves the draft and delivery reservation, and retry does not resend. Failure and timeout cases also pass. Windows tests emit signals through an injected event emitter; they do not claim hosted Linux signal verification.

Before another business trial, obtain exact release approval, deploy this narrow fix with access closed, and reconcile the existing stale lock sentinels only after a fresh validated encrypted snapshot and confirmation that no business writer is running. Prefer reversible quarantine with a receipt over deletion. Confirm a controlled hosted restart removes newly owned locks before reopening access. Do not rotate keys, restore over live storage, or enable publishing/outreach.

Rollback keeps access/email disabled and the volume/ledgers intact. Pin Insights back to 3040f66 if the new code fails. Old code does not solve stale locks, so remain closed and retain the latest encrypted recovery archive.

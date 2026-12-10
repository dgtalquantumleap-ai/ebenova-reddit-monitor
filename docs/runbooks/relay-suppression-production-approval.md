# Relay and opt-out suppression — production approval packet

Prepared December 9, 2026 (Alberta). **Approval preparation only. Nothing in this packet has been deployed or enabled.** No email, provider registration, credential change, client change or outreach resumption is authorized by preparation.

## Exact release boundary

Production: `ebenova.org`, Railway project `5eab8f20-ce40-439e-86a3-2148c9e27b73`, environment `066ca1a3-c2ba-422a-9ee6-a8b49fe3a256`, service `3a546efd-e63b-427b-93ca-2a9b9d01b72b`. Current deployment `e846404e-07a5-4b3c-a5dc-0afd8cf21822` is SUCCESS, main `aa7a689bcb4fe26184d682188b5d5ffbe049aaef`, no staged changes. Existing volume `689f24fe-eead-4234-b7ea-449a15894b55`, mounted `/data`, remains attached.

Release branch: `release/mailbox-relay-suppression-20261209`, based on production main, **not the staging branch**. The PR head records the exact candidate. Selective delta:

- Verified native `message.received` Message-ID lookup, exact metadata/body identity checks and normalized opt-out evidence.
- HMAC-authenticated fixed-origin relay transport; provider credential remains outside Insights. Failed transport bodies are cancelled. Workers-compatible manual redirect rejection is retained.
- Retry-safe existing suppression adapter/ingress composition and tests. Existing canonical locator contract remains compatible; receipt hashes remain stable when switching contracts.
- Existing transitive `css-what` patched to 8.1.0, with deep-parser and actual consumer compatibility tests; unchanged native platform lock metadata preserved.
- Runbooks and tests only beyond those modules. No staging synthetic Worker, one-shot rehearsal, pilot profiles, unrelated Growth UI/store, collector, billing, Front Desk or client code included.

The source delta must leave `api-server.js`, `start-all.js`, `growth-staging.js`, `lib/growth/`, `public/`, Redis schemas and launcher/configuration files identical to production main. No new direct npm package.

## Approval A — recommended first: closed code release

Approve merging only this reviewed PR into main and deploying its exact tree only to the existing Insights service. Merging main can trigger Railway deployment; do not merge before approval. Retain existing launcher, volume, Node22.23.4, single-replica configuration and all existing variables.

Keep these four flags **false**:

```text
ACQUISITION_SUPPRESSION_ENABLED=false
ACQUISITION_HOSTINGER_ENABLED=false
ACQUISITION_BACKUP_ENABLED=false
ACQUISITION_HISTORY_RECONCILED=false
```

The existing Worker remains `RELAY_ENABLED=false`, ordinary version `ed243613-f71a-46ca-86fa-bbc337c89a68`. No secret is copied, ledger provisioned, hook created/updated, bucket created, monitor enabled or real event ingested by Approval A. No `GROWTH_STAGE_MODE` or synthetic rehearsal flags are added to production. Existing Growth human approval and disabled publishing remain unchanged. There is no sending-on flag in this feature: `canSend=false` is unconditional.

Acceptance after an approved deployment: exact source/tree and flags; homepage, legacy health and owner Growth remain available; unauthenticated/new suppression access stays closed; acquisition health503/no-store is expected while disabled, not a site outage. No test email or booking. Record deployment and preserve existing state fingerprints.

## Approval B — separate receipt-only connection after prerequisites pass

This is a concrete proposed connection, **not part of Approval A**. Do not enable it while its storage/recovery/monitoring gates are unverified.

| Binding/action | Exact proposed scope and destination |
|---|---|
| Native webhook | Create **Ebenova acquisition opt-outs — info only**, mailbox `info@ebenova.net`, resource `AC5ed02b232e8efca3454a285c9e86`, event `message.received`, initial status **paused**, destination `https://ebenova.org/integrations/acquisition/providers/hostinger`. |
| Webhook secret | Provider-generated one-time secret → only this Insights service's `ACQUISITION_HOSTINGER_WEBHOOK_SECRET`. Hostinger documents `Authorization: Bearer <secret>` delivery. No query-string secret. |
| Relay authentication | Generate a fresh production HMAC → only existing relay `MAILBOX_RELAY_SECRET` and this Insights service `ACQUISITION_MAILBOX_RELAY_SECRET`. Set `ACQUISITION_MAILBOX_RELAY_URL=https://ebenova-acquisition-mail-reader.utsutc.workers.dev`, contract `ACQUISITION_HOSTINGER_CONTRACT=hostinger-relay-v1`. Do not copy the staging HMAC to production. Its old staging copy becomes inactive; the staging source remains off. No existing client relies on this new relay. |
| Provider key | Leave existing `HOSTINGER_MAIL_TOKEN` encrypted only on the relay. It is mailbox-scoped but has **Manage all SMTP/IMAP actions and Manage webhooks**, not provider-enforced read-only permission. No new provider grant or old-key revocation. |
| Ledger | Explicit operator initialization at `/data/acquisition-suppression/ledger`, existing `GROWTH_DESK_OWNER`, sender fixed `info@ebenova.net`, only if directory/witness/lock are genuinely unused. Existing paths require inspection/recovery, never deletion/reinitialization. |
| Dedicated backup storage | Proposed NEW private R2 bucket `ebenova-acquisition-suppression-checkpoints`, WNAM location hint; proposed NEW Worker `ebenova-acquisition-suppression-archives` in Cloudflare account `378ad8d81693c5b1c780468ea1adeb1b`, with only its `ARCHIVES` binding to that bucket. No existing Core/Growth bucket or key reused. |
| Backup authentication | New `ARCHIVE_SECRET` on the archive Worker and `ACQUISITION_ARCHIVE_SECRET` on this Insights service; exact verified archive URL → `ACQUISITION_ARCHIVE_URL`; approved recovery **public** key → `ACQUISITION_BACKUP_PUBLIC_KEY`. No private recovery key on Railway. No S3 account credential required by this binding design. |
| Monitor | Proposed separate `Ebenova acquisition suppression readiness` health monitor at `https://ebenova.org/health/acquisition-suppression`, no-store, notify `info@ebenova.net`. Do not alter existing monitors. Alert-delivery tests would send email and therefore need separate authorization; none is included now. |

Before creating storage, confirm name availability, private access, current account quotas/billing and applicable data-location requirements. No plan upgrade or subscription purchase is authorized. No storage cost or free allowance is promised by this packet.

Security exposure to approve: the webhook adds receipt-only public ingress behind its bearer secret; relay signing access can read the configured INBOX, including private mail. The Worker exposes only fixed search/metadata/text reads, but compromise of its coarse provider token could also permit provider-side mail writes. Body reads are restricted by the Insights reader to known owned outreach recipients/potential DSNs; raw bodies/HTML are not retained in the journal. The relay has per-request limits/timeouts, **no global request/spend limiter**. Do not represent it as a least-privilege provider key or complete bounce detector.

### Receipt-only activation order

1. Refresh production rollback/config/source and data fingerprints; confirm one writer/replica, available space and acquisition journal capacity. Provision only the separate ledger under the approved scope.
2. Configure the separate encrypted backup gateway, write/read back a checkpoint and recover into a **different** directory with the offline private key. Verify preserved stops/receipts and recovery holds. Existing Growth backups do not establish acquisition-ledger coverage.
3. Validate independent failure/missed-backup monitoring separately; do not send a test email under the current no-email instruction. Health remains unready until source/history, native durability, recovery and fresh verified backup all pass.
4. Under separately approved bounded metadata import, register only Ebenova's existing marketing outbound identities needed for correlation and known do-not-contact records. In particular, Great Lengths' December9 decline must be recorded as a reviewed manual stop before any future outreach; do not rely on exact-word matching of a signed/quoted reply. Ambiguous replies/DSNs remain holds for operator review. No customer transactional records or blanket inbox import.
5. Store the approved webhook/HMAC bindings; set `ACQUISITION_SUPPRESSION_ENABLED=true`, `ACQUISITION_HOSTINGER_ENABLED=true`, `ACQUISITION_BACKUP_ENABLED=true`; keep `ACQUISITION_HISTORY_RECONCILED=false` until evidence-backed reconciliation is complete. Enable ordinary relay only for the approved connection; no synthetic Worker on production intake.
6. Verify denied/forged requests cannot trigger reads, unrelated message bodies are not fetched, and a synthetic notification with a nonexistent reserved Message-ID commits nothing. Do not send email to create an event. Only after the preceding gates pass, activate the dedicated native hook for natural future incoming events. Leave the old capture hook paused and capture Worker disabled.
7. Check the next natural eligible opt-out using its recorded source event (no periodic polling), confirm one durable receipt/stop across delivery retries and persisted reopen, and verify owner checks remain `canSend=false`. Do not treat this packet as an unattended alert automation or a polling schedule.

No part of B resumes outreach, sends an email, removes a suppression, enables publishing, touches a client's transactional notices or creates a billing/number action. Manual mail connectors bypass this code and still require suppression review and explicit send approval. Automatic sender enforcement is not claimed.

## Rollback and stop conditions

First pause **only the new production webhook**, disable `ACQUISITION_HOSTINGER_ENABLED` and relay `RELAY_ENABLED`; retain all journal files, identity witnesses, stops, receipts, recovery markers and encrypted checkpoints. Do not delete evidence or clear reconciliation holds. Remove no existing mailbox hook/key/rule. Do not revoke unrelated keys or change any Front Desk/demo route.

For code rollback, redeploy captured prior Insights deployment `e846404e-07a5-4b3c-a5dc-0afd8cf21822` with original launcher/flags and retain `/data`. That emergency artifact predates the newly patched selector advisory; it is a temporary recovery option, not the desired security baseline. Leave outreach paused regardless. Reconcile all post-checkpoint events before restoring into a new directory; never overwrite the current ledger with an older empty snapshot.

Stop on any unintended mailbox/body access, write/send operation, changed client data, failed checkpoint readback/recovery, uncertain journal identity, missing event/capacity or unverifiable authentication. A successful synthetic rehearsal alone does not clear these gates.

## Evidence and outstanding limits

Hosted synthetic staging code `9460a93696707c4d155eed74e024e88661d4f9b9`, test deployment `d53d5d9d-a105-4df4-838a-b79f94e1493d`: one receipt/opt-out, concurrent retries and journal reopen preserved state, unauthorized403, unmatched503, native directory fsync, original Growth file byte-identical, emails0. Cleanup deployment `befa9380-90b6-4f36-97db-b3393a610045` succeeded; relay503 and staging health200. Staging full suite1190pass/1existing skip. This staging tree is not the production release tree.

Earlier approved real metadata-only relay check returned200 and exact message identity; **no live body/opt-out ingestion** was tested. The only current mailbox webhook is the paused one-time capture hook `01a25c27-a1ca-7bca-b8c2-8107aa6c6d46`, verified read-only for this packet. Dedicated production acquisition backups/recovery, natural-event verification, history import and monitoring are not yet verified. The final PR supplies candidate test/audit/smoke/review results and its exact head SHA; they must pass before Approval A is requested.

Production candidate checks: Node22.23.4 source baseline1130pass/1existing skip; selectively ported candidate1159pass/1existing skip, zero failures; fresh dependency audit0. `node scripts/verify-relay-production-closed.js` booted the actual API with no inherited provider credentials, homepage/health200, disabled source/state/readiness503 and only intercepted synthetic Redis ping. The smoke initially failed because its stub omitted Upstash's one-command pipeline format; correcting the harness passed without changing application code. Exact production entrypoint, Growth/UI, launcher and config diff against main is empty. Independent source/approval-boundary review found no critical/important issue; its smoke hold was resolved by the pipeline-aware acceptance run.

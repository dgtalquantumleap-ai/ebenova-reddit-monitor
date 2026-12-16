# Mailbox relay connection — approval packet

> Historical preparation packet. Its original no-resource statements describe that earlier phase only. The Worker and mailbox-scoped token were subsequently created under explicit approval. For current state and production approval boundaries use [Relay production approval](relay-suppression-production-approval.md); the execution follow-up below is evidence, not new authority.

Prepared December9,2026. Preparation only: no Worker, credential, binding, deployment or source activation has been created by this work. No email sent. Existing clients, bookings, demo routing and mailbox settings are excluded. Recurring outreach remains PAUSED.

## Recommended boundary and permission risk

Create a separate relay rather than place the provider token on Insights. Hostinger's official Agentic Mail/Mail API documentation describes selected-mailbox SMTP/IMAP actions and/or webhook administration; it does not establish a provider-enforced read-only token. Before creation inspect the actual token form and select ONLY info@ebenova.net, resource AC5ed02b232e8efca3454a285c9e86, with the minimum mail-action group. Exclude webhook administration and every other mailbox. Proposed name: **Ebenova acquisition mailbox relay — info only**. Do not copy or replace existing keys. If the UI cannot enforce that mailbox scope, stop and show the wider grant for renewed approval.

Residual risk requiring explicit approval: the relay's provider credential may be able to send, move or delete mail despite this code exposing only reads. Compromise of the Worker/token could misuse those provider permissions. Compromise of the separate relay signing secret permits reading the configured INBOX, including private mail, but exposes no send/delete endpoint. Application method restrictions are not provider credential restrictions.

Sources: [Hostinger Agentic Mail](https://docs.hostinger.com/emails/agentic-mail), [Mail API specification](https://api.mail.hostinger.com/openapi/openapi.json). The provider identity/header-search contract was checked read-only on December9; a real token's exact available permissions remain to be verified at creation.

## Exact proposed resources and secret destinations

- Cloudflare account **378ad8d81693c5b1c780468ea1adeb1b**. NEW Worker **ebenova-acquisition-mail-reader**, proposed generated origin **https://ebenova-acquisition-mail-reader.utsutc.workers.dev**. Verify actual name availability/origin before attaching any client. No custom DNS, route, storage, database, R2 bucket, account-wide grant or existing Worker reuse. Default **RELAY_ENABLED=false**, observability disabled. No cron, collector or outbound mail function.
- **HOSTINGER_MAIL_TOKEN**: the new selected-mailbox provider token, stored ONLY as an encrypted secret on this Worker. Never store it on Insights, Front Desk, logs, repository or approval documents.
- **MAILBOX_RELAY_SECRET**: NEW independent random signing secret, stored only on the Worker and as **ACQUISITION_MAILBOX_RELAY_SECRET** on the isolated staging runtime. No production or existing key reuse.
- Exact staging destination verified read-only: Railway project **Ebenova Insights Growth Staging**, id **e66d82fa-8946-4b97-9b4d-cedfbb15a0d3**; environment **staging**, id **5b93b0c9-1fc2-4d7a-8118-9b1e9b9b65f6**; service **insights-growth-staging**, id **86cdcba0-86c6-45d1-9f8d-82c34d97350c**. Current deployment **c6cd58bc-a11b-4bd5-843b-60e2e2757be1**, SLEEPING, source fix/suppression-security-20261209, no staged changes. Refresh immediately before an approved deployment. Preserve its volume, drafts, budgets and existing variables.
- **ACQUISITION_MAILBOX_RELAY_URL**: verified new Worker origin, on this staging service only. New contract **hostinger-relay-v1** is prepared but NOT configured. The runtime uses a noncredential placeholder with the relay transport; no provider token belongs there.

## What the reviewed code permits

`workers/acquisition-mailbox-reader.js` delegates to `lib/email-suppression/mailbox-relay.js`. Only POST /read with a valid HMAC is accepted. HMAC binds protocol version, method, path, timestamp and body digest. Clock tolerance is ±60seconds, checked both before body reading and immediately before provider dispatch; this is clock-skew tolerance, not a guaranteed absolute sixty-second lifetime from initial receipt. Duplicate signatures within the window can repeat non-mutating reads. No durable replay limiter or global spend cap is claimed.

Operations are strict: search by Message-ID, metadata GET by positive UID, or text GET by positive UID. Provider host/resource/INBOX and search pagination are fixed in code. Request cap2KiB, provider/relay response cap64KiB, provider/client fetch timeout5seconds, no redirects. Projections validate metadata and pagination types and omit subject, display names, HTML and unrelated provider fields. Text is returned transiently when requested; the relay can read any UID in this INBOX, so its signing grant is sensitive. No raw message storage or application logs are implemented. The main canonical reader only requests bodies for known outbound recipients/potential DSNs, verifies identity around text retrieval, and retains normalized stop/digest evidence. Potential DSNs remain untrusted review holds.

Production default flags remain unchanged/off. No sender, opt-out release, mailbox mutation, new Resend connection, backup activation, monitoring activation or history-reconciliation shortcut is included.

## Proposed approval sequence

1. Approve preparing the exact new mailbox-only Hostinger token and the separate signing secret. At the actual token form, verify the minimum group and disclose any sending/manage rights before its final creation. Do not accept a wider grant based on this packet.
2. Approve deploying only the new Worker with RELAY_ENABLED=false and storing the secrets at the exact destinations above. Existing isolated capture Worker stays disabled and its hook stays paused. No live native hook is attached to Insights.
3. Approve a separately pinned, closed staging code deployment after checking source/volume compatibility and preserving the existing staging state. Store only the relay URL/signing secret there. Keep acquisition source, backups, history and sending off; do not open a production route.
4. Once those steps are verified, authorize one bounded metadata-only read of an already-existing inbox message (no body, email, mark-read or ledger mutation), temporarily enable the relay for that check, then disable it again. This confirms real permission/Workers behavior; current tests do not prove live platform timeout semantics. No background scanning or periodic polling.
5. Actual continuous mailbox intake, historical reconciliation, source-health monitoring, backups and production release need their own reviewed gates. Do not resume outreach merely because a read test passes.

## Costs, rollback and stop conditions

No purchase or plan change is proposed. Check current Workers quota/name availability before creation; do not promise zero cost or upgrade automatically. This relay has no storage or recurring schedule. Initial testing is bounded to the explicit approved reads.

Rollback: set only the NEW relay's RELAY_ENABLED=false; leave acquisition source flags off, remove its new staging connection variables if requested, and restore staging source/config to the freshly captured pre-change deployment while preserving all state. Never revoke existing provider keys, alter mailbox rules or delete ledger evidence. Deleting the new credential requires its own action-time confirmation if performed through the browser. Any unexpected permission, origin, recipient, body read, provider write or client data change stops the procedure.

## Validation record

Transport cleanup was reproduced RED then fixed GREEN: unsuccessful Hostinger responses now cancel unread streams, including cancellation rejection without error-detail exposure. The same cleanup is used by the disconnected relay. Synthetic tests cover disabled/unauthenticated zero provider reads, exact host/resource/folder/method limits, stale/tampered requests, delayed-body expiry, nested projection rejection, size/error cleanup, mapper-through-relay and HTTP runtime retry deduplication. No real provider credential was used. Worker dry-run build passed with RELAY_ENABLED=false and no bindings. Full regression receipt and exact candidate commit are in the accompanying handover manifest.

## Execution follow-up — Workers redirect compatibility

The exact Hostinger token form bundled all SMTP/IMAP actions and webhook management for the selected mailbox; the owner separately approved that wider bundle. Only the unused relay token was revoked and replaced after private-copy verification. Existing OAuth keys were preserved. The provider token is stored only as an encrypted secret on the isolated relay.

The first relay probe failed before a provider request could be constructed: redirect:error is unavailable for the deployed December9 compatibility date without the fetch_redirect_error flag. A local workerd reproduction produced that exact error and zero synthetic provider calls. The fix uses manual mode and immediately cancels/rejects every non-2xx response; no redirect Location is followed. The equivalent local workerd check now returns200 with one synthetic provider call. This does not relax the allowed host, mailbox, operations or authentication. The Node transport to the relay retains redirect:error.

Reference: [Cloudflare fetch redirect compatibility](https://developers.cloudflare.com/workers/runtime-apis/fetch/). The installed local workerd binary supports dates only through November25, so local runtime evidence is explicitly at that date; the deployed Worker keeps its December9 date. No provider key, message text or private metadata is included in runtime diagnostics.

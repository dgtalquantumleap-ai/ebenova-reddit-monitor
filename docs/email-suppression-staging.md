# Email suppression staging

Synthetic rehearsal only. No email transport, SMTP/Resend import, live provider ingress, publishing, recipient import or production enforcement is connected.

## Controls

- Existing Growth staging login, same-origin checks and CSRF protect `/api/growth/email-suppression/*`.
- Commands: `prepare`, `record`, `ingest`, `release`, `check`, `simulateDispatch`, `reconcile`; read `state` with GET. No live `send` endpoint exists.
- Only `ebenova-frontdesk` / `internal-operator`, internally scoped to Ebenova. Only `.test` and `.invalid` addresses. Contact basis and approved, unexpired references are required even in simulation.
- Staging defaults to outreach paused. `sendingEnabled` is hard false; simulated acceptance is not delivery evidence.
- Hard address bounces and provider suppression block all simulated purposes. Marketing opt-outs/complaints, ambiguous opt-outs and routing failures stop marketing. Marketing-only opt-outs preserve the separate essential-message policy; provider-wide blocks are never bypassed.
- Signed ingestion uses a custom synthetic HMAC envelope with five-minute timestamp tolerance. It is **not** a Resend/Svix verifier. No real provider secret is copied or created. The launcher derives the harness secret from the existing staging password without exposing it.
- Retries match event identity and payload; changed-payload replay is rejected. Delivered events cannot clear rules. Release requires authenticated operator action, exact version, acknowledgment and an evidence reference. This models recorded human review, not proof the reviewer actually performed it.
- A single locked transaction rechecks rules and records simulated acceptance. Timeout after acceptance is reconciled without creating a second receipt. A real external provider boundary would require another design/review.

## Storage and recovery limits

The dedicated `email-suppression.json`, adjacent to Growth's state, is separate from posts, original queues and clients. Its `.initialized` marker prevents silently recreating empty state after a missing file. File lock directory plus a per-path process queue serialize access; stale/busy cross-process locks fail closed and are never stolen automatically.

One replica, one filesystem. File contents are fsynced before atomic rename; the parent directory is not fsynced. Process-restart persistence is tested; host/power-loss durability is not established. Missing/corrupt state requires reviewed recovery. Restoring only a backup without considering newer opt-outs is unsafe.

This synthetic ledger is not included in existing Growth snapshot backups. No real addresses should be imported. Production backups, retention, mail-adapter correlation, external dispatch concurrency and release policy remain explicit production gates.

## Verification

Run `node --test test/email-suppression.test.js test/email-suppression-http.test.js` (local loopback access required).

Run `node scripts/rehearse-email-suppression.js` to boot the actual staging entry point with disposable state, an ephemeral local password and no provider credentials. It checks sign-in, records an opt-out, blocks simulated dispatch, and verifies original Growth state is unchanged. It prints only synthetic summary results.

Independent review found no Critical/Important issues in the simulation scope. Reviewer ran 13 workflow tests; HTTP was sandbox-blocked for reviewer. Implementer verified HTTP and the complete regression suite with local-network permission. Full results and deployment receipt are maintained in the chat's acquisition work log.

## DMARC alias

9 December: Hostinger confirmed `Email Alias created successfully`; expanded info@ebenova.net list contains dmarc@, elicia@ and olumide@. Only dmarc@ was added. No test email, catch-all change, DNS enforcement change or existing-client change was made. Natural report receipt/processing remains to be observed; configured alias is not evidence of received reports.

## Rollout boundaries

Production and existing senders remain untouched. Production gateway does not inject the suppression object. Real-provider webhooks and credentials need separate approval. Keep recurring outreach paused. Do not erase suppression evidence or resume outreach as rollback.

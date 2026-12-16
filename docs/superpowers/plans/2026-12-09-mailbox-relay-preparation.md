# Scoped mailbox relay preparation

User scope: prepare the connection for approval, fix transport cleanup, send no emails, change no clients, leave outreach PAUSED. No credential/resource creation or deployment is included.

## Design

Use a separate, default-disabled Cloudflare Worker with no storage. It holds a NEW Hostinger token restricted to info@ebenova.net and the smallest available mail-action group, excluding webhook administration. Hostinger has not documented provider-enforced read-only access; if this group can send/manage/delete, that residual capability must be explicitly approved. Never call it read-only or place the token on Insights/Front Desk.

The Worker offers only signed search/metadata/text reads for one fixed resource and INBOX. HMAC binds method, path, time and body digest; 60-second expiry, 2KiB request / 64KiB provider response limits, five-second provider timeout, no redirects, URLs, folder overrides, SMTP, sends, writes or logs. Response projections remove HTML and unnecessary metadata. A disconnected client transport lets the tested native mapper use this boundary without a provider credential. It is not wired into production.

Proposed resource: ebenova-acquisition-mail-reader.utsutc.workers.dev, no custom DNS or existing Worker reuse. New HOSTINGER_MAIL_TOKEN belongs only on the relay. New MAILBOX_RELAY_SECRET belongs only on the relay and isolated acquisition staging runtime. Initial RELAY_ENABLED=false. Capture Worker and hook stay off/paused. No R2 binding, backup, monitor, sender or source activation is included.

## Tasks

- [x] RED/GREEN regression: failed provider responses cancel unread streams without exposing upstream errors.
- [x] RED/GREEN disconnected relay tests: auth, stale/tampered request, fixed scope/methods, bounded provider data, response redaction, native mapper through relay.
- [x] Independent review and complete regression suite; dry-run Worker bundle only.
- [x] Approval packet with exact permissions, destinations, residual risk, activation and rollback gates; no grant or live connection yet.

## Limits

Signed requests may be replayed within 60seconds; these are non-mutating reads. HMAC compromise permits reading the configured INBOX. Worker credential compromise may permit broader mail actions within the provider token scope. No guarantee of free operation, true provider read-only permissions, completed historical reconciliation, or genuine DSN trust is implied. Token UI and minimum group availability must be verified before final credential creation; if mailbox-only scoping cannot be enforced, stop for renewed approval.

The timestamp rule is ±60seconds of clock-skew tolerance, checked again after upload, not an absolute sixty-second lifetime. Live Workers timeout/cancellation behavior remains an activation-time check; bundling and Node tests are not live-runtime evidence.

## Execution evidence

Base71ea21f in existing linked staging worktree; branch feat/hostinger-relay-preparation-20261209. Baseline1,144pass/1skip. Transport regression RED (cancel count0) then GREEN; new relay tests RED before implementation, runtime contract RED404 before composition. Independent review identified delayed upload expiry and unchecked nested projection; both reproduced RED then fixed GREEN. Focused30pass; full suite Node22.23.4:1,157total/1,156pass/0fail/1existing skip. Worker dry-run6.44KiB, no bindings, RELAY_ENABLED=false. No package changes or provider writes. Approval packet: docs/runbooks/mailbox-relay-approval.md. No deployment, key creation, permission expansion or existing client change.

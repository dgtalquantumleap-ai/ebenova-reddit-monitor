# Needs attention — production approval package

## Proposed outcome

Add a read-only Needs attention panel to the existing owner Growth Desk at https://ebenova.org/growth using the existing signed, consented website and Canadian/U.S. signup event ledger. Production is unchanged during preparation. The hosted staging rehearsal remains separate.

Show generic form validation failures immediately and signup clicks or first form input without a matching observed account creation after 30 minutes. Source inspection confirmed `signup_started` fires on the first `input` event, not form submission; the candidate corrects that wording and explicitly labels times as the viewer's device time zone. Completion on the same native source and journey resolves the issue, even with reordered delivery. Other accounts or markets do not clear unrelated journeys.

## Exact scope for approval

Only Railway project `5eab8f20-ce40-439e-86a3-2148c9e27b73`, production environment `066ca1a3-c2ba-422a-9ee6-a8b49fe3a256`, service `3a546efd-e63b-427b-93ca-2a9b9d01b72b` (ebenova.org). The frozen commit and hashes are in the adjacent release receipt. The PR targets the currently deployed release branch, not main or the experimental staging stack.

Deploy the pinned candidate first with `GROWTH_FUNNEL_ATTENTION_ENABLED=false` and explicitly retain `GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED=false`. After post-deployment health/access checks pass, enable only `GROWTH_FUNNEL_ATTENTION_ENABLED=true` on this service. This is the complete proposed approval scope; no merge or deployment is authorized by this document itself.

Preserve active `GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED=true`, all-source scope, source keys, current consent, telemetry caps, maintenance/backup switches, owner identity, existing drafts and suppression history. Preserve volume `689f24fe-eead-4234-b7ea-449a15894b55`, `/data`, one replica, domains, schedules and all other provider configuration. Do not deploy either Front Desk service or the website Worker. No new secret, source, package, table, migration, monitor, charge or hosted service. The staging-only fixture facade and scenario endpoints are excluded.

Human approval remains required, publishing disabled, recurring outreach paused, existing clients/bookings/demo routing unchanged. The panel cannot send messages or contact a person.

## Data and limits

The authenticated owner sees an anonymous journey code, signup service, last step and time, observed/missing stages, safe category and manual review guidance. Raw UUIDs, account references, names, email addresses, phone numbers, form values, error payloads and credentials are not exposed. Anonymous reads remain 401. Refresh is explicit and read-only, with no timer or polling.

Only the existing seven-day raw history can support journey diagnostics. At most 50 items are displayed, with the total and truncation explained. Recent journeys remain separate from possible drop-offs. Missing steps are not proof of abandonment. Without consent or a valid handoff, across devices, after expiry or at collection caps, a journey may be absent or unmatchable. The present source records signup HTTP 400 validation failures only; field-specific reasons, every server error, checkout, payments and activation are outside this panel. Existing error/uptime monitoring remains separate. No customer contact can be inferred from an anonymous code.

No new data is persisted. Existing raw expiry, aggregate retention, deduplication and encrypted backup format remain unchanged. Sanitized production backups intentionally omit raw event bodies. After a held recovery, the panel reports limited coverage rather than inventing a healthy empty history. Existing budget/reservation/dedup evidence is retained. This preparation uses synthetic, isolated recovery only and does not restore or change the production database.

## Release verification and stop conditions

Final supported Node22 regression run: **1,228 passed, zero failed/cancelled, one existing skip**. Twelve attention feature tests pass, including actual signed Canadian/U.S. input, duplicate acknowledgements, source-isolated completion, owner access, raw-data exclusion, unchanged draft packs, zero email reservations, restart, retained-body corruption, expiry, sanitized isolated recovery and client refresh/logout behavior. Existing encrypted-backup/recovery regressions pass. The initial baseline run encountered the known existing setup-HTTP timeout under load; the final complete run passed without changing that test.

Hosted synthetic acceptance at staging commit `fdd2b04` passed desktop Chrome and actual 390px in-app mobile checks: no horizontal overflow, 44px refresh target, expandable steps, read-only refresh, returned focus and no console errors. Production uses the same model/layout without the fixture facade; the release corrects first-input wording and clarifies device time zone. No new production event, customer signup, email or live database restore was performed for preparation. Current production ingest, retention and encrypted-backup health endpoints returned healthy/200 read-only.

Before any approved deployment, recheck that live source is still `836fcc7d4f1f61215b3f015d8098ee493e1ef234`, deployment `7e1f0024-dd85-4e78-a7f5-71aed444eb1e`, the environment has no unrelated staged change, backups/retention health pass and the latest encrypted archive is within its normal freshness window. Verify the release manifest against the approved commit. Stop on drift or unhealthy backup coverage; do not reset records or replay source events.

After the closed deployment, verify the pinned commit, unchanged volume/configuration, health endpoints, asset hashes and unsigned owner API rejection. Confirm email dispatch remains false using a non-secret runtime boolean or authenticated state. Then enable only the attention flag. In the owner session, verify the panel has real-data wording, sensible history/limited coverage and no fixture controls or contact values. Check desktop and 390px mobile layouts and read-only refresh. Do not create a real signup, booking, customer text or email for acceptance. A successful deployed read/empty history does not prove a real customer's future event delivery; use existing event-driven delivery health for that.

Any unexpected mail dispatch, wrong owner access, raw-data exposure, broken legacy route, ingest/retention/backup failure or fixture data in the real panel stops rollout. Keep publishing and outreach off. Production approval is still pending.

## Rollback

Hide the feature with `GROWTH_FUNNEL_ATTENTION_ENABLED=false` only; keep tracking and maintenance on and email dispatch off. If necessary, repin this one service to baseline code `836fcc7d4f1f61215b3f015d8098ee493e1ef234` / successful deployment `7e1f0024-dd85-4e78-a7f5-71aed444eb1e`. Verify email-off and ingest-on flags explicitly after rollback. Never roll back or replace the volume, erase the ledger or reset deduplication/attempt budgets. Schema and backup formats are unchanged, so this rollback needs no migration. Existing customer services and the demo line remain excluded.

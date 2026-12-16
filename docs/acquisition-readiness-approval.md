# Read-only weekly readiness connection — approval candidate

Prepared December 10, 2026 against the current production release base `c19d9446f648316558c00d647d19234723b1b422`. This is a separate source-only change; do not merge the stacked weekly staging branches into production.

Changes: one default-off route in the existing acquisition router, shared protocol implementation and regression tests. No database/schema migration, sender, publisher, new service or dependency. Without `ACQUISITION_READINESS_ENABLED=true`, the route returns 404. Missing authentication/configuration, unhealthy backup/source/recovery or unresolved reviews cannot produce a clear result. A known stop remains suppressed. Reads leave the canonical ledger head unchanged.

Requested future approval:

1. Deploy only this source connection to the existing ebenova.org service.
2. Create one dedicated random 32-byte signing secret; store it privately only on ebenova.org's source and the existing private Growth staging service. Do not reuse any provider, mailbox, archive or login credential.
3. Allow only `info@barbergarage.ca`, `blink@sazalashco.ca` and `info@klutehair.com` on both ends initially. These already-contacted public businesses remain history, not new invitations. Any additional recipient requires an explicit scope update.
4. Enable only the two readiness flags, then perform owner-requested read-only checks at the fixed `https://ebenova.org/integrations/acquisition/readiness` endpoint. Return only requested email, status, revision and time; no mailbox bodies or raw ledger entries. No polling.

All outbound sending, Facebook publishing and recurring outreach remain off/paused. Existing clients, bookings, demo routing, receipt intake and backups remain unchanged. This does not authorize any email or suppression removal.

Validation: full production-base candidate Node 22 suite: 1,167 passed, one existing skip, zero failures. Fourteen focused transport/runtime tests passed, including default-off, invalid signatures, exact recipient/request binding, malformed rows, request-upload deadline, recovery holds, canonical-head preservation and persistent stops. Independent source-only review found no blockers.

Rollback: turn both readiness flags off first. Restore production source pin `c19d9446f648316558c00d647d19234723b1b422` if necessary, preserving the existing volume and all suppression events. Remove only the new readiness bindings after confirming no other consumer depends on them. No legacy credential is revoked by this release.

Status: prepared only. No dedicated secret created, no production deployment performed and no live readiness access granted.

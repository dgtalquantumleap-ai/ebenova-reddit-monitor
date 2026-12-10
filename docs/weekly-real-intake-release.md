# Weekly business intake — staging release

Scope: private owner-session business intake, visible held reasons, immutable contact identity and a disconnected read-only readiness protocol. No sender, publisher, autonomous scraping, new package or provider calls.

Real intake is enabled separately with `GROWTH_WEEKLY_REAL_INTAKE_ENABLED=true` only in the existing isolated Growth staging service. Existing synthetic cards remain explicitly labelled. A new real business stays held while authoritative readiness is unknown. Sent history cannot become a new invitation. Public contact publication is a recorded observation, not blanket consent or permission granted by review.

The readiness client is off until a dedicated 64-hex signing secret, an exact recipient allowlist and `GROWTH_WEEKLY_READINESS_ENABLED=true` are configured. The source requires the corresponding `ACQUISITION_READINESS_*` variables. No source is mounted by this staging release. Source deployment and the new narrowly scoped read grant require separate approval. Do not repurpose mailbox, provider, archive or login credentials.

Protocol: fixed HTTPS destination, no query or redirects, 2 KiB body limits, five-second deadlines including request upload, timestamped HMAC bound to recipient and request, strict result schema, 30 authenticated source reads/minute. Missing, malformed, expired, recovering or unhealthy data stays unknown. No mailbox body, raw ledger entry or customer information is returned. Owner requests trigger lookup; there is no polling.

Verification on December 10, 2026: focused domain/HTTP/transport tests passed; full local Node 22 suite: 1,214 passed, one existing skip, zero failures. Independent review findings for malformed canonical rows and request-upload deadlines were reproduced and fixed with regression tests. Chrome verified synthetic form submission, reset, visible success and held status with no sending. Original post edits and history protections are retained.

Preservation: retain the existing data volume, eleven packs, seven editorial packs, backups, monitor configuration and all prior weekly decisions. The three previously sent invitations are historical records, never fresh leads. Historical importing must use verified Sent identifiers and preserve any current suppression stops.

Rollback: disable real intake and restore staging source pin `5d1d6647243ea24886667d56285c7d8c1a92e478` on `staging/weekly-owner-review-20261210`. Preserve the data volume and all additive weekly events. Keep readiness flags off and do not remove suppression or recovery holds. Production, existing clients, bookings and demo routing are excluded.

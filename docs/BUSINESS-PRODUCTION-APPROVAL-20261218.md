# Business workspaces — closed production candidate

Prepared against deployed PR128 efc8cad, selecting only business sign-in/storage/assets and the existing sample handoff helper. This is not the stacked staging branch. No production deployment, setting, customer enrollment, email, key or public access change has been made.

## Proposed approval scope

Approve code-only deployment to the existing Insights service at ebenova.org, with GROWTH_BUSINESS_WORKSPACES_ENABLED absent/false and GROWTH_BUSINESS_AUTH_EMAIL_ENABLED absent/false. Keep GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED=false, human approval required, publishing disabled and recurring outreach paused. Preserve PR128's arming timestamp and all tracking/retention/backup/source credentials and volume settings. No other service changes. Keep the current homepage/sample navigation; do not advertise new business enrollment.

Default closed behavior returns 404 for business routes and does not create a business store. No synthetic mailbox or rehearsal endpoint is registered in the production gateway, including for the existing owner. Existing draft packs, collectors and signup tracking remain on their existing paths. The business middleware is path scoped so its smaller body limit cannot intercept owner routes. A business initialization failure is contained; it cannot grant access or replace the existing Growth Desk.

This approval does **not** open business sign-up. Turning on the workspace flag alone gives a truthful closed sign-in page, with disabled request button and 503 on auth requests. The runtime deliberately refuses auth-email enablement because no production sign-in transport is connected. Delivery requires separate implementation/approval for transactional sign-in email and explicit first-owner enrollment. The synthetic staging mailbox must never be used for a real customer or treated as proof of email ownership.

## Business foundation and safeguards

The separately scoped ledger is /data/growth/business-workspaces-production, with scope insights-business-production. It never imports the staging ledger. Admission is server-owned; the underlying production app accepts at most five explicitly enrolled owners and never synthetic staging aliases. Current closed composition enrolls none. No user-supplied role, owner, workspace or publish state is trusted.

Browser-bound ten-minute sign-in challenges, thirty-minute HttpOnly/SameSite strict sessions, same-origin checks and CSRF enforce writes. Every save is principal/request/body/path-bound, version checked and audited. Cross-business reads and edits return 404. Saved drafts start unverified; editing reviewed wording resets it to draft. No publishing or outreach endpoint is implemented. The UI clears private captions on observed session expiry and logout, rejects stale responses, serializes submissions and safely retries a lost acknowledgment. Private saved draft text is not cached in browser storage; a before-navigation warning protects unsaved edits.

The JSON ledger remains a single-writer pilot design with one owner/workspace per email, twenty drafts/workspace, a 256KiB ledger and 5,000-event ceiling. No team invitations or distributed deployment. A host attacker can rewrite the audit store; hashes are not tamper-proof protection against that host. Auth/session rate limits remain memory-scoped and reset on restart. A stale lock after an unclean exit requires operator inspection, never automatic deletion. Browser-blocked sample storage has current-tab retry protection; cross-reload sample identity cannot be guaranteed when storage is unavailable.

## Backups and recovery

Existing signed encrypted Growth backups include businessWorkspacesProduction whenever a production ledger exists, even with business access disabled. The read-only fallback validates identity, audit and scope without opening a writer, altering state or reenabling access. Missing/corrupt ledger or identity fails backup closed, so it cannot silently omit known business data. No session, challenge or provider credential is backed up.

Restore: node scripts/restore-business-workspaces.mjs <encrypted archive> <private-key-file> <new-empty-directory> production. This requires the production envelope and production ledger scope; staging archives cannot be mixed in. Restore only into a separate location. Sessions are not restored; users must sign in again. Never overwrite the live ledger or reset request/audit history. No private recovery key goes to Railway.

Before accepting any real customer data: verify a live encrypted archive includes this field, independently restore it, confirm backup health covers failure/missed runs, approve retention/deletion handling and privacy wording, approve scoped auth delivery/first enrollment, and verify actual sign-in delivery. These are activation gates, not claims already proven by synthetic tests. No new storage credential is required for the code-only closed candidate; any future credential/access grant requires its exact scope to be reviewed.

## Acceptance and rollout

Staging source d8cd727 includes the updated UI. Supported Node22 staging suite: 1,274 passed, one existing skip. Actual staging boot, two synthetic sign-ins, cross-workspace rejection, exact sample deduplication, unchanged original packs, signed encrypted download and separate CLI restoration passed. Current candidate tests additionally exercise production scope with two fictional owners, no recovered sessions, closed routes, no production mailbox, retention of backup coverage with access off and corrupted identity failure. Test transports are simulated; no emails/provider requests are sent.

A protected hosted staging walkthrough needs a fresh owner sign-in to read the synthetic test mailbox. Do not claim that step complete from unit or HTTP tests. Candidate full-suite results, exact SHA and hosted verification belong in the dated release receipt and PR body. Release is held until the remaining acceptance evidence and exact user deployment approval are recorded.

After approval, pin only Insights to the exact candidate SHA and keep both new switches off. Verify anonymous business routes closed, existing owner Growth Desk unchanged, PR128 attention still waiting/complete as naturally observed, email off and existing ingest/retention/backup health. Create no live test account or event.

## Rollback

Repin only Insights to efc8cad while retaining the volume and ledgers. With the approved closed release no business data should have been admitted. If business data is ever admitted later, retain a verified encrypted archive before rollback: old code omits this new field from backups. Do not remove files or restore an older archive over live state. Feature disablement in this candidate preserves read-only business backup coverage; code rollback to older readers does not. Keep email, publishing and outreach off throughout.

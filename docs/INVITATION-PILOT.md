# Insights invitation-only pilot

Prepared December 18, 2026. No external pilot business has been selected.
Production business sign-in and all new email switches remain off.

## Owner experience

An operator explicitly enrolls an owner for at most 30 days. Enrollment does
not send an invitation. At `/business`, the owner requests a transactional,
single-use sign-in link and opens it in the initiating browser within ten
minutes. A session lasts 30 minutes. The owner can create one private workspace,
bring across a sample, and save/edit up to 20 drafts. Review is an explicit human
action; this experience cannot publish or send outreach.

No enrollment, expired enrollment, a bad browser binding or a used link grants
access. Enrollment expiry is checked at redemption and on every API request,
including existing sessions. Changing/removing enrollment requires a reviewed
configuration update and restart; restarting invalidates all in-memory sessions
and pending links. There is no open-registration or automatic-invitation route.

## Exact dormant production configuration

On the Insights service only:

```
GROWTH_BUSINESS_WORKSPACES_ENABLED=false
GROWTH_BUSINESS_INVITE_PILOT_ENABLED=false
GROWTH_BUSINESS_AUTH_EMAIL_ENABLED=false
GROWTH_BUSINESS_PILOT_ENROLLMENTS=[]
```

Do not change funnel email, publishing, outreach or existing customer settings.
For a later approved pilot, the enrollment JSON has at most five unique records:
`[{"email":"approved-owner@their-business.ca","expiresAt":"ISO-8601 UTC"}]`.
Only approved real identities go in production. The example is not enrolled.
`GROWTH_BUSINESS_PILOT_RESEND_KEY` must be a dedicated Sending-only key restricted
to ebenova.net, privately stored. It has not been created by this code change.
There are no provider secrets in client code, backups or configuration examples.

## Transactional transport and limits

The adapter accepts only an enrolled recipient and an exact own-origin sign-in
URL. Sender, subject and body are fixed; arbitrary content, CCs and attachments
are not supported. This requested authentication email does not subscribe a
recipient to marketing and is separate from monitor/outreach unsubscribe flows.

Staging real delivery is restricted to info@ebenova.net and two lifetime attempts.
Production is limited to 50 lifetime attempts, ten per UTC day overall and three
per recipient per UTC day. Reservation is durable before contacting Resend.
Failure, timeout and ambiguous outcomes consume an attempt. No automatic resend
occurs. Accepted retries use the same provider idempotency key and local result.
The API also has per-process request throttles. Production pilot admission is
operator controlled; this is not a complete public anti-abuse solution.

## Backup, recovery and rollback

Workspace state and hashed email-delivery reservations are included in encrypted
Growth Desk backups, including when business access is switched off. A failed
budget/identity check fails the backup closed. Auth tokens, sessions, mail links,
raw recipient addresses and credentials are absent from the delivery ledger.
Workspace ownership addresses remain part of the encrypted workspace archive.

`scripts/restore-business-workspaces.mjs` restores to a separate empty directory.
The delivery ledger is restored on a recovery hold. Do not clear the hold or
reset the budget without reconciling accepted/uncertain records against Resend.
Restore does not restore invitations or authentication and never sends mail.
Missing ledger with an existing identity witness and a held writer lock both
fail closed. A crash may require manual lock inspection after confirming no
process is writing; never remove an active lock to force service startup.

To close access, disable AUTH_EMAIL, INVITE_PILOT and WORKSPACES and restart the
single Insights replica. Keep its volume, ledger, identity and backup coverage.
Use the previous pinned production commit ada2e8676fad6036e753c21bedd373dd21f6e163
only after checking compatibility; do not overwrite data with an older backup.
If code rollback drops email-budget backup support, keep the encrypted current
archive and leave all business access closed until the current reader returns.

## Remaining activation gates

- Dedicated staging credential, one requested internal sign-in delivery and
  provider acceptance/inbox verification; synthetic transport tests are not proof
  of inbox delivery.
- Review the exact production commit and backup/recovery receipt. Approve that
  code release separately from enabling owner access and transactional mail.
- Choose a pilot business/owner and confirm its invitation expiry and privacy
  notice. No external owner is available yet; do not invent an enrollment.
- Pilot deletion/retention requests remain operator handled. Public self-service
  account deletion and large-scale abuse prevention are outside this release.

Other mail stays off, human approval stays required, publishing stays disabled,
recurring outreach stays paused and existing clients remain unchanged.

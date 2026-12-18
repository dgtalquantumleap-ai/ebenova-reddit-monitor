# Needs attention — local staging handover

Historical local-staging record. The production approval candidate and current limits are documented in `ATTENTION-PRODUCTION-APPROVAL.md`. Hosted synthetic desktop/mobile acceptance is recorded separately; it did not connect the real production ledger.

## Status and scope

Built on deployed Insights baseline `836fcc7` in branch `staging/signup-needs-attention-20261218`. This is a local staging candidate, not a hosted staging or production deployment. Existing hosted staging has a separate stack of business/signup experiments; it was not overwritten by this production-baseline feature branch. No service configuration, credential, customer, booking, draft or demo routing was changed.

Email dispatch remains off, human approval required, publishing disabled and recurring outreach paused. No new package or schema change. The panel is default off via `GROWTH_FUNNEL_ATTENTION_ENABLED`; it is available only with the existing authenticated owner session and an active all-sources funnel. Ordinary visitors and other owners cannot retrieve it.

## What appears

In Growth Desk, under Website and signup observations, Needs attention shows confirmed form validation failures immediately and signup clicks/first form input without a matching account creation after 30 minutes. It reports a pseudonymous journey code, the signup service, last recorded step and time, observed/missing steps and a manual review suggestion. Matching account creation resolves an item even if events arrived out of order. An ordinary website visit is not an issue.

It does not identify a person or expose contact details, form values, raw identifiers, error payloads, provider responses or credentials. Only a generic validation category is available from the present source. Canada/U.S. service labels are not a claim about business location. Missing handoff links, device changes, consent refusal and late delivery limit interpretation. Possibly left signup is an observation, not proven abandonment. Checkout, payment and activation are outside this panel.

Recent activity is counted separately. Results are limited to the retained seven-day event history, at most 50 displayed items with an exact total. Manual refresh makes a read-only request; there is no polling or automatic contact. Refresh errors clear stale items and do not show an all-clear. Expired sessions hide diagnostics. Sanitized recovery omits raw event bodies, so a recovered ledger reports limited coverage until an operator resolves recovery hold. Existing seven-day raw expiry and backup format are unchanged.

## Validation

- Initial four feature tests observed failing before implementation, then passing.
- Ten feature tests cover the 30-minute boundary, failures, completion in either order, duplicate events/restart, CA/U.S. separation, exact/missing handoff links, ordinary visits, 50-item limit, raw-data rejection, owner HTTP authentication, privacy, no sending, seven-day expiry, isolated sanitized recovery, actual client rendering, explicit refresh, errors and logout races.
- Actual signed HTTP input reaches the existing gateway and owner-only state. Account creation resolves the item. Existing seven draft packs remain byte-for-byte equivalent in the returned state. Email reservation attempts stay zero.
- Full Node22 regression run with concurrency four: 1,226 passed, zero failed/cancelled, one existing skip. The initial unrestricted baseline had one existing HTTP setup timeout; isolated rerun passed all four tests and final full run passed.
- Local application boots with synthetic data. Chrome could not connect to loopback. A self-contained local visual fixture was prepared, but browser policy forbids file URLs; no desktop/mobile screenshot verification is claimed. Client behavior and mobile CSS are exercised automatically; hosted visual acceptance remains pending.

## Reproduce

Use supported Node22. Run `node --test --test-concurrency=4 test/*.test.js`. For a synthetic local app run `node scripts/preview-signup-attention.mjs` and open `http://127.0.0.1:8767/growth` in a local browser. The console prints the fixture-only access password; it grants no real account access. No `.env` is loaded and external provider requests are forbidden. The preview uses temporary, fictional state and never opens a production database.

## Promotion and rollback

Before hosted deployment, apply this narrow diff to the intended staging stack, verify original drafts/business state are preserved, and enable only the attention flag there with email dispatch explicitly false. Test the authenticated panel at desktop/mobile widths. Any production rollout requires its own exact release approval. Do not merge the old staging stack wholesale.

To hide the panel set `GROWTH_FUNNEL_ATTENTION_ENABLED=false`; collection/retention/backup and existing clients are unaffected. Code rollback to baseline `836fcc7` requires no data migration. Keep email dispatch off throughout. Existing encrypted backups remain unchanged; this panel deliberately adds no second journey store.

# First-use repairs — December 16 2026

## Authorized production promotion

The owner authorized final checks and deployment of these tested first-use fixes to ebenova.org. The release applies only commit 250ab14's first-use delta to production baseline 56d927b16bb3a5f088dc1dcef8ffbe8e4c5507a9. It excludes staging-only weekly workflows, source adapters and preview routes. The original staging evidence and restrictions below describe that earlier rehearsal.

Production scope: existing Insights service 3a546efd-e63b-427b-93ca-2a9b9d01b72b in environment 066ca1a3-c2ba-422a-9ee6-a8b49fe3a256 only. Preserve /data volume 689f24fe-eead-4234-b7ea-449a15894b55, variables, credentials and all approval/distribution gates. No migration, provider call or stored draft import is needed. Roll back only the source to main at 56d927b16bb3a5f088dc1dcef8ffbe8e4c5507a9; preserve data. Production owner credentials remain handled by the existing gateway, not the staging password.

Release checks: supported Node22 full regression suite, dependency audit, production-gateway boot/auth/CSRF/closed-action and seven-pack preservation tests, diff-scope review, then anonymous live sample/handoff and mobile verification. Do not send pilot requests, create accounts, save reviews, generate content or call provider actions during the live check. Public enrollment is still assisted; sample transfer stays same-tab browser-local and unapproved.

## Original staging rehearsal

Based on hosted staging 706b5ce42cc3ae9c192d116a9fccc57c01e3c863. Production is excluded.

New visitors see private-pilot availability beside the sample action, an explicit mailto Request pilot access, and existing-owner credentials inside a disclosure. This is an access-request route, not automatic account enrollment. Owner authentication, authorization, CSRF, session expiry and saved-review controls are unchanged.

Mobile form and result now follow the same visual and keyboard order. Update moves focus and scroll to the result heading with no animation. Exact edited captions transfer only after Continue with this sample. The destination presents an editable, explicitly fictional local review area, separate from protected saved campaigns. It persists in the same tab through login/reload; it is not a saved business draft or verified evidence, and cannot confer approval. Missing/corrupt/unavailable browser storage fails closed. No text is placed in URLs or submitted to a server by the transfer.

Validation: baseline 1,227 passed/one skipped; final 1,231 passed/one skipped, zero failures. Four new behavioral/structure tests cover focus, exact transfer, reload/edit preservation, safe text, scoped clearing, storage failures and access boundaries. Existing owner isolation tests pass. No package, schema, variable or credential changes. Local browser preview failed to connect; hosted browser verification is recorded separately.

Deploy only existing Insights Growth Staging service 86cdcba0-86c6-45d1-9f8d-82c34d97350c in environment 5b93b0c9-1fc2-4d7a-8118-9b1e9b9b65f6. Keep volume, sleep and all feature gates. Roll back that source to staging/insights-visual-polish-20261216 at 706b5ce42cc3ae9c192d116a9fccc57c01e3c863 without data rollback. Human approval required; publishing disabled, outreach paused. No existing drafts, clients, bookings or demo routing changed.

## Future Front Desk direction
Owner requested email, Slack and SMS communication with the business agent. Plan a common authenticated command intake into Core, scoped per business/principal/channel. Begin with read-only status queries and draft preparation; expand to bounded business workflows with policy, explicit consequential-action approval, idempotency and independently verified outcomes. Channel identity must not by itself authorize an action. This records direction only; no channel or new access is implemented in this release.

Production candidate verification: Node22.23.4 full suite 1,186 total / 1,185 passed / one existing skip / zero failures. npm audit --omit=dev: zero advisories. Existing production gateway tests boot successfully, preserve seven saved draft packs and reject unauthorized access and publishing. No staging-only weekly assets or design-preview route included. Live pre-release suppression health returned healthy:true; protected state returned401. Deployment receipt records final live browser results separately.

# Insights usability staging handover

## Approved production promotion — December 16

The owner subsequently authorized final checks, merge and production deployment of PR #117. The release candidate is now based on current production `23d152849062f07266d0b169f16f9936c62ea48c`, with only this usability change applied. Unrelated staging features are excluded; package manifests, gateway authorization, storage schemas, worker entrypoints and provider configuration are unchanged from production. The staging-only weekly review UI is not imported.

The production-based suite passed 1,179 tests with one skipped. A new gateway test checks anonymous sample access, owner-only saved state, unchanged seven draft packs, disabled distribution and rejected publication. Dependency audit found zero advisories. Additional browser checks verified 44px navigation targets, improved green-rail contrast, mobile main x=0 and keyboard skip focus. Full release verification is recorded separately with the deployed commit and outcome.

Production rollback: redeploy the prior production commit `23d152849062f07266d0b169f16f9936c62ea48c` to only `ebenova-insights` in its existing production environment, preserving all variables and `/data`. No data migration or data rollback is part of this release. The original staging-only scope and rollback below are historical staging instructions.

Scope: repairs from the December 16 UI audit. This is a staging-only change, based on the staging service's pinned `7b941384cbc7311df8507ea39ed64ff897911e7d`. No production merge or deployment is included.

## What changed

- Homepage offers a no-account fictional sample and a separate saved-workspace link; tracking copy describes the internal pilot accurately.
- Sample renders a useful editable caption and text graphic without a model, provider, signup, or server write. Edits persist in the current browser tab; reset affects only this sample. On phones the result precedes optional setup fields.
- Saved marketing drafts appear before research and diagnostic controls. Facebook is shown first; other channel variants are collapsed. Original draft indices, versions, sources and review actions are preserved.
- Existing monitor replies are labelled separately from marketing drafts. Empty states explain their scope and offer the sample. Optional tours no longer interrupt the first task.
- Legacy mobile layout no longer keeps a sidebar-width gutter. Main setup inputs have persistent labels, keyboard focus is visible, skip links target focusable main content, and motion preferences are respected.
- Sign-in and setup copy use plain language and remove immediate-customer and timing guarantees. Provider names are no longer the primary draft task labels.

## Validation

- Supported Node 22.23.4 full regression suite: 1,226 tests, 1,225 passed, one skipped, zero failures/cancellations (`--test-concurrency=4`). The first unrestricted run timed out in an existing monitor HTTP test; its isolated rerun and two bounded-concurrency full runs passed.
- New tests cover anonymous sample routes/assets, protected-state denial, closed send route, local-only behavior, safe text rendering, caption preservation and scoped reset.
- Browser exercised a disposable synthetic local store with seven editorial packs and no provider credentials. Saved draft queue appeared approximately 515px from the viewport top at 390px, previously over 3,000px down.
- Legacy monitor layout checked at 320, 390, 768 and 1440px without horizontal overflow. Sample customization and caption reload preservation passed; keyboard skip navigation and persistent labels checked. No console errors on the final sample screen.
- Subtitle contrast changed from the audited 3.85:1 pair to `#a9b6c7` on `#0d1520`. This is a targeted accessibility repair, not a full WCAG conformance certification.

## Safety and rollback

No database/schema changes, migrations, packages, credential changes, customer writes, collectors, senders, publishing workers or billing changes. Human review stays required. Publishing is disabled; recurring outreach stays paused. The seven saved posts are not imported, rewritten or approved by this release.

Deploy only to `Ebenova Insights Growth Staging` / `staging` / `insights-growth-staging`, preserving the existing `/data` volume and all variables. Pin the reviewed branch commit. Verify `/health`, `/site-preview`, `/growth/sample`, assets, protected state and closed send route. Do not point production at this staging branch.

Rollback: reconnect the same staging service to `staging/receipt-review-20261210` pinned at `7b941384cbc7311df8507ea39ed64ff897911e7d`. Preserve the volume and environment variables. No data rollback is needed for these presentation changes.

## Limits

This makes a first useful sample available without onboarding; saved campaigns remain a private owner pilot. It does not create public multi-tenant account onboarding or grant source access. Legacy monitoring remains a separate existing workspace, explicitly linked at `https://ebenova.org/dashboard`; that link is not a new staging monitoring backend. Moderated tests with business owners are still needed to measure real task success. No claim of friction-free or 100% usability is made.

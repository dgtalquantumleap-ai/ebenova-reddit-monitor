# Insights contrast, type and template-density pass

## Authorized production promotion

The owner subsequently authorized final checks and deployment to ebenova.org. This production candidate applies only this cleanup to production baseline `633ce69d59f2e0d5dd1119830cde517346945505`. Staging-only preview routes and unrelated staging work are excluded. Source eligibility is metadata for setup; the registry, existing monitor records, worker dispatch, storage schemas, approval rules, provider configuration and package manifests remain unchanged.

Template counts now include only sources offered at confirmation; a synthetic preset containing two excluded sources verifies that one eligible source is displayed and selected. No live scan, monitor creation, email or publication is needed for verification.

Rollback: repin only the existing production Insights service to `633ce69d59f2e0d5dd1119830cde517346945505`, preserving `/data`, variables and feature gates. No data rollback or migration is required. The staging-only scope and test totals below describe the earlier staging rehearsal; the production release has a separate dated verification receipt.

Authorized scope: staging only. Human approval required, publishing disabled, recurring outreach paused, production and existing clients unchanged.

Design: retain the established green rail and dark workspace. Use Inter for application tasks, with 32/40px H1, 24/32px H2, 20/28px H3, 16/24px body and 13/20px supporting text. Keep the serif wordmark as branding. Use readable muted text on dark surfaces and separate dark text tokens on light template cards. Avoid changing every arbitrary inline color across unrelated panels.

Put the business description and action before an optional, natively keyboard-accessible “Choose a starting template” disclosure. Keep the existing preset selection callback and confirmation step intact. The disclosure starts closed; users do not have to configure a template to begin. No source, provider or workflow capability is added.

Validation: baseline Node22 suite; contrast-ratio checks for declared foreground/background pairs; synthetic browser checks at narrow and wide widths, H1/H2/H3 computed hierarchy, keyboard disclosure, preserved form input on disclosure toggle, preset selection leading to confirmation without any POST; regression suite. Provide a read-only visual staging preview. It contains fictional data and cannot create a monitor or call a provider.

## Source and stale-content cleanup

The owner additionally requested removal of sites not scanned and stale information/data. New setup and help now use fetched catalogue metadata without a hard-coded fallback. Unavailable sources, Reddit awaiting approved access, and RSS/Telegram requiring additional configuration are not offered. The canonical registry and existing stored monitor selections remain unchanged. Source metadata describes configuration eligibility, not a verified successful live scan. No collector or provider access was enabled to establish this list.

Removed outdated hard-coded source/outage displays, guaranteed scan timings, the unsupported conversion statistic, and weekly-match forecasts. Preview hit counts are labelled as partial returned results. Existing client data, historical results, audit records, suppression history and saved campaign drafts were not purged. The read-only design example uses fresh fictional data rather than copying production records.

## Results and deployment boundary

Baseline: 1,225 passed / one skipped. Full Node22 suite after changes: 1,227 passed / one skipped with concurrency two. The first concurrency-four run hit the existing incomplete-upload deadline test; its isolated seven-test file and full concurrency-two rerun passed without changing deadline enforcement. Final focused eight-test run passed after copy cleanup.

Browser: desktop headings 32/24px Inter; main input around 500px from top (previous audit approximately 956px). Native disclosure opens/closes with Enter and retains typed input. Selecting the fictional barbershop reaches confirmation with only configured choices; no create button was pressed. Forecast row and unavailable-source chips were absent. Read-only preview reflows at 320 and 390px without overflow; mobile headings 28/22/20px; helper color resolves to #a9b6c7. No console errors. Declared semantic pairs exceed 4.5:1 in default, selected and hover states. This is not a full WCAG certification of every legacy modal.

Staging source baseline is 03505d713aca989cd08255ce17306da49cb87054. Existing backend features, volume and variables are retained. Roll back by repinning the same staging service to that commit, without data or credential changes. The new `/design-preview` page is a static, read-only visual example; functional React setup was tested separately with local synthetic fixtures. Any future production promotion must apply this task's delta to current production and exclude unrelated staging features.

Deployment: preserve the existing Growth Staging backend, variables and volume; only update its pinned source after checks. Production promotion is a separate future release and must contain only the visual delta against current production, excluding other staging work.

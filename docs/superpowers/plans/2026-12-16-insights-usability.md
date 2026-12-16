# Insights usability implementation plan

**Goal:** Repair approved audit findings in isolated staging.
**Architecture:** Existing Express/static pages, additive styles and local-only sample; no backend data changes.
**Spec:** ../specs/2026-12-16-insights-usability-design.md

## Constraints
Keep human approval required, publishing disabled and recurring outreach paused. Preserve saved drafts, existing monitors, clients and demo routing. No packages, credentials or new paid services.

## Tasks
- [x] Add failing route/UI contract tests for anonymous local-only sample and asset delivery.
- [x] Add sample page/editor, homepage consistent entry and honest tracking copy.
- [x] Repair dashboard mobile layout, labels, claims, draft navigation and empty states.
- [x] Reorder Growth Desk to show drafts first; preserve field IDs/action/version semantics and move diagnostics to details.
- [x] Run focused/full tests and actual local staging browser checks including keyboard and narrow widths.
- [x] Prepare exact staging-only artifact, rollback and verification report; do not merge production.

## Review focus
Anonymous sample must not call APIs or impersonate a real lead; HTML in user input must render as text; sample storage errors must not blank the screen; owner and legacy-monitor access must remain available; rearranging sections must not change saved draft bodies or approval state.

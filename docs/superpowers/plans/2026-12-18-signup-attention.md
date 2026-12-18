# Signup Needs Attention Implementation Plan

**Goal:** Show confirmed signup validation failures and cautiously labelled incomplete journeys in an owner-only staging panel.

**Architecture:** Derive bounded diagnostics from existing consented events with no schema or retention changes. Add a default-off owner summary field and render it using safe DOM text operations.

**Tech Stack:** Existing Node22, SQLite, Express, browser JavaScript and node:test. No new dependencies.

**Spec:** ../specs/2026-12-18-signup-attention-design.md

## Constraints and review focus

Email dispatch off, human approval required, publishing disabled, outreach paused. No production service change. Test out-of-order delivery, CA/US isolation, false abandonment, retention/recovery coverage and hostile/raw-data exposure. Retain current draft packs and backup format.

- [x] Add deterministic read model and tests for failures, 30-minute threshold, linked completion, duplicate/reordered delivery, missing links, limits and privacy.
- [x] Integrate read-only storage query and owner state behind default-off flag; test authentication, restart, sanitized restore and no network calls with email off.
- [x] Add responsive Needs attention rendering, explicit refresh and safe empty/error/coverage states; exercise real client code and HTTP routes with synthetic data.
- [x] Run focused and full regression suite, boot a synthetic staging preview and record limitations and rollback. No production deployment.
- [ ] Hosted desktop/mobile visual acceptance: Chrome cannot reach loopback and browser policy forbids local file URLs. See `docs/SIGNUP-ATTENTION-STAGING.md`; no visual pass is claimed.

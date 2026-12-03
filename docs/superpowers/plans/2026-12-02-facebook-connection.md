# Facebook connection implementation plan

> Execute inline with superpowers:executing-plans; no external state changes until reviewed.

**Goal:** prepare and test an identity-only Facebook connection for the isolated growth desk.
**Architecture:** injected fetch adapter, protected status/check routes, explicit disconnected publishing state.
**Stack:** existing Node/Express and node:test; no packages.
**Spec:** ../specs/2026-12-02-facebook-connection-design.md

## Global constraints
Only Ebenova Front Desk; no publishing, ads, other Page access or credentials returned to UI. Token stays server-side. No production change. Check numeric ID and exact Page name; never infer publishing readiness from identity.

## Review focus
Expired/wrong token; wrong Page; provider redirect; provider errors echoing tokens; unauthenticated or cross-origin checks.

- [x] Add adapter tests for absent credentials, correct/wrong identity, provider errors, redirect refusal and bounded reads. Missing module failed first; HTTP test separately failed 404 before routes were added.
- [x] Implement fixed-host read-only adapter and private CLI; run tests. The 8-second abort signal is present; actual network timeout was not live-tested.
- [x] Test protected HTTP check/status endpoints with synthetic tokens only; implement routes with existing session/origin/CSRF checks.
- [x] Run growth regression tests, document connection/rollback and full-suite limitation. Node22: 63/63 growth tests passed. Full baseline repeatedly has the pre-existing outbound-webhook remote timeout assertion failure. No hosted deployment or provider token.

Follow-up: the supported Windows computer-use method recovered UI control. Profile and cover are now saved and visually verified on the Front Desk Page only. Official Meta developer dashboard shows a suspended developer account under Platform Term 7.e.i.2; its appeal form is open and untouched. Meta app creation, access-grant approval, private token storage, live identity preflight and actual approval/scheduling workflow remain outstanding until official account restoration. Do not label this preparation a live connection or infer the suspension's cause from generic policy wording.

Follow-on owner direction: if Front Desk pilot succeeds, add two more products. Defer onboarding them until separate product/brand/evidence/Page/approval isolation is designed and tested; current growth staging remains one internal Front Desk workspace.

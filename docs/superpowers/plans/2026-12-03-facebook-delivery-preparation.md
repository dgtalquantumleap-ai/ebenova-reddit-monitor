# Facebook photo-delivery preparation

User approved proceeding with the Facebook connection and the first campaign. Current direct Console check: developer account remains suspended; December2 appeal is still In review. No credential or grant can be prepared through that restricted account. Do not create another identity or resubmit the appeal.

Implementation choice: build a fixed-Page, scheduled-photo transport and a separate durable approval/delivery workflow, tested with fake responses only. Keep both production and staging runtime transports disconnected. This makes useful progress while access is pending without pretending a live permission check succeeded. Do not promote simulation approvals or use the existing simulator provider ledger for real work.

Scope: existing TypeScript-free Node22/ESM architecture and locked packages; no new package, credentials, Redis keys, collector, ads endpoint, automatic retries, job scheduler or production deployment. Optional delivery ledger lives in the existing atomic Growth store only when this component is explicitly initialized. It must be validated/recovered before use. Runtime imports and public publish routes remain absent in this slice.

Transport: fixed graph.facebook.com/v27.0 host; exact Ebenova Front Desk API Page1535057569681552 and name; token in bearer header only; redirects refused; bounded responses and deadlines; identity check before POST; upload PNG bytes as multipart to the fixed Page/photos endpoint, with approved caption/alt text and scheduled Unix time. Meta enforces its actual posting permissions. No claim that identity means permissions verified. Read back photo and post identity, caption, alt text, media association, publication time/status and Facebook permalink. Record original submitted hash but do not claim Meta's resized bytes equal that hash.

Workflow: authorize existing internal actor on every command. Prepare only a reviewed Facebook draft with current matching licensed/owned evidence, fixed Page and exact rendered image/caption hash. Separate exact-content/time acknowledgement binds an immutable approval. Persist submission intent before any external write; hold the store lock while doing the final current-content/policy check and bounded provider call. Only one attempt per approved item; duplicate content remains blocked across uncertain outcomes, even if a caller changes its proposed time. Retry of completed dispatch returns stored state; uncertain/no-ID attempts require manual review and cannot write again. Known IDs allow GET-only reconciliation. Restarted in-flight jobs become uncertain. Cancellation is supported before dispatch only; provider-side cancellation is a future explicit action, not implied by a local state change.

Tasks:
- [ ] Test then implement fixed transport, sanitized errors, wrong Page rejection, binary upload and readback contracts.
- [ ] Test then implement distinct approval ledger, source binding, concurrent dispatch, crash/timeout recovery, cancellation and disabled-gate behavior.
- [ ] Full suite, one independent review and one synthetic deployed-staging rehearsal using a separate temporary fixture, if safe execution is available. Never mutate existing packs to test.
- [ ] Document exact capability and remaining live gates. Keep new branch unmerged and production unchanged.

Acceptance: no network request when disabled; no token in URLs/errors/state; zero real Meta writes in tests; unapproved/stale content cannot reach POST; duplicate/restart/timeout tests count at most one create; real permission/access requirements remain unresolved; existing seven drafts and Nigerian Page untouched.

Primary references checked December3: https://developers.facebook.com/documentation/pages-api/posts ; https://developers.facebook.com/docs/graph-api/reference/page/photos/ ; https://developers.facebook.com/docs/graph-api/reference/photo/ . The photo reference documents alt_text_custom, caption, scheduled_publish_time and multipart source. These contracts still require real provider validation once developer access is restored.

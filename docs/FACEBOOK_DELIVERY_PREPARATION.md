# Facebook delivery preparation — 3 December 2026

## Status

The official Meta account-status page was inspected read-only on3December. It still states Developer account suspended, Platform Term7.e.i.2. The appeal submitted December2 at21:04MST remains In review. No new appeal, identity, app, grant or token was created. The existing Page and Nigerian Page were not edited.

Two disconnected components are implemented:

- `lib/growth/facebook-photo-transport.js`: fixed Ebenova Front Desk Page/photo endpoint; scheduled PNG upload; identity check; bounded bearer-authenticated requests; redirect refusal; sanitized errors; GET-only readback.
- `lib/growth/facebook-delivery.js`: separate exact-content/time approval; durable intent before external submission; one attempt; uncertain/restart hold; no automatic repeat POST; duplicate-content reuse; GET-only reconciliation when provider IDs are retained; cancellation before dispatch.

Neither component is imported by production or staging HTTP runtime. There is no live publishing endpoint, provider token or new collector. Existing scheduling remains a simulator and cannot supply an approval to the new component. No posts, messages, ads or purchases were made by these components.

## Important limits

All provider tests use synthetic responses. No live capability, token expiry or publishing permission has been verified. `permissionsVerified` remains false. Meta enforces actual permissions at the provider; our identity GET is not evidence of posting access.

The transport currently supports a single scheduled photo,10minutes–30days ahead, with exact-second time and a fixed1080×1350 PNG. It does not implement arbitrary Page selection, video, Instagram, ads, immediate publication or provider-side cancellation. The latter must not be represented by a local cancelled status after submission.

Readback checks photo/post Page identity, caption, custom alt text, media-ID association, scheduled timestamp, publication status and a narrowly accepted fixed-Page Facebook permalink. It records the original submitted image hash but explicitly does not assert that Meta's resized image bytes have that hash. Actual scheduled/published response field availability and permalink format must be tested after account restoration; absent or changed fields hold the item uncertain, not successful.

If a write times out without returning IDs, automatic reconciliation cannot discover a safe match. The item remains uncertain and spent; staff must investigate the Page manually. No resubmission is allowed. This avoids an exactly-once claim that an external API cannot establish for us.

The ledger uses the existing atomic single-writer Growth store only when the component is explicitly constructed. Do not run multiple store instances/process writers against the same state file. Initialization validates delivery snapshots/audits and recovers in-flight attempts to uncertain. No runtime currently constructs it; hosted tests use temporary synthetic stores rather than the private workspace.

## Validation

Run on Node22 with locked dependencies:

`node --test --test-reporter=spec test/growth-photo-transport.test.js test/growth-facebook-delivery.test.js`

Initial17 tests passed: disabled/default gates, strict input, wrong Page, binary upload and schedule fields, no secret leakage, disconnect before POST, invalid/oversized/redirect responses, separate approval, changed/revoked/expired evidence, concurrent dispatch, timeouts, known-ID readback, wrong caption/Page/media/alt/time, durable interrupted intent, pre-dispatch cancellation and corruption detection.

Independent review found that an approved record's mutable fields needed snapshot rehashing immediately before submission. A regression first demonstrated an unapproved caption reaching the fake provider, then passed after the fix; caption, alt text, Page and image-hash mutations now cause zero creates. Re-review found no blocker for keeping this preparation disconnected.

## Connection release gates

1. Meta officially restores developer access.
2. Review the correct app, Page, minimal permissions and token expiry; approve any credential/access creation at its final step. Store only on the isolated staging service.
3. Wire an authenticated staging route to the new ledger under an off-by-default gate. Preserve simulation separation. Add end-to-end UI tests and explicit exact-content publication approval.
4. Verify real Page/photo and readback contracts with a separately approved first post. A fake-provider pass alone cannot enable the live gate.
5. Complete provider-side cancellation and token-expiry/error alerts before calling the scheduling product complete. Recheck original approval if content, destination or time changes.
6. Release production only after review; never silently reuse another product's token or change existing clients/demo routing.

Primary contracts: [Page posts](https://developers.facebook.com/documentation/pages-api/posts), [Page photos](https://developers.facebook.com/docs/graph-api/reference/page/photos/), [Photo fields](https://developers.facebook.com/docs/graph-api/reference/photo/).

Staging rollback: repin the preceding staging code779eaf3 and change any custom build-test command to `node --check growth-staging.js` in the same staged patch, since older code lacks these new test files. No new delivery ledger exists in the real workspace; do not delete or reset its state. Production remains outside this change.

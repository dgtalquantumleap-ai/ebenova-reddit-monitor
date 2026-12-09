# Staging security remediation — December 9, 2026

Scope: existing protected Growth staging only. No production deployment, provider credential change, email, collection, publication, booking or outreach activation.

## Dependency changes

The baseline audit had31 advisories:2critical,14high,15moderate. Compatible updates removed both critical findings, leaving12; the required Apify4/node-cron4/Zod4 upgrades removed the obsolete vulnerable chains. The remaining query-parser issue required a qs override because Express4's pinned minor remained vulnerable.

- cross-spawn7.0.6 →7.1.2 (critical)
- proxy-addr2.0.7 →2.0.8 (critical)
- Apify3.x →4.0.0, node-cron3.0.3 →4.6.0, Zod3.x →4.6.7
- MCP SDK1.29.x →1.32.2; Express remains on major4 (4.22.1), with declared secure minimums.
- `overrides.qs=^6.16.1` forces the patched major6 series; the lockfile pins the resolved copies. The null/comma-array and shadowed-toString crash reproducer failed before the fix and passed after.
- Node remains22, with minimum22.15 required by the updated Apify SDK. Tested locally using22.23.4.

No blanket `--force`, ignored advisory, new unrelated direct package, collector activation or live SDK request. New transitive packages are only those required by the existing-package security upgrades. Unchanged native-platform libc metadata is preserved in the lockfile.

## Response contract

A narrowly scoped response boundary now forces `sendingEnabled:false` and `canSend:false` for JSON responses on suppression URLs, including shared authorization/origin/CSRF/parser errors. It runs before body parsing. Provider raw-byte verification still runs before JSON parsing and keeps its existing error/status behavior. Unrelated Growth APIs keep their original response shapes.

Regression matrix covers401auth,403origin/CSRF/signature/mailbox rejection,400malformed/validated input,413oversized provider request,404unknown suppression route and503unavailable storage/feature. Mixed-case route matching is covered. No transport is introduced.

## Verification and release gates

Baseline:1152 tests,1151pass,0fail,1existing skip. First upgraded full suite:1157tests,1156pass,0fail,1skip. Additional actual MCP initialization/schema-listing and connected-validator tests passed. Actor tests use a temporary local store only; cron tests create a stopped task and destroy it without running work; MCP test initializes/lists schemas without calling any tool. Final full suite, clean-install consistency, independent review and hosted Linux checks are captured in the external completion receipt.

Prior inherited-advisory and uniform-error-field gates are resolved in staging only. Production remains on its previous deployment until separately authorized. All other provider/backup/reconciliation/send-path gates from email-suppression-staging.md remain unchanged.

## Rollback

Keep outreach PAUSED and sending disabled. Roll back only the staging code/build pin to ee407ee17ec5d32194f4b9dee70519b2f08f6d68 / deployment85a6f9f2-a8fc-41a6-85b8-3f955b9ad29c if necessary. Retain the volume, acquisition ledger, identity witness, receipts and recovery holds. Do not restore an empty ledger or remove stop records. Old code/dependencies are only an emergency staging rollback, not an approved production release.

Official references: https://zod.dev/v4/changelog ; https://www.nodecron.com/migrating-from-v3.html ; https://github.com/advisories/GHSA-q8mj-m7cp-5q26 ; https://github.com/advisories/GHSA-6pq8-jhm2-2vcw . Registry metadata and exact delta retained beside the completion receipt.

Clean-install note: npmci succeeded in a separate fixture. npm10's ls emits two optional orphan WASM diagnostics (@img/sharp-wasm32/@emnapi/runtime) even on that fresh install; both have versions/integrities in the lockfile through platform wrappers. No missing/invalid required dependency remains after the secure qs range. This is recorded as a package-manager/platform diagnostic, not hidden as zero ls problems. Audit includes the graph and reports zero advisories; the hosted Linux build/rehearsal remains the final runtime gate.

Review fixes: declare patched Axios1.22.0 directly because the real Actor imports it and Apify4 no longer supplies it transitively. Offline tests now resolve and check declarations for actual service entrypoint imports without running them. The selected Actor Dockerfile now uses Node22-slim, enforces22.15+, uses non-root-owned copies and npmci against the lock. Container build/live Actor/provider behavior was not tested or deployed; those require separate authorized verification before any future Actor release. This does not alter the existing Apify deployment or Growth staging's separate Railpack entrypoint.

Hosted runtime selection: the first candidate builds safely failed before replacement because root railway.toml selected legacy Nixpacks/Node22.14 despite dashboard Railpack. Railway rejected a custom config-file path as deprecated and changed nothing. The staging branch now aligns the root/dedicated builder directives to Railpack and sets only this service's non-secret RAILPACK_NODE_VERSION=22.23.4. Main/live production configuration remains unchanged. Root startCommand remains the environment-aware launcher; staging is restricted to its Growth worker by existing launcher tests. No custom config-file path was saved. The hosted command prints the actual version before auditing/testing. Rollback restores ee407ee's old builder/source and old build command, preserving all data; the Railpack-only version pin is ignored by the old builder. No public endpoint, credential scope or paid action is added.

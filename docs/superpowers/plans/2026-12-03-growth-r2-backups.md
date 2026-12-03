# Growth Desk encrypted R2 backup plan

> Execute inline with superpowers:executing-plans; one fresh review before merging.

Goal: daily encrypted, sanitized Growth Desk JSON backups to dedicated private Cloudflare R2 storage, failed/missed-run alerts, and isolated recovery. Existing monitor Redis, generated images, clients and demo are excluded as in the approved point-in-time backup scope. Human approval and publishing settings remain unchanged.

Design: Cloudflare scheduled Worker at 09:00 UTC pulls a signed, read-only encrypted snapshot from Insights, uploads through a native bucket binding, reads it back and verifies SHA-256, then records success. No R2 API key is needed on Railway. Reuse the public recipient of the existing Bitwarden-custodied recovery key; private key remains local/off hosted services. Node AES-256-GCM with RSA-OAEP SHA-256 wrapping, source-bound authenticated headers. Independent UptimeRobot health monitor for failures and missing daily receipt after 09:15 UTC. No LLM or email credentials needed by the backup job. Separate staging bucket/Worker. Initially retain daily objects without automated deletion; actual volume is small. Cloudflare cron uses UTC and may take up to 15 minutes to propagate.

## Tasks
1. Backend encrypted snapshot/authentication and Worker upload/health: RED tests for raw-field removal, auth/time/nonces, no plaintext or mutation, tamper/wrong-key failures, failed PUT/readback, duplicate day, missing receipt, immutable bucket scope; implement with Node/Web crypto and existing dependencies. Wire only separate endpoint, default off. Full suite and independent review.
2. Deploy staging with synthetic state first, provision separate native R2 bindings, run real encrypted object round-trip and isolated recovery. Prepare/review any exact credential/access grant if browser policy requires it. Merge only this release, configure production-only read secret/public recipient, deploy dedicated scheduled Worker and independent alert monitor. Verify one real encrypted backup, restore locally/staging without exposing private key, test alert failure/recovery. Document object key, hashes, schedule, monitoring, storage scope and rollback. Do not change product approval/publishing, existing monitors or other services.

## Review focus
Authenticated route cannot return plaintext, accept unsigned/replayed requests or mutate state. Failure status cannot replace a newer success or mask missed runs. R2 daily objects must be bounded/immutable and readback-verified. Recovery key never leaves its existing local protected custody; keys match fingerprint. Staging/production prefixes and source endpoints must be pinned. No paid actions, model calls, client changes or silent resets.

# Front Desk Facebook connection

User request: finish the matching Page images and connect Insights. Only Ebenova Front Desk is in scope; no Nigerian Page changes, client/demo changes or paid promotion.

Approach: official Meta Pages API rather than browser scheduling or a third-party subscription. The existing growth desk remains an isolated, single-operator staging service. First establish a read-only identity preflight; authorization and publishing are distinct. A successful GET is not proof of posting permissions.

This preparation adds a protected status/check endpoint and a standalone private checker. The configured token is sent only as an Authorization header to graph.facebook.com, redirects disabled, timeout and response-size bounded. Page identity must match both the expected numeric ID and exact name. No token, provider body, raw exception or private identifiers beyond the public Page identity reach logs/UI. No token-entry HTTP endpoint or new dependency.

Expected API Page identity is 1535057569681552 (Business Suite asset), name Ebenova Front Desk. The public profile ID 61596812626158 is a separate observed identifier; a mismatch fails closed rather than trying other Pages. The provider must confirm the API identity before it is treated as connected.

Publishing remains disconnected in this slice. Next: obtain a dedicated Meta app/Page grant, verify exact granted scopes, then build an explicit approval record binding caption, image SHA-256, alt text, Page and scheduled time. Meta scheduling handles the actual timer. Ambiguous writes require reconciliation, not blind retries. Editing an approved package invalidates approval. No ad endpoints or ad permissions.

Limitations: Chrome control is unavailable; no Meta app/token has been created or stored. Existing growth drafts are not publication approvals. Failed Cloudflare image samples remain rejected for public use. Read-only token success proves identity only, not expiry, grant scopes or ability to publish. No production deployment is part of this unverified preparation.

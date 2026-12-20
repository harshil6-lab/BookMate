# BookMate security

## Phase 4.0 review

| Severity | Finding | Local remediation |
| --- | --- | --- |
| Medium | A queued browser request could acquire a newly signed-in reader's token. | Marketplace and rental clients bind to the initiating Cognito subject. Session changes cancel relevant reads and Admin exports. Private responses use `no-store`. |
| Medium | Concurrent or repeated sandbox renewals could advance a membership several times in one day. | Each plan can renew once per India business day. The existing DynamoDB version condition applies the check and write together. The two plans can still coexist. |
| Low | A signed WebSocket ticket could be requested repeatedly. | The ticket endpoint uses an atomic 12-per-reader-per-minute quota. The existing 45-second ticket is origin-bound and consumed once. |
| Low | The build lockfile included an affected esbuild version. | Updated to 0.28.1 and re-audited both dependency trees. [Advisory](https://github.com/advisories/GHSA-g7r4-m6w7-qqqr) |
| Defense in depth | Broad request acceptance and signed media lifetime widened exposure. | JSON bodies are bounded, JWT claims fail closed, responses add browser security headers, and private attachment links use a five-minute signature. |

## Authorization and data boundaries

API Gateway verifies the issuer, audience, signature and expiry. Lambda checks the access-token type, configured issuer/client, subject and route permissions. Cognito `sub` is the user key. Only verified group membership authorizes administration. Marketplace ownership, rental parties, thread membership and private-club membership also authorize access to individual records. CloudWatch application logs record operation metadata. Keep tokens, request bodies, recovery or handover codes, signed URLs, financial data and model inputs out of logs and support tickets. Access tokens can remain valid until their configured 15-minute expiry.

API JSON is capped at 24 KiB, with stricter per-route limits such as AI and WebSocket input where applicable. Browser UI renders ordinary text via React. The production policy allows self-hosted scripts and explicitly configured network destinations. It allows inline styles for existing UI styling. The CloudFront response headers policy sends `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer` as HTTP headers. Restrict CORS and WebSocket ticket origins to the actual frontend origins.

S3 remains private. Upload and signed-read authorization is scoped by object prefix and the associated record. Rental, chat and community attachment signatures expire after five minutes. Public catalog and avatar signatures retain a ten-minute validity. A previously issued signed URL acts as a bearer capability until expiration. Handover codes are time-limited, restricted by attempts, and consumed atomically by the assigned participants. DynamoDB protects the durable records at rest.

AI treats reader and model content as untrusted. Fixed tool access, server-side user context, validated output and live catalogue checks bound what the model can suggest. Verify regional access, account-side model settings and representative prompts after deployment. Phase 4.0 browser fixtures substitute model output and Cognito delivery. Application credentials use the runtime role and AWS CLI profile or OIDC. Frontend Vite configuration carries public endpoint and Cognito identifiers.

Rental quotes, fees, deposits and ledger amounts use server-calculated integer paise. DynamoDB transaction conditions, durable idempotency records and ledger receipts protect concurrent reservations, charges, refunds and settlements. Disputed deposits require authorized resolution. Payments, refunds, memberships, settlements and payouts remain sandbox records. The app accepts no payment credentials.

Share suspected incidents privately with the repository owner. Record the environment, timestamp, affected route and request ID. See [deployment and recovery](DEPLOYMENT.md) for account-side checks.


## Phase 5.0 hosting boundary

CloudFront signs S3 origin requests using OAC. S3 blocks public access, enforces bucket-owner ownership, encrypts objects and scopes distribution reads to the exact CloudFront distribution ARN. CDN responses add HSTS, frame-ancestor denial, frame denial, MIME protection and no-referrer. The HTML CSP independently limits browser script and connection sources. The SPA rewrite targets extensionless routes while missing static files remain errors. Hosting mode compiles only five validated public backend outputs. Authenticated calls continue directly to the backend and do not flow through the static CDN. The frontend publisher uses an environment-scoped OIDC role with no infrastructure mutation or object deletion permissions. Check account-side IAM findings and direct-origin denial before publishing. See the [submission verification record](IMPLEMENTATION_STATUS.md#phase-62-submission-verification) for the local credential scan and current test scope.

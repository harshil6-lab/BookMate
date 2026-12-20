# BookMate architecture

The React and Vite frontend uses Amplify Auth to sign in directly to a Cognito User Pool with SRP. The public app client has no secret. Cognito sends confirmation and reset codes by email and issues access, ID, and rotating refresh tokens. The SDK manages those tokens in tab-scoped storage. The authenticated API client sends the access token, refreshes it when needed, and retries an unauthorized identity read once.

The existing HTTP API routes public health to its original Lambda and sends marketplace and identity requests to a Node.js 22 Lambda. Private routes use the existing Cognito JWT authorizer. Lambda derives the stable subject and roles from verified claims, and Cognito administrators control membership in `Admin`. Disputes and chat reports use authenticated persistent review. Community moderation and administrative actions use the persistent services documented below.

API Gateway handles browser preflight with the same origin allowlist passed to Lambda. The public health route checks process liveness without connecting to downstream services. SAM gives API Gateway permission to invoke the function for this route. The Lambda role can write streams and events in the health log group. API access logs and Lambda logs default to seven days of retention. The HTTP API has a 10 requests per second steady-state limit and a burst limit of 20.

`backend/src/marketplace` holds the route dispatcher, field validation, DynamoDB repository and S3 adapter. The repository persists profiles, editions, physical copies and wishlists. The image adapter issues an owner-scoped S3 POST policy, validates and re-encodes the upload, and signs reads only after a visibility check. The Lambda role covers the four tables, their required indexes, its CloudWatch group and the image staging and validated prefixes. The private bucket enforces HTTPS, uses SSE-S3, and blocks public access.

The frontend maps API records to the existing Book and Reader components. It keeps CSS book cards lightweight and loads Three.js only when the detailed model opens. It refreshes signed URLs while active. The listing wizard autosaves unfinished input on the device and can store a reviewed copy as a private cloud draft. Rental and finance workspaces use the authenticated API and refresh persisted state after writes, while visible, and on focus. Messaging and rental notifications use the realtime service. Community and Admin services persist posts, clubs, challenges, restrictions and moderation actions.

## Rental and billing engine

The new Node.js 22 Lambda exposes Cognito-protected routes on the existing HTTP API. The request parser accepts allowlisted fields. The service derives borrower or lender permissions from the Cognito subject and membership rates from server-side account records. Dispute review requires an independent Cognito Admin. Shared pure rules in `backend/src/domain` power both the Lambda workflow and the existing frontend models.

DynamoDB stores the versioned lifecycle and reservation calendar, durable idempotency receipts, invoices and auditable financial entries. State, copy availability and new financial records commit together. The SPA polls both roles against the same records. Overdue status is materialized when a rental is read or acted on, and benefit expiry is calculated against each plan’s paid term in India. Recurring sandbox renewals require an explicit action.

The borrower issues an expiring one-time code shown as a QR. The lender submits it after recording condition. Private condition photos use the existing S3 policy and normalization path with a rental-specific prefix. Return inspection starts a borrower review window. Disputes pause deposits and remaining settlements until an authorized reviewer resolves the case. Sandbox payments collect no payment credentials.

## Realtime messaging

The existing HTTP API issues a 45-second, browser-origin-bound connection ticket to the authenticated reader. API Gateway calls a Lambda REQUEST authorizer on `$connect`. It atomically consumes the hashed ticket and binds the verified Cognito subject to the API Gateway connection ID. The connection handler activates that ID, and later routes look it up and enforce expiry on each action. Heartbeats establish presence. Disconnects and Gone responses remove stale records, and DynamoDB TTL cleans expired rows.

The browser uses HTTP for authoritative history, messages, reads, preferences, and membership. WebSocket events carry record identifiers and sequence metadata. The client refreshes authorized records when notified, recovers after reconnect, and uses pending message IDs to safely retry offline sends. WebSocket message and presence actions apply the same participant checks. Private image data stays in S3 and read links are short-lived. No token or message payload goes into application or API access logs.

A rental transaction writes its outbox row alongside the rental or finance state and audit entry. A filtered DynamoDB stream invokes the worker only for new outbox rows. The worker creates notification records with deterministic IDs, then sends lightweight realtime updates. Replay leaves read state intact. Failed stream batches retry and enter the failure queue when the event source exhausts retries. HTTP requests remain available during delivery interruptions. [Lambda with DynamoDB Streams](https://docs.aws.amazon.com/lambda/latest/dg/with-ddb.html) · [WebSocket REQUEST authorizers](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-websocket-api-lambda-auth.html)

## Bedrock AI engine

A dedicated Node.js 22 Lambda serves Cognito-protected AI routes on the HTTP API. It uses the low-cost configured text model for extracting search intent, selecting explanation codes, and advisory moderation. Nova Lite processes authorized staged listing photos and saved before/after rental evidence. Strict JSON request and response validation limits what prompts and model output can influence.

DynamoDB supplies bounded candidates through the existing marketplace indexes. The server applies filters, reads listing calendars and computes integer-paise quotes using stored rates. Recommendations recheck availability before using a cached explanation. A configurable cross-Region inference policy permits only the chosen profiles and their source and destination model ARNs. Model calls contain no tools or payment APIs. Model output cannot publish a listing, record a moderation decision, adjust a deposit, or alter rental state.

CloudWatch records task type, model identifier, token usage, retry count and latency. The service redacts common contact or credential patterns from text and keeps prompt text and photos out of logs. Authorized photo retrieval uses existing private S3 keys. The inference profile may process the data elsewhere within its configured geography. [Geographic cross-Region inference](https://docs.aws.amazon.com/bedrock/latest/userguide/geographic-cross-region-inference.html)

## Follow-up work

- Expand catalog search beyond the existing indexed lookup and bounded client filtering.
- Reconcile validated image objects against live profile, listing, chat attachment and rental evidence references before removing unused media.
- Measure deployed latency, model utilization and operational cost with representative traffic. See [verification evidence](IMPLEMENTATION_STATUS.md#phase-62-submission-verification).

Use modular AWS SDK for JavaScript v3 clients inside the service or repository that needs them. Bundle explicitly versioned clients with those functions. The current health handler has no AWS service call and needs no installed SDK client. [AWS Lambda TypeScript handlers](https://docs.aws.amazon.com/lambda/latest/dg/typescript-handler.html) · [SAM esbuild integration](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-using-build-typescript.html) · [SAM HTTP API](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-resource-httpapi.html)


## Phase 3.9 community data flow

The existing React community pages call the Cognito-scoped HTTP API through the shared session client. The Community Lambda handles signed-in reads and allowlisted commands. It reads marketplace profiles and real listing records and writes only community state and advisory AI counters. Cognito `sub` establishes the actor. The API checks current club membership or staff role for restricted operations. Platform moderators come from the server-verified Cognito Admin group.

Posts point to immutable marketplace work IDs and reference real copies. Feed projections read canonical posts before signing images, and short-lived S3 URLs are issued only after authorization. Public feeds use chronological cursors. The personalized feed combines public, followed-reader, and viewer-club sources while the UI prioritizes relevant posts. The account profile remains the source of reader identity.

A DynamoDB transaction writes the outbox record with the relevant change. The existing stream consumer checks visibility and preferences again before persisting a notification and sending the existing WebSocket signal. Club chat uses current membership from the Community table on reads and sends. The scheduled reminder path queries only due partitions and consumes each reminder conditionally alongside its outbox entry. EventBridge runs it every 15 minutes.

Bedrock Converse provides optional review advice using the configured text inference profile. Daily review analysis uses both the existing text quota and a six-request moderator quota. A human closes reports, hides content, or resolves appeals. Each decision is audited. The architecture adds one on-demand table, one Lambda, a seven-day CloudWatch log group, a schedule and a new mapping to the existing notification worker and dead-letter queue. The existing S3 bucket, HTTP API and WebSocket endpoints, Cognito pool and finance engine are reused.

## Phase 3.10 administration, analytics and operations

The existing React admin routes use the subject-bound Cognito API client. API Gateway and the Admin Lambda validate JWT issuer, client, access-token use, scope, and exact Admin group before allowing console reads or commands. Reader listing reports and verification requests have separate paths and derive account identity from the token. The Admin Lambda projects fields required for the console. It does not return raw DynamoDB items, Cognito secrets, private chat histories or operational logs.

Admin-owned policy updates, listing removal and verification decisions write their audit alongside the state change. Operations spanning modules record an immutable start, use existing transactional domain APIs with a stable operation key, and record the outcome. Rental and finance changes retain the existing sandbox ledger, payout and dispute invariants. Marketplace removal hides the existing copy and blocks new bookings while retaining custody and recorded terms. The Cognito pre-signup trigger reads registration policy before new self-service signup.

DynamoDB Streams supply incremental analytics. The consumer assigns stable semantic fact IDs and atomically increments daily rollups alongside deduplication receipts. The scheduled job runs the initial bounded historical sweep, then refreshes inventory and advances rental, membership and notification operations. Inventory freshness reflects a completed scan pass. Stream records use partial batch failures and the existing shared failure queue. Notification replay reads the committed outbox and uses the existing visibility checks and receiver deduplication. [Lambda and DynamoDB Streams](https://docs.aws.amazon.com/lambda/latest/dg/with-ddb.html)

Infrastructure adds the Admin and registration Lambdas, their log groups and roles, one on-demand table, five stream mappings, one schedule, eight native-metric alarms and two log metric filters. Registration and administrative HTTP routes keep the deployed API and pool logical IDs. Existing WebSocket and notification infrastructure are reused. Confirm physical replacement status in the target account change set.


## Phase 4.0 hardening

Lazy-loaded workspaces keep the shared shell available if a route needs to reload. Public catalog reads deduplicate and use bounded pagination. Authenticated clients bind requests to Cognito subjects. Private reads cancel when their scope changes. Native API Gateway throttles limit the AI and Admin export routes. A DynamoDB transaction limits WebSocket ticket issuance by reader and minute. Existing WebSocket logging and stage limits remain in place. Existing outbox writes, delivery receipts and recovery jobs continue to share durable state.


## Phase 5.0 frontend hosting

The global CloudFront distribution fronts a separate encrypted and versioned private S3 bucket in Mumbai. Origin Access Control signs reads. A viewer-request function maps extensionless routes to the one SPA shell while preserving static object requests. The browser continues to support hash navigation and also resolves direct links. CloudFront applies HTTPS, security headers and compression. Hashed assets have immutable cache metadata, the shell has no-store, and other public files have short caching. CloudFormation outputs drive publishing and the exact backend origin allowlist. Cognito, API Gateway HTTP/WebSockets and authorized image uploads remain direct browser connections to the backend.

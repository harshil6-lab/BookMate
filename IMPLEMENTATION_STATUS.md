# Implementation status

## Phase 3.8 Bedrock AI engine

The AI Lambda adds Cognito-protected Concierge, recommendations, listing photo analysis, comparable-price advice, condition-photo comparison, and advisory moderation. Inventory, availability and money remain server-controlled. Reading personalization is opt-in. History and preferences can be deleted. Photo and moderation output requires human review and cannot alter a listing, rental, charge, deposit, or account.

| Verification | Result |
| --- | --- |
| Frontend | Typecheck, production build, 34 domain tests, 4 auth tests, and 1 realtime client test passed. Vite reported its chunk-size warning |
| Backend | Typecheck and 31 unit tests passed, including 9 new AI tests |
| DynamoDB Local | 21 integration tests passed, including 4 new AI tests |
| SAM | Lint passed and all eight Lambda bundles built |
| Built AI Lambda | HTTP 401 for an ID token, scoped preference round-trip, and advisory response from a loopback Converse mock passed |

All 78 existing tests and 13 new tests passed. AWS CLI could not resolve the `bookmate` profile. Live `GetInferenceProfile` and Converse access remain unverified for both configured models. The current public Nova Micro card omits the requested APAC alias, so verify its eligibility before deploying and keep model changes explicit. The [deployment runbook](DEPLOYMENT.md#bedrock-model-preflight) records profile verification, token and quota controls, costs, and the approved deployment sequence.

## Phase 3.7 persistent realtime messaging and notifications

The existing Messages and Notifications screens now use authenticated HTTP APIs, a WebSocket connection with short-lived tickets, and persisted conversation and inbox state. Direct chats use verified readers or rental participants. Private groups require owner invitation and acceptance. Messages, delivery and read watermarks, unread counts, mutes, blocks, reports, and private S3 attachments are implemented. Rental and finance transactions enqueue notification events atomically and the stream worker projects them idempotently.

| Verification | Result |
| --- | --- |
| Frontend typecheck and production build | Passed. Vite reports large chunks |
| Frontend automated tests | 34 domain, 4 auth, and 1 realtime reconnect test passed |
| Backend typecheck and unit tests | Passed. 22 unit tests |
| DynamoDB Local 3.3.2 | 17 integration tests passed, including 9 realtime tests and the existing rental suite |
| SAM lint and build | Passed. Seven Lambda bundles built |
| Built artifact smoke | Invoked all seven bundles using DynamoDB Local, fixture claims and a loopback WebSocket Management API. Verified ticket consumption and replay, message persistence and callback, delivery receipts, and outbox replay |

All 68 existing tests and 10 new tests passed. The local PowerShell session could not find the `bookmate` profile. Live Cognito, API Gateway, IAM Access Analyzer, S3, CloudWatch logging, and DynamoDB Streams delivery remain pending. No AWS deployment was performed.

Optimistic unsent messages stay in the current tab until acknowledged. Saved messages recover from the server after reconnect or reload. Browser-only chat history and legacy club memberships are outside the cloud migration. Scheduled availability alerts, inbox-wide pagination, and an operator redrive tool remain follow-ups. See [deployment and variables](DEPLOYMENT.md#existing-stack-update-after-approval).

## Phase 3.6 persistent rental and sandbox finance

The local implementation persists rental requests, date holds, checkout, extensions, handover, returns, reviews, disputes, and billing in DynamoDB. The existing screens use Cognito-protected APIs. The pricing model reuses the existing integer-paise calculations. Rental mutations write durable idempotency receipts and audit entries, with listing availability changes included in the same transaction. Reader Plus and Lender Pro persist independently. Evidence uses the existing private S3 bucket. Rental, finance, and membership activity is sandbox-only.

| Verification | Result |
| --- | --- |
| `pnpm typecheck` and `pnpm build` | Passed. Vite reports large chunks |
| `pnpm test` and `pnpm test:auth` | 34 domain and 4 authentication client tests passed |
| `npm --prefix backend run typecheck` and `npm --prefix backend test` | Passed. 22 tests |
| `DYNAMODB_LOCAL_PORT=8017` with `npm --prefix backend run test:integration` | 8 tests passed with DynamoDB Local 3.3.2. The evidence integration uses a local test media adapter |
| `sam validate --lint --region ap-south-1 --template-file infrastructure/template.yaml` | Passed |
| `sam build --template-file infrastructure/template.yaml --build-dir .aws-sam/rentals-build` | Built health, marketplace and rental Lambdas |
| Direct invocation of SAM artifacts | Built health, profile read, sandbox membership activation, and rental list returned HTTP 200 using DynamoDB Local and fixture Cognito claims |

All 56 existing tests and 12 new tests passed. AWS CLI 2.44.3 is installed, but this Windows session could not find the `bookmate` profile. Caller identity, IAM Access Analyzer validation, live Cognito and S3 smoke tests, and deployment remain pending. Membership renewal is explicit, overdue state is materialized on demand, and existing browser-only rental fixtures are not migrated. Growing histories and validated-image cleanup remain follow-ups. See [deployment commands](DEPLOYMENT.md#existing-stack-update-after-approval).

## Phase 3.5 historical marketplace baseline

Phase 3.5 added persistent profiles, editions, physical-copy listings, wishlists, and private book images.

| Verification | Result |
| --- | --- |
| `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm build` | Passed. The production build still reports its bundle-size warning |
| `pnpm test` and `pnpm test:auth` | 34 domain tests and 4 auth client tests passed |
| `npm --prefix backend run typecheck` and `npm --prefix backend test` | Passed. 18 tests passed, including 8 existing and 10 new marketplace tests |
| `sam validate --lint --region ap-south-1 --template-file infrastructure/template.yaml` | Passed |
| `sam build --template-file infrastructure/template.yaml --build-dir .aws-sam/marketplace-build` | Passed for the health and marketplace Lambdas |
| DynamoDB Local 3.3.2 | Passed profile initialization and version checks, transactional publishing, ISBN and category indexes, cursor binding, wishlist visibility and active-rental deletion guards |
| Direct invocation of SAM artifacts | Built `GET /health`, `GET /me` and `POST /me/uploads` returned 200, 200, and 201 locally. The marketplace build uses CommonJS for its SDK dependencies |
| Edge with intercepted Cognito, API and upload responses | Passed marketplace browsing, lazy WebGL and mobile CSS 3D controls, uploading a cover, publishing through the wizard, and reloading listings and the wishlist |
| `npm --prefix backend run seed:marketplace` | Dry run passed. No records were written |

The AWS stack was not deployed in this phase. Live API Gateway, Cognito and S3 integration is pending deployment approval. See [database behavior and retention](DATABASE.md), the [API contract](API_CONTRACTS.md), and [deployment and frontend configuration](README.md).

## Cognito authentication historical baseline

The local implementation adds verified-email signup, recovery, sign-in, logout, token refresh, and restored sessions through Amplify Auth. The existing API gains JWT-protected `GET /me`. The frontend uses the Cognito subject as the account key and uses the role returned by the API to gate the administration sandbox.

| Verification | Result |
| --- | --- |
| `pnpm typecheck` and `pnpm build` | Passed. Vite reported bundle-size warnings |
| `pnpm test` | 34 existing domain tests passed, 0 failed, 0 skipped |
| `pnpm test:auth` | 4 authentication client tests passed, 0 failed, 0 skipped |
| `npm --prefix backend run typecheck` | Passed |
| `npm --prefix backend test` | 8 passed, 0 failed, 0 skipped, including the 4 existing health tests |
| `sam validate --lint --region ap-south-1 --template-file infrastructure/template.yaml` | Passed |
| `sam build --template-file infrastructure/template.yaml --build-dir .aws-sam/cognito-build` | Passed for both Lambda bundles |
| Local Edge smoke test with intercepted Cognito and API responses | Passed signup, resend, verification, reset, sign-in, refresh, reload, admin gating, and sign-out |

Live email delivery, Cognito sign-in, and the deployed API remain to be verified after deployment approval. The CloudFormation skill’s separate cfn-guard compliance layer was unavailable locally. Browser-local onboarding profiles and the marketplace demo services remain local. See the [README](README.md) for the four public configuration variables and deployment commands.

## Phase 3.1

The TypeScript `GET /health` Lambda and SAM infrastructure are implemented and verified locally. The repository started without the phase architecture, API, database, status, and task documents. The frontend domain suite now runs through the root `pnpm test` script with all existing assertions intact.

| Local command | Result |
| --- | --- |
| `pnpm install --frozen-lockfile --offline --store-dir V:/.pnpm-store` | Passed with pnpm 10.34.3 |
| `pnpm typecheck` | Passed |
| `pnpm test` | 34 passed, 0 failed, 0 skipped, 0 cancelled across eight existing files |
| `pnpm build` | Passed. Vite reported existing bundle-size warnings |
| `npm --prefix backend ci --offline --no-audit --no-fund` | Passed with the backend lockfile |
| `npm --prefix backend run typecheck` | Passed |
| `npm --prefix backend test` | 4 passed, 0 failed, 0 skipped, 0 cancelled |
| `sam validate --lint --template-file infrastructure/template.yaml` | Passed |
| `sam build --template-file infrastructure/template.yaml` | Passed using the locked esbuild on PATH |
| Direct invocation of `.aws-sam/build/HealthFunction/health.mjs` with HTTP API v2 events | Returned HTTP 200 and the expected JSON. Allowed the configured origin and omitted the CORS allow-origin header for an unconfigured origin |

The system Node version was 24.12.0. Verification used Node 22.24.0 from the workspace cache. AWS CLI 2.44.3 was installed outside PATH. SAM CLI 1.175.0 ran from the workspace cache through its Python entry point. Docker was unavailable, so Docker-backed SAM API emulation was skipped.

The `bookmate` AWS profile was missing. Configured region, STS identity, Bedrock model catalog and inference profiles, and account-level Bedrock permissions could not be verified. Deployment awaits approval and an authenticated `bookmate` profile. The [README](README.md) records local and deployment commands.


## Phase 3.9 persistent community

The existing community routes use authenticated DynamoDB-backed operations for posts, replies, saves, follows, clubs, reading goals, events and moderation. Book attachments refer to the marketplace, and chat and notifications reuse the existing realtime service. Personal challenge progress starts private. The moderation queue records independent human decisions and treats Bedrock output as advisory.

| Verification | Result |
| --- | --- |
| Frontend | Typecheck and production build passed. 34 domain, 4 authentication and 1 realtime client tests passed |
| Backend | Typecheck and 31 unit tests passed |
| DynamoDB Local | 30 tests passed, including 9 new community integration tests covering concurrency, authorization, privacy, isolation and persistence |
| SAM | Lint and the nine-function build passed |
| Browser | Two separate Edge sessions verified desktop and mobile posts, reactions, comments, private club access and approval, challenge progress, RSVP and reporting against DynamoDB Local. Cognito and external service responses were fixtures |

AWS CLI could not resolve the `bookmate` profile in this environment. The target change set, live model access and AWS service delivery are pending. The [deployment runbook](DEPLOYMENT.md) records local verification and the approved deployment procedure.

## Phase 3.10 administration and automated operations

The admin console reads persistent records and accepts confirmed commands with recorded reasons. Business activity is aggregated from source streams and a bounded initial sweep. The scheduler handles deadlines and notification recovery. Sandbox charges, refundable deposits and current custody stay in their existing domain services. The checkout and finance services still use the existing immutable snapshots.

| Verification | Result |
| --- | --- |
| Frontend | Typecheck, production build and 39 tests passed. Vite reported its chunk-size warning |
| Backend | Typecheck and 31 unit tests passed |
| DynamoDB Local | 43 integration tests passed, including 13 new cases for admin authorization, idempotency, reconciliation, operations and recovery |
| Browser | Edge desktop and mobile verified admin gating, date controls, CSV downloads, confirmed restrictions, durable audit and navigation against the local backend. Cognito responses were fixtures |
| SAM | Lint and all eleven Lambda bundles passed |

All 100 previous tests continue to pass. The `bookmate` CLI profile was unavailable. AWS caller identity, live trigger delivery, Bedrock and the target change set require approved AWS verification. The [deployment runbook](DEPLOYMENT.md#recovery) records recovery and the PowerShell deployment sequence.


## Phase 4.0 local verification

Validated 120 automated tests, including all 113 baseline cases, frontend/backend typechecks, frontend production build, dependency audits and SAM lint/build. The production entry chunk decreased from 835.50 to 432.21 kB and Vite chunk warnings cleared. Live account checks are pending because the `bookmate` AWS profile is unavailable in the local terminal. GitHub Actions and OIDC need a hosted repository run after approval. See [security](SECURITY.md), [performance](PERFORMANCE.md) and [deployment](DEPLOYMENT.md).


## Phase 5.0 local implementation

The separate hosting template, publish/verify/rollback PowerShell, CORS planning, and gated CI example are implemented locally. The 120 existing tests passed, along with two edge-routing tests and the mocked PowerShell deployment checks. Both templates passed lint and both dependency audits returned zero advisories. Browser fixtures covered hosting behavior, desktop/tablet/mobile layouts, Cognito flows, the rental journey, chat, memberships, AI, community and Admin. The default public URL will be assigned by CloudFront after an approved stack creation. CloudFormation service validation, IAM Access Analyzer, actual origin authorization, live AWS smoke tests, and hosted GitHub workflow execution remain pending. The `bookmate` profile is unavailable in the current terminal.


## Phase 6.1 demo readiness

| Scope | Verified result |
| --- | --- |
| Deployed public site, 20 December 2026 (India time) | CloudFront root and six direct URLs returned the SPA. The shell used `no-store`, hashed JS advertised one-year immutable caching, HTTP redirected to HTTPS, a missing asset returned an error, and the expected CSP and security headers were present. |
| Deployed public API | Health returned OK, the marketplace sample returned three listings, the CloudFront preflight accepted Authorization, an unrelated origin received no allow-origin header, and anonymous `/me` was denied. |
| Deployed public browser | Edge passed seven routes at 390, 768 and 1,280 pixels. No console or page errors, failed first-party responses, or horizontal overflow were recorded in those checks. This run preceded the BookMate branding release. |
| Local build and tests | Frontend and backend typechecks and frontend production build passed. All 120 application tests passed (40 frontend, 35 backend unit, 45 DynamoDB Local). Four new seed tests passed. The seed dry-run wrote nothing. |
| Local feature walkthrough | Existing fixture runs covered the full rental lifecycle, members, chat, Concierge, community and Admin. The rental walkthrough used DynamoDB Local with fixture Cognito, S3 and AI responses. |
| Live authenticated acceptance | Pending approval for demo data and three Cognito accounts. The `bookmate` profile was unavailable in this terminal. Live rental writes, WebSocket delivery, Bedrock, private media, community and Admin/scheduled operations remain to be verified. |

The BookMate branding update is local. Phase 6.1 also adds an explicit publication gate, stable seed record IDs, a public acceptance runner and the [demo walkthrough](DEMO.md). No live demo data or users were created and no deployment was made.


## Final BookMate branding refinement

The shared `BrandLogo` component now serves the navigation, footer, authentication panel, community heading and admin console. The brand assets include light and dark horizontal wordmarks, light and dark standalone marks, a monochrome lockup, browser and app icons, and a social image. Rental invoice headings, page metadata and accessibility labels use BookMate.

All 120 application tests, six demo and hosting tests, the PowerShell hosting checks and SAM CORS regression passed. Frontend and backend typechecks and the hosting-mode production build passed. Local Edge checks verified visible branding, icon decoding, metadata and responsive layout at 320, 390, 768 and 1440 px. The admin integration fixture also passed at desktop and mobile widths. An approved frontend release is still required to update the hosted site.

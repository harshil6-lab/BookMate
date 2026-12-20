<img src="public/brand/bookmate.svg" alt="BookMate" width="234" height="48">

# BookMate

BookMate is a peer-to-peer marketplace for borrowing and lending physical books. Readers can inspect a copy, agree on pickup, follow the rental through return, and discuss books in the same app.

[Open the live demo](https://d1lgxn99okjsj5.cloudfront.net) · [Five-minute walkthrough](DEMO.md#five-minute-walkthrough) · [Verified results](IMPLEMENTATION_STATUS.md#phase-62-submission-verification)

**Hackathon demo.** Checkout, deposits, refunds, settlements, payouts, and paid memberships are sandbox simulations. The app collects no payment credentials and moves no money.

## Problem and approach

Readers often buy a copy they plan to use briefly, while nearby copies sit on shelves. Informal lending makes it hard to check a book’s condition, coordinate pickup, or keep track of returns. BookMate gives both participants a shared record of availability, condition, charges, and handover, with private messaging for coordination.

- **Marketplace and 3D inspection** — Filter physical copies, review condition photographs and rental terms, and rotate a book preview.
- **Rental workflow** — Reserve dates, check out in the sandbox, verify handover with an expiring QR code or PIN, inspect returns, and record refunds and reviews.
- **Reading community** — Browse posts, join clubs and challenges, RSVP to events, and chat with other readers.
- **Administration** — Review reports and disputes, inspect rental and sandbox finance records, and track operational jobs and audit history.

## AWS architecture

```mermaid
flowchart LR
    Reader["Reader or administrator"] -->|HTTPS| CDN["CloudFront"]
    CDN -->|Signed origin requests| Web["Private S3 frontend bucket"]
    Reader -->|Sign-in and token refresh| Auth["Amazon Cognito"]
    Reader -->|Public or JWT-protected routes| HTTP["API Gateway HTTP API"]
    Reader -->|Single-use ticket| WS["API Gateway WebSocket API"]
    Reader -->|Presigned upload or download| Photos["Private S3 media bucket"]

    HTTP --> Services["Node.js Lambdas<br/>Marketplace, rentals, realtime, community, admin"]
    HTTP --> AI["AI Lambda"]
    Auth --> Signup["Registration policy Lambda"]
    WS --> Socket["Authorizer and connection Lambdas"]
    Services --> DB["DynamoDB on-demand tables"]
    Signup --> DB
    Socket --> DB
    Services --> Photos
    AI --> DB
    AI --> Photos
    AI --> Converse["Amazon Bedrock Converse"]
    Schedules["EventBridge schedules"] --> Services
    DB --> Streams["DynamoDB Streams"]
    Streams --> Workers["Notification and analytics Lambdas"]
    Workers --> WS
    Workers --> Failures["SQS failure queue"]
    Services --> Watch["CloudWatch logs and alarms"]
    Workers --> Watch
    AI --> Watch
```

**Stack.** React 19, TypeScript, Vite, Tailwind CSS, Three.js, and Amplify Auth in the browser. Node.js 22, AWS SDK for JavaScript v3, AWS SAM, and CloudFormation on AWS. GitHub Actions runs repository checks. Hosting and backend use separate stacks, `bookmate-web` and `bookmate-dev`, in `ap-south-1`. [Architecture details](ARCHITECTURE.md)

## Amazon Bedrock

The AI Concierge converts a reader’s request into catalog filters and explains matching copies. The backend supplies the candidates, rechecks availability, and calculates quotes from stored rates. Vision-assisted workflows suggest listing metadata from approved cover photos and summarize condition evidence. Bedrock output is advisory. Readers confirm listing edits, and authorized staff make moderation decisions.

The SAM defaults are the APAC Nova Micro text profile and Nova Lite vision profile. Model access, destination ARNs, and quotas depend on the deployed configuration. Verify the target account before changing profiles. [Model configuration and preflight](DEPLOYMENT.md#bedrock-model-preflight) · [AI API routes](API_CONTRACTS.md#bedrock-ai-routes)

## Rental lifecycle and business model

A borrower requests a copy, the lender accepts and reserves dates, and the borrower completes sandbox checkout. The lender verifies pickup using a single-use code. Both participants can review return condition, any dispute, the refund and settlement, and their reviews.

| Plan | Simulated price | Fee model |
| --- | ---: | --- |
| Free | ₹0 | 5% borrower service fee and 10% lender commission |
| Reader Plus | ₹49/month | 2% borrower service fee |
| Lender Pro | ₹99/month | 5% lender commission |

The two paid plans apply to their respective sides of a rental. Quotes and ledger amounts use integer paise. Refundable deposits are accounted for separately from fees. [Rental and finance contract](API_CONTRACTS.md#rental-and-sandbox-finance-routes)

## Security and scale

- Cognito verifies identity. Backend route, role, and ownership checks protect private activity. Exact origin allowlists cover HTTP CORS, media uploads, and WebSocket connection tickets.
- CloudFront serves the site over HTTPS from a private S3 origin. The separate media bucket uses scoped upload policies and short-lived signed reads.
- DynamoDB on-demand tables, indexed pagination, conditional reservations, and idempotent writes support changing traffic and retries. Outbox streams and an SQS failure queue support notification recovery.
- Route-level code splitting, on-demand Three.js loading, and immutable hashed assets limit initial downloads. AI quotas and bounded queries limit per-request work. [Security](SECURITY.md) · [Persistence](DATABASE.md) · [Performance](PERFORMANCE.md)

## Verification

| Scope | Result |
| --- | --- |
| Local application tests | 120 passed across 40 frontend, 35 backend unit, and 45 DynamoDB Local integration tests |
| Local tooling checks | Six demo and hosting tests, PowerShell deployment checks, and SAM CORS transformation test passed |
| Build and validation | Frontend and backend typechecks, production build, and SAM lint for both templates passed. Frontend and backend dependency audits reported zero advisories |
| Deployed public demo | Previously verified HTTPS, shell and asset caching, approved-origin CORS, health and catalog reads, and denial of anonymous access to `/me`. Edge checked seven routes at 390, 768, and 1280 px |
| Authenticated feature coverage | Rental, Cognito, realtime, Bedrock UI, community, and Admin workflows were exercised with local fixtures. Authenticated acceptance against the deployed services remains pending |

The Phase 4 comparison used Vite build artifacts from before and after route splitting. These measurements are bundle sizes, with no page-load or production latency claim.

| Artifact | Before | After |
| --- | ---: | ---: |
| Main JS entry, raw | 835.50 kB | 432.21 kB |
| Main JS entry, gzip | 243.27 kB | 135.63 kB |
| Deferred Three.js, raw total | 539.84 kB | 541.57 kB |
| Vite chunk warnings | 2 | 0 |

[Measurement details](PERFORMANCE.md#measured-vite-production-build) · [Acceptance evidence](DEMO.md#verified-readiness)

## Run locally

Install Node.js 22.12 or later within Node 22 and pnpm 10.34.3. The backend uses npm with its own lockfile. SAM CLI is required for infrastructure verification. Use Java or Docker for DynamoDB Local.

```powershell
pnpm install --frozen-lockfile
npm --prefix backend ci
Copy-Item .env.example .env.local
pnpm dev
```

Vite uses port 8443 by default. Set the five public values in `.env.local` to use an approved backend stack. Keep AWS credentials in the approved credential provider.

| Vite variable | CloudFormation output |
| --- | --- |
| `VITE_API_BASE_URL` | `ApiBaseUrl` |
| `VITE_WS_URL` | `WebSocketUrl` |
| `VITE_AWS_REGION` | `AwsRegion` |
| `VITE_COGNITO_USER_POOL_ID` | `CognitoUserPoolId` |
| `VITE_COGNITO_CLIENT_ID` | `CognitoClientId` |

```powershell
pnpm typecheck
pnpm test
pnpm test:auth
pnpm test:realtime
pnpm build
npm --prefix backend run typecheck
npm --prefix backend test
node --test scripts/test-hosting.mjs scripts/test-demo.mjs
```

Start DynamoDB Local on loopback port 8017, then run `$env:DYNAMODB_LOCAL_PORT = '8017'` and `npm --prefix backend run test:integration`. The suite creates isolated in-memory tables. The deployment runbook includes the DynamoDB Local, SAM, and dependency-audit commands. [Local verification runbook](DEPLOYMENT.md#local-verification)

## AWS deployment

Use the approved `bookmate` profile in `ap-south-1`. Review the backend SAM change set before execution. For the static frontend, validate `infrastructure/hosting.yaml`, review the hosting and exact-origin backend change sets separately, then run the release script to build and upload the site. It publishes the shell last, waits for CloudFront invalidation, and runs health and CORS checks. [Backend stack update](DEPLOYMENT.md#existing-stack-update-after-approval) · [Frontend release and rollback](DEPLOYMENT.md#phase-50-public-frontend-release)

## Repository structure

| Path | Purpose |
| --- | --- |
| `src/` | React workspaces, shared UI, and API clients |
| `backend/src/` | Lambda handlers, service logic, and storage adapters |
| `tests/`, `backend/tests/` | Frontend, backend, and DynamoDB Local tests |
| `infrastructure/` | SAM backend and CloudFront/S3 hosting templates |
| `public/brand/` | BookMate wordmarks, marks, and share artwork |
| `scripts/`, `.github/workflows/` | Deployment, demo verification, and CI |

[API contracts](API_CONTRACTS.md) · [Data model](DATABASE.md) · [Deployment](DEPLOYMENT.md) · [Demo runbook](DEMO.md) · [Implementation status](IMPLEMENTATION_STATUS.md)

## Limitations and roadmap

- Complete live authenticated acceptance with approved borrower, lender, and administrator accounts, including Bedrock and private image workflows.
- Measure deployed latency, model usage, and operating cost under real traffic.
- Expand full-text catalog search and add reference-aware cleanup of unused media.
- Production payments would require a payment provider, independent reconciliation, and additional controls. The current version demonstrates the workflow in a sandbox.

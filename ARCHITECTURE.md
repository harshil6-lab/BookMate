# ARCHITECTURE — BookMate / BookLoop

This document separates the **implemented frontend architecture** from the **proposed AWS backend architecture**. The proposed architecture is a design recommendation only: no AWS resources, infrastructure code, or backend services exist in this repository.

## 1. Implemented architecture (current)

### 1.1 High-level view

```mermaid
flowchart LR
    U[Reader or Admin browser] --> SPA[React 19 SPA<br/>Vite 8 + TypeScript 5.9]
    SPA --> CSS[Tailwind CSS v4<br/>src/index.css tokens]
    SPA --> UI[App shell + hash router<br/>src/App.tsx]
    UI --> R[Public / account / community / admin screens]
    R --> DOM[Pure domain models<br/>money, rentalLifecycle, finance,<br/>trustModel, communityState,<br/>readerData, adminModel, notificationModel]
    R --> SVC[Client service mocks<br/>authService, catalog, listingServices,<br/>realtime, conciergeService]
    SVC --> MEM[In-memory module state<br/>reset on reload]
    R --> LS[(localStorage<br/>listing draft only)]
    SVC --> DATA[Seeded TypeScript data<br/>27 marketplace copies, rentals,<br/>community, finance scenarios]
    R --> ASSETS[public/images + optional<br/>data-URL uploads]
    R --> THREE[Three.js lazy preview<br/>CSS 3D InspectionViewer]
    SPA --> GF[Google Fonts CDN<br/>Inter + Playfair Display]
```

### 1.2 Layers and key files

| Layer | Files | Responsibility |
| --- | --- | --- |
| Entry/shell | `src/main.tsx`, `index.html`, `src/App.tsx`, `src/routes.ts`, `src/index.css` | Mount React in StrictMode, load CSS, global tokens/accessibility base, hash router, public/account/admin shell, auth gate, top-level state and handlers, dialogs, header/footer. |
| UI primitives | `src/ui.tsx`, `src/publicUi.tsx`, `src/ReaderDashboard.tsx` shared surfaces | Buttons, links, fields, headings, dialogs, tables, empty/error/skeleton states, badges, pagination, layout constants. |
| Feature screens | `Landing.tsx`, `Marketplace.tsx`, `BookDetails.tsx`, `ListingForm.tsx`, `InspectionViewer.tsx`, `BookModel.tsx`, `MarketBookCard.tsx`, `AuthPages.tsx`, `ReaderDashboard.tsx`, `LibraryWorkspace.tsx`, `RentalWorkspace.tsx`, `FinanceWorkspace.tsx`, `TrustWorkspace.tsx`, `Messaging.tsx`, `NotificationCenter.tsx`, `CommunityHub.tsx`, `CommunityPosts.tsx`, `CommunitySpaces.tsx`, `Concierge.tsx`, `AdminWorkspace.tsx` | Screen composition and forms. |
| Domain/pure logic | `src/money.ts`, `src/listingDetails.ts`, `src/rentalLifecycle.ts`, `src/finance.ts`, `src/readerData.ts`, `src/trustModel.ts`, `src/communityState.ts`, `src/notificationModel.ts`, `src/adminModel.ts`, `src/listingServices.ts`, `src/handoverQr.ts` | Pricing, availability, rental transitions/reservations, memberships/ledger/payouts, reader summaries, trust score/disputes, community reducer, notification projection, admin rows/analytics/RBAC matrix, image prep, QR generation. |
| Mock services/state | `src/authService.ts`, `src/catalog.ts`, `src/marketInventory.ts`, `src/rentalScenarios.ts`, `src/realtime.ts`, `src/conciergeService.ts`, `src/listingServices.ts` | In-memory auth, seeded catalog, seeded rentals, seeded realtime/replies, rules-based Concierge, image upload simulation, `localStorage` draft persistence. |
| Static assets | `public/images/*.webp`, `public/favicon.png` | Landing/community photography, sample inspection photos/textures, favicon. |
| Build/tooling | `vite.config.ts`, `tsconfig.json`, `package.json`, `.figma/make/*` | Vite + React + Tailwind v4, path alias, Figma Make site injection and HMR/deploy helpers, strict TS config, oxfmt. |

### 1.3 Runtime state and data flow

- `App.tsx` loads initial state from seeded/mock stores: catalog inventory (`catalog.ts`), 10 seeded rentals (`rentalScenarios.ts`), community (`seedCommunity`), realtime (`seedRealtime` via `createMockRealtime`), auth session, verification requests, disputes, admin config/audit, finance accounts, reader shelf data.
- A session is held only in React state (`setSession`); it is not persisted. `AuthService` mock account records/challenges live in module memory.
- `catalog` is a module-level mutable store (`add/update/remove` mutate the array). `App.tsx` copies results into React state where needed (e.g., catalog books, listings, recommendations). Be careful: mutations to the mock catalog do not automatically notify all components.
- `communications` is a mock realtime service instance created once with `createMockRealtime`; it is read with `useSyncExternalStore` and mutated via `execute`. It uses timers for delivery/read/typing/auto-replies; cleanup via returned `shutdown` exists for service users.
- Domain actions follow: UI callback → domain function (`transition`, `changePlan`, `communityChange`, etc.) → update React state → derived projections (`readerSummary`, `rentalNotices`, `adminRows`, etc.) recompute.
- Listing wizard draft is saved to `localStorage` under `bookloop:list-wizard:v1:<email>`; everything else including uploaded data URLs is lost on reload.
- Image uploads are resized client-side and converted to WebP data URLs; the 3D CSS viewer supports those data URLs for inspection, while the Three.js viewer uses only generated cover canvas textures.
- No network requests are made by application code. The only external request currently is Google Fonts CSS/font loading from `src/index.css`.

### 1.4 Routing and authorization (current)

- Client-side hash router (`window.location.hash`) with `hashchange`; no history API/server route rewrites needed for static hosting.
- Account route gating is based on React session/profile state; admin route gating uses a client-side demo principal created by clicking through `AdminAccess` when allowed (signed-out demo or designated demo reader). **These are UX guards, not authorization.**
- Community/realtime actions accept an actor id from app state; moderation is restricted in reducers to demo persona `aanya`/`demo-operator` for UI demonstration only.

### 1.5 Current limitations and architectural risks

| Area | Current state | Risk / impact |
| --- | --- | --- |
| Persistence | Memory only except draft localStorage | Data loss on reload; cannot support multi-user or real transactions. |
| Auth | In-memory mock, unsalted browser SHA-256, codes displayed | Not secure; must be replaced with Cognito or equivalent. |
| Authorization | Client guards and role matrices in UI | Any user can alter client behavior; all rules must be server-enforced. |
| Payments/finance | Simulated refs, deterministic calculations client-side | No real payment authorization, idempotency, webhook verification, ledger integrity. |
| Concurrency | Single-tab arrays; `reservationConflict` checks local array | Two clients could reserve same copy/dates; backend transactions/locks required. |
| Realtime | Timers and simulated peers/auto-replies | No actual transport, presence, delivery guarantees, or moderation pipeline. |
| AI Concierge | Rules-based parser; no external model | Fine for prototype; future Bedrock requires grounding/guardrails and no fabricated answers. |
| Media | Data URLs in memory/localStorage | Quota/privacy/performance limits; no scanning, CDN, or access control. |
| Observability | None | No production logs, metrics, tracing, alerts, or audit integrity. |
| Testing/tooling | 8 `node:test` files require precompiled JS; no script | Regression protection is not wired; CI cannot run as-is. |
| Brand | Visible UI says BookLoop; docs/commits say BookMate | Product decision needed before public launch. |

## 2. Proposed AWS architecture (target)

> All components, flows, and controls below are **proposed and unprovisioned**. Costs are described qualitatively; no benchmark figures are fabricated.

### 2.1 Target container diagram

```mermaid
flowchart TB
    subgraph Clients
        WEB[Web SPA<br/>React + Vite on Amplify Hosting]
        MOB[Mobile/PWA future]
    end

    subgraph Edge
        CDN[Amplify Hosting CDN / HTTPS]
        CFG[App config<br/>public VITE_* values only]
        WAF[AWS WAF / throttling<br/>recommended]
    end

    subgraph Auth
        COG[Cognito User Pool<br/>email verification, password reset,<br/>groups/claims for admin roles]
    end

    subgraph API
        HTTP[API Gateway HTTP API<br/>REST /v1 + Cognito JWT authorizer]
        WS[API Gateway WebSocket API<br/>chat, presence, notifications]
        LAMBDA_AUTH[Lambda authorizer /<br/>token validation]
    end

    subgraph Compute
        L1[Lambda: Listings & Catalog]
        L2[Lambda: Rentals & Booking]
        L3[Lambda: Payments, Ledger, Payouts, Subscriptions]
        L4[Lambda: Trust, Disputes, Verification]
        L5[Lambda: Messaging WS handlers & fan-out]
        L6[Lambda: Community & Moderation]
        L7[Lambda: Concierge]
        L8[Lambda: Notifications & Jobs]
        L9[Lambda: Admin & Audit]
        L10[Lambda: Media upload signer / post-processor]
    end

    subgraph Data
        DDB[(DynamoDB<br/>single-table + GSIs<br/>Streams)]
        S3[(S3 private buckets<br/>listing media, evidence,<br/>chat attachments, avatars)]
        OS[(OpenSearch Serverless optional<br/>catalog/community search)]
        SM[Secrets Manager / SSM<br/>payment provider secrets,<br/>provider keys]
        IDEM[(DynamoDB idempotency<br/>items with TTL)]
    end

    subgraph Managed AI
        BR[Amazon Bedrock<br/>Concierge model + guardrails]
        TX[Amazon Textract optional<br/>cover/ISBN OCR]
    end

    subgraph Async
        EBS[EventBridge Scheduler<br/>due/overdue reminders,<br/>membership expiry, cleanup]
        SNS[Amazon SNS topics<br/>notification fan-out]
        SES[Amazon SES optional<br/>transactional email]
        STREAMS[DynamoDB Streams consumers<br/>projections, notifications,<br/>search sync, analytics]
        DLQ[SQS DLQs]
    end

    subgraph Ops
        CW[CloudWatch Logs, Metrics, Alarms,<br/>dashboards + X-Ray optional]
        SAM[AWS SAM infrastructure as code<br/>per environment]
        PAY[Payment provider adapter<br/>external, contract only]
    end

    WEB --> CDN --> API
    WEB --> COG
    COG --> HTTP
    COG --> WS
    HTTP --> WAF
    HTTP --> L1 & L2 & L3 & L4 & L6 & L7 & L9 & L10
    WS --> L5
    L1 --> DDB
    L2 --> DDB
    L3 --> DDB
    L3 --> SM
    L3 --> PAY
    L4 --> DDB
    L5 --> DDB
    L5 --> WS
    L6 --> DDB
    L7 --> BR
    L7 --> TX
    L7 --> DDB
    L8 --> SNS
    L8 --> SES
    L9 --> DDB
    L10 --> S3
    L10 --> DDB
    S3 --> CDN
    DDB --> STREAMS
    STREAMS --> L8
    STREAMS --> OS
    STREAMS --> L9
    EBS --> L8
    PAY -->|verified webhook via HTTP API| L3
    L1 & L2 & L3 & L4 & L5 & L6 & L7 & L8 & L9 & L10 --> CW
    SAM -.-> Compute
    SAM -.-> Data
    SAM -.-> API
    L3 & L5 & L8 --> DLQ
```

### 2.2 Service responsibilities

| AWS service | Proposed use |
| --- | --- |
| **AWS Amplify Hosting** | Host the built Vite SPA (or SSR if deliberately added), HTTPS/CDN, preview/prod environments, SPA fallback for hash-free future routes if adopted, security headers/CSP via custom headers. Build env contains only public config; no secrets. |
| **Amazon Cognito User Pools** | Email sign-up/sign-in, email verification, password reset, MFA optional, account suspension, groups or custom claims for `operator`, `moderator`, `finance`, `auditor` (least privilege; avoid client-controlled roles). Could integrate via Amplify Auth or direct SDK. |
| **API Gateway HTTP API** | REST JSON endpoints under `/v1`, Cognito JWT authorizer, request validation/schema if desired, throttling, CORS restricted to app origins, access logs to CloudWatch; WAF for public surface. |
| **API Gateway WebSocket API** | Chat/presence/notifications; `$connect`/`$disconnect`/`send`/`read` routes; Lambda authorizer or token in query/header validated at connect; connection IDs stored in DynamoDB with TTL; fan-out via `ApiGatewayManagementApi`. |
| **AWS Lambda** | Domain handlers grouped by bounded context, sharing a tested domain package. Thin handlers: parse/validate → authorize from JWT → run domain transaction → emit event. Avoid monolithic Lambda; right-size memory/timeouts; reserved concurrency only where needed. |
| **Amazon DynamoDB** | Primary operational store using single-table design (`DATABASE.md`): users/profiles, works/listings, rentals/events, bookings locks, payments/ledger, memberships, messages, notifications, community, disputes, verification, admin audit, idempotency. On-demand capacity initially; PITR, encryption (KMS), TTL where appropriate, Streams for derived data. |
| **Amazon S3** | Private buckets for listing/inspection images, avatars, condition/dispute evidence, chat attachments. Presigned upload/download URLs; prefixes scoped by owner/entity; lifecycle rules; block public access; encryption; optional malware scanning; CloudFront/Amplify signed delivery if needed. |
| **Amazon Bedrock** | Server-side Concierge only. Ground prompts in retrieved catalog facts (title, author, price, city, availability, physical condition) and return structured tool/JSON outputs; no raw PII; guardrails and output validation; graceful fallback to deterministic rules-based responses when unavailable. Do not expose AWS credentials to browser. |
| **Amazon Textract (optional)** | Cover/ISBN OCR after explicit user action; store extracted candidates as unverified suggestions requiring confirmation; retention/minimization policy. Not currently used. |
| **Amazon EventBridge Scheduler** | Time-based triggers: due-soon/overdue reminders, pending request expiry if introduced, membership renewal/cancel transitions, subscription expiry notices, payout batching, stale upload cleanup, periodic trust/search projection repair. Targets Lambda with idempotent handlers. |
| **Amazon SNS** (and SES where needed) | Fan-out for push/SMS/email notifications and internal operational alerts; subscriptions filtered by topic; notification preferences and dedupe enforced in application layer before publishing. Never put sensitive evidence/PII in message payloads unnecessarily. |
| **Amazon CloudWatch** | Structured logs (request ID, actor ID redacted, error code), metrics/alarms (5xx, latency, throttles, webhook failures, DLQ depth, payment anomalies), dashboards, retention policy, optionally X-Ray tracing. CloudTrail for AWS API audit. |
| **AWS SAM** | Declarative infrastructure as code for API Gateway, WebSockets, Lambdas, DynamoDB, S3, Cognito, IAM, EventBridge, SNS, alarms. Separate stacks/parameters per environment; no console-only prod changes. |
| **External payment provider (adapter)** | Real payment orders, UPI/card/net-banking via provider checkout, signed webhooks, payout/refund APIs, KYC where required. Secrets in Secrets Manager; backend computes amounts and reconciles webhooks. Provider choice is undecided and absent from the repo. |

### 2.3 Primary request flows

#### A. Browse/search and listing detail (read path)

```mermaid
sequenceDiagram
    actor Reader
    participant SPA as React SPA
    participant COG as Cognito
    participant API as API Gateway HTTP
    participant L as Listings Lambda
    participant D as DynamoDB
    participant OS as OpenSearch (optional)
    participant S3 as S3
    Reader->>SPA: Open Marketplace / search
    SPA->>COG: Get/refresh ID token (if signed in)
    SPA->>API: GET /v1/listings?query&filters&sort&cursor
    API->>L: invoke with validated JWT claims
    alt full-text/simple attribute query
        L->>D: Query GSIs / PK item collection
    else complex search
        L->>OS: Query search index
        OS-->>L: Listing IDs
        L->>D: BatchGet listing records
    end
    L->>S3: Presign GET for media keys (short TTL)
    L-->>SPA: Listing summaries + nextCursor
    SPA->>API: GET /v1/listings/{id}
    API->>L: invoke
    L->>D: Get listing + owner profile + availability summary
    L-->>SPA: Detail + media URLs
```

Notes: DynamoDB is not a full-text search engine. For prototype scale, GSIs and normalized filter attributes suffice; for rich search (typos, ranking), propose OpenSearch Serverless synchronized from DynamoDB Streams, with DynamoDB as source of truth. Do not scan DynamoDB in request paths.

#### B. Rental request → accept → idempotent payment → handover

```mermaid
sequenceDiagram
    actor Borrower
    actor Lender
    participant SPA as SPA
    participant API as API Gateway HTTP
    participant R as Rentals Lambda
    participant P as Payments Lambda
    participant PAY as Payment Provider
    participant D as DynamoDB
    participant S as DynamoDB Streams
    participant N as Notifications Lambda
    participant SNS as SNS/SES
    Borrower->>SPA: Select dates and request rental
    SPA->>API: POST /v1/listings/{id}/rentals + Idempotency-Key
    API->>R: authenticated borrowerId
    R->>D: Read listing terms + compute quote server-side
    R->>D: TransactWrite: Rental(REQUESTED), Audit/Outbox, Idempotency
    R-->>SPA: Rental
    D-->>S: rental-created stream event
    S->>N: enqueue lender notification
    N->>SNS: publish to lender
    Lender->>SPA: Accept request
    SPA->>API: POST /v1/rentals/{id}/commands {accept} + Idempotency-Key
    API->>R: invoke lenderId
    R->>D: TransactWrite: day lock items, Rental(ACCEPTED), Event, Outbox
    alt conflict on any day lock
        D-->>R: TransactionCanceled
        R-->>SPA: 409 RESERVATION_CONFLICT
    else reserved
        R-->>SPA: Rental(ACCEPTED)
    end
    Borrower->>SPA: Checkout
    SPA->>API: POST /v1/rentals/{id}/payment-order
    API->>P: create order
    P->>PAY: create payment intent/order (server amount)
    PAY-->>P: provider order id
    P->>D: store Payment(PENDING) with server amount and itemized snapshot
    P-->>SPA: checkout payload (provider SDK/intent)
    Borrower->>PAY: completes payment
    PAY-->>API: signed webhook
    API->>P: verify signature + event id idempotency
    P->>D: TransactWrite: Payment(SUCCESS), Rental status guard->PAID, Ledger entries, Outbox, Idempotency
    P-->>API: 200
    D-->>S: rental-paid stream event
    S->>N: notify both parties
    Lender->>SPA: Schedule handover + record condition.before
    Borrower->>Lender: Shows one-time handover code/QR
    Lender->>SPA: Verify code
    SPA->>API: POST /v1/rentals/{id}/commands {verify}
    API->>R: Validate state, code hash, custody, dates
    R->>D: TransactWrite: Rental(ACTIVE), clear handover secret, Event, Outbox
```

Handover codes should be generated/sealed server-side, stored hashed or in a dedicated short-lived item with TTL, rate-limited against brute force, and never returned to the lender before verification. The current client-generated code is only a prototype.

#### C. Return, deposit refund, settlement, payout

1. Borrower issues `return`; status becomes `RETURN_REQUESTED` and locks/custody remain.
2. Lender inspects and records condition report/evidence (uploaded via presigned S3 URLs) + damage/late fee within deposit/caps; status `RETURNED`; server computes refund and settlement deterministically in paise.
3. Lender or authorized system records deposit refund; refund execution via payment provider refund API/webhook, tracked idempotently; then lender settlement recorded and rental `COMPLETED`.
4. Lifecycle projection releases locks/listing custody and emits events; lender earnings become available only for settled, unallocated amounts. Payout request creates `Payout` and allocations atomically; provider payout completion updates records via callback/manual reconciliation in sandbox; no double allocation.

#### D. Dispute and moderation flow

- Participant opens dispute on eligible rental → server validates participant role and absence of open case, sets rental `DISPUTED` with `previousStatus`, freezes automatic settlement/refund release (or holds pending entries), records case/event, notifies counterparty/reviewers.
- Reviewer with `moderator`/support role advances case timeline according to allowed transitions (`Submitted → Under review → Awaiting response/Resolved`, `Resolved → Closed`), requires 8+ chars note, records actor/time, optionally requires evidence. Resolution chooses a rental outcome (resume previous state and/or explicit refund/settle decision); funds move only through ledger/payment commands with audit.
- Community/moderation reports use separate reducer-backed endpoints; hides are reversible, audit logged, and never expose private chat content to unrelated staff; chat reports are minimized and access-controlled.

#### E. Concierge (proposed Bedrock)

```mermaid
sequenceDiagram
    actor Reader
    participant SPA as SPA
    participant API as API Gateway
    participant C as Concierge Lambda
    participant D as DynamoDB
    participant BR as Bedrock
    Reader->>SPA: Ask for a book recommendation
    SPA->>API: POST /v1/concierge/messages (SSE or chunked)
    API->>C: validated JWT + prompt
    C->>D: Load reader prefs, city, inventory candidates
    C->>C: Sanitize/PII-minimize prompt, build grounded prompt + tool schema
    C->>BR: Converse/InvokeModel with guardrails
    BR-->>C: Structured response / tool use
    C->>D: Query listing facts for matched IDs
    C->>C: Validate IDs, prices, availability, no invented metadata
    C-->>SPA: Stream text + structured matches (or deterministic fallback)
```

The Concierge must never expose internal prompts, credentials, or unfiltered model output. It should query live inventory server-side, use `rentalAmounts`/availability logic for quotes, and refuse to claim undocumented physical condition or highlighting. Current implementation is fully local and rules-based.

### 2.4 Security and IAM boundaries (proposed)

- **Cognito:** users authenticate directly; app never sees raw passwords. Admin roles assigned via Cognito groups/custom claims managed by operators, not by client requests. Require verified email before protected mutations. Consider MFA for admin roles.
- **API Gateway authorizers:** validate JWT issuer/audience/expiry; Lambdas re-check role for each command (defense in depth). For WebSockets, validate token at `$connect` and store `userId` keyed by connection ID; subsequent messages derive sender from connection ID, never from payload.
- **Lambda IAM (least privilege per function):**
  - Listings Lambda: read/write only listing/work/owner projection items; `s3:GeneratePresignedUrl` scoped to media prefixes (often via separate signer Lambda).
  - Rentals Lambda: read listings/terms; read/write rentals, events, booking locks, outbox; read idempotency table.
  - Payments Lambda: read rental quote/status; write payments/ledger/refunds/payouts/subscription items; `secretsmanager:GetSecretValue` only for payment provider secret ARN; no broad `*`.
  - Trust Lambda: read rentals/events/reviews, write cases/events/verification/trust projection; no payment provider write access.
  - Notifications Lambda: read preferences/contact projection, write notification items, publish to specific SNS topics; optional SES send with restricted identity.
  - Admin Lambda: role-checked endpoints; write audit/config; read-only projections for finance; mutation logs immutable.
  - Media signer/post-processor: S3 PutObject only under scoped keys, GetObject for validation, optional S3 tagging; no listing/rental business writes.
  - Bedrock role: `bedrock:InvokeModel`/`InvokeModelWithResponseStream` on specific model/guardrail ARNs only; no wildcard; outbound network restrictions if using VPC endpoints.
- **DynamoDB:** encryption at rest (KMS), PITR, backups; strict item-level authorization in code with consistent reads for state transitions; no client direct DB access. Point-in-time recovery and deletion protection for prod.
- **S3:** Block Public Access, Object Ownership enforced bucket owner, TLS-only bucket policy, SSE-KMS, versioning + lifecycle, CORS limited to app origins for presigned upload endpoints, short-lived presigned URLs, content-type/size enforcement, malware scanning or quarantine bucket if applicable. Evidence/chat media should use private buckets and signed GET; never guessable public URLs.
- **Secrets:** payment provider API keys/webhook signing secrets, any third-party keys in AWS Secrets Manager/SSM SecureString, injected into only the Lambdas that need them. Never in `VITE_*`, repo, Amplify build env, or client bundles.
- **Network:** API Gateway + Lambda managed integration is sufficient initially; if VPC required for provider/DB access, private subnets + NAT/VPC endpoints. WAF on public API/CloudFront, rate limits, bot protection for auth endpoints handled by Cognito quotas/WAF.
- **Audit:** append-only audit items or immutable log stream for admin actions, dispute reviews, verification decisions, refunds/payouts/config changes; include actor, reason, request ID, before/after references. CloudTrail covers AWS control plane.
- **Payments:** verify webhook signatures/timestamps, store raw event IDs for idempotency, replay protection, reconcile daily, never trust client amounts or success flags, separate deposit liability ledger, apply refund/cancellation rules server-side.
- **Privacy:** minimize collection; verification currently document-free mock should remain privacy-preserving unless a reviewed flow is introduced; evidence/chat content access restricted to participants/reviewers by role; retention/deletion policies; log redaction; India DPDP Act considerations to review before launch.

### 2.5 Reliability, observability, and delivery

- **Idempotency:** `Idempotency-Key` header on all mutating POST/PATCH/DELETE; store request hash, response pointer/status, TTL; replay returns same result. Payment webhook idempotency by provider event ID.
- **Transactional outbox:** write domain state + event/outbox item in same DynamoDB transaction; stream/worker delivers notifications/search indexing/emails with retry and DLQ; avoids dual-write inconsistency.
- **Concurrency:** optimistic locking (`version`) and conditional writes; booking day-lock items in `TransactWriteItems`; guard statuses on every transition. Retry only idempotent reads/conditional conflicts per rules.
- **Observability:** structured JSON logs with `requestId`, `actorId` (redacted/opaque), `route`, `errorCode`, `durationMs`; metrics for business events (rentals requested/accepted/completed, disputes opened, payments failed, payouts requested) and technical SLOs; alarms to on-call channel; dashboards per environment; PII not logged.
- **Backups/DR:** DynamoDB PITR + on-demand backups, S3 versioning, IaC rehydrate environments; documented RPO/RTO targets to be decided by product before production.
- **Environments:** separate AWS accounts or at least separate stacks for dev/staging/prod; no shared prod data in dev; seed data only in dev/demo via scripts.
- **Delivery:** SAM/CI pipeline runs typecheck, unit tests, build, synth/deploy to dev; manual approval for prod; separate frontend deploy (Amplify) and backend stacks with versioned API.

### 2.6 Cost drivers and prioritization (qualitative, no fabricated numbers)

Because no workload measurements exist, avoid quoting invented monthly costs. The main cost drivers are:

- **Always-on vs pay-per-use:** DynamoDB on-demand + Lambda + API Gateway are pay-per-request and scale to zero at low traffic; Cognito has free tier then per-MAU pricing; Amplify hosting/S3/CloudFront are usage-based.
- **DynamoDB:** reads/writes, transaction overhead (multiple item writes per transition), storage, PITR/backups, Streams. Day-lock items multiply writes per accepted rental (up to 60 day locks), so monitor transaction item counts and retention/TTL; consider range lock design optimization later if traffic grows.
- **OpenSearch Serverless (optional):** significant baseline capacity cost if enabled; defer until search needs justify it and consider DynamoDB GSIs/prefix search for early scale.
- **Bedrock:** token-based cost; mitigate with retrieval-grounded short prompts, response length limits, caching of safe public facts, rate limits per user, and rules-based fallback.
- **S3/CloudFront:** storage/requests; image compression/resizing and lifecycle rules matter; evidence uploads should be limited in count/size.
- **CloudWatch:** log ingestion/storage and custom metrics can grow; set retention, sample verbose logs, avoid logging payloads.
- **WebSockets:** connection minutes/messages; idle timeout/disconnect cleanup and connection TTL.
- **EventBridge Scheduler:** per-schedule and invocation costs; schedule aggregated batch jobs (one per minute/hour) rather than one schedule per rental where possible.
- **Textract:** only if/when OCR feature approved; per-page cost.

**Recommended sequencing priority** (matches `TASKS.md`):

1. **P0 — secure foundation:** Cognito auth + server-side authorization, persistent listings/media, rental state machine with atomic locks, idempotent payment/ledger/refund/payout model, audit logging, CI/test/typecheck baseline, removal of demo secrets/auto-trust.
2. **P1 — complete marketplace operations:** realtime chat/notifications, community backend/moderation, trust projection, disputes/verification workflows, subscriptions/payouts operations, Concierge grounding with guardrails, observability/alarms, accessibility fixes.
3. **P2 — optimization and growth:** search scaling (OpenSearch), analytics/data warehouse, recommendation sophistication, OCR, delivery integrations, multi-language, cost/perf tuning.

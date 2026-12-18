# API_CONTRACTS — Proposed Backend Contracts

> **Status: proposed and not implemented.** No API Gateway, Lambda, or HTTP endpoint exists in this repository. The current app uses in-memory mock services. These contracts are aligned with existing TypeScript domain models where practical (`Book`, `ListingDraft`, `RentalQuote`, `Rental`, `Command`, `RentalStatus`, `FinanceAccount`, `Dispute`, `ConditionReport`, `Community`, `AuthService`, `ConciergeService`, etc.) and are intended as the target boundary for incremental replacement of mocks.

## 1. Conventions

- **Base URL:** `https://api.<env>.bookmate.example/v1` (placeholder; replace with actual API Gateway domain).
- **Transport:** HTTPS JSON (`application/json; charset=utf-8`). Streaming Concierge may use SSE or chunked JSON; WebSocket channel separate.
- **Authentication:** `Authorization: Bearer <Cognito access/ID token>` on protected routes. API Gateway validates JWT; Lambdas derive actor identity (`sub`, email, groups) from verified claims and re-check authorization. Never accept `actor`, `ownerId`, `role`, `status`, `amount`, `fee`, `discount`, or `success` from client payloads for decisions.
- **Dates/times:** Calendar dates as `YYYY-MM-DD` (business timezone to be fixed, recommended `Asia/Kolkata`); timestamps as ISO 8601 UTC strings (`new Date().toISOString()` in existing code).
- **Money:** Integer **paise** in all API fields (`Paise = number` or decimal string if needed for cross-language safety; choose one and keep consistent). Field names ending in `Paise` are paise; rupee input conversion happens client-side only for convenience display, never trusted for final amounts.
- **IDs:** URL-safe stable IDs (`crypto.randomUUID()` or prefixed IDs, e.g., `rental_...`, `listing_...`). Existing demo IDs (`demo-lean`, `bl-...`, `SIM-...`) are mock data only.
- **Pagination:** Cursor-based. Query params `limit` (default 20, max 100 unless noted) and `cursor` (opaque). Response includes `items` and `nextCursor` (`null` when done). Do not use offset pagination on mutable feeds.
- **Idempotency:** Required header `Idempotency-Key` (UUID v4 recommended, 1–128 chars) on all mutating endpoints that create money/state effects: rental creation, rental commands, payment order, webhooks (provider event ID as key), refunds, payouts, subscriptions, listing create/publish, report/dispute submission. Server stores key + request hash + response for 24h+ (TTL), scoped to actor+route; same key with different payload → `409 IDEMPOTENCY_KEY_REUSED`; replay returns original response.
- **Optimistic concurrency:** Mutable resources include `version` (integer). State-transition commands may accept optional `expectedVersion`; mismatch → `409 VERSION_CONFLICT`. Simpler clients can omit it and rely on server status guard, but version is returned for retries.
- **Error envelope:**

```json
{
  "error": {
    "code": "RESERVATION_CONFLICT",
    "message": "This copy is already reserved for part of the selected range.",
    "details": { "conflictingDates": ["2026-12-20"] },
    "requestId": "req_01J..."
  }
}
```

- **Standard error codes:** `VALIDATION_ERROR` (400, field details), `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `RESERVATION_CONFLICT` (409), `INVALID_STATE_TRANSITION` (409, include current status/allowed commands), `VERSION_CONFLICT` (409), `IDEMPOTENCY_KEY_REUSED` (409), `ALREADY_EXISTS` (409), `DEPENDENCY_FAILED` (502/503), `RATE_LIMITED` (429 with `Retry-After`), `INTERNAL_ERROR` (500). Never leak stack traces or secrets in messages.
- **Roles:** `borrower` and `lender` are rental participants, not global roles. Staff roles: `operator`, `moderator`, `finance`, `auditor` in existing `adminModel.ts` role matrix. Community moderator capability in prototype is demo-only; production maps to staff/moderator role or scoped community permissions.
- **Field naming:** camelCase JSON matching current TypeScript fields where possible (`bookId` vs current embedded `book` — proposed API should return IDs plus hydrated objects as documented).

## 2. Auth and Profile

Maps `src/authService.ts` (`AuthService`, `Reader`, `ReaderProfile`). Proposed implementation: Cognito for credentials/verification/reset; app profile stored in DynamoDB keyed by Cognito `sub`.

| Method & path | Auth | Request | Response | Notes / validation |
| --- | --- | --- | --- | --- |
| `POST /auth/signup` | Public | `{ email, password }` | `{ userId, email, status: 'pending_verification' }` 201 | Prefer direct Cognito SDK; if proxied, validate email format, password policy (min 8, letter + digit or Cognito policy), registration-open server config. Never store plaintext password. |
| `POST /auth/signin` | Public | `{ email, password }` | Cognito tokens + `{ reader: { userId, email, profile } }` or `{ status: 'needs_verification' }`/challenge | Token issuance via Cognito; handle suspended accounts (server/Cognito disabled) and unverified email. |
| `POST /auth/verify-email` | Public (challenge session) | `{ email, code }` | `{ verified: true }` or tokens | Cognito-managed codes; rate limit attempts; expiry 10 min. No codes in responses/logs. |
| `POST /auth/resend-verification` | Public/session | `{ email }` | `202 { accepted: true }` | Non-enumerating response; throttled. |
| `POST /auth/forgot-password` | Public | `{ email }` | `202 { accepted: true }` | Non-enumerating; Cognito reset flow. |
| `POST /auth/reset-password` | Public (reset session) | `{ email, code, newPassword }` | `204` | Password policy; invalidate sessions per Cognito. |
| `POST /auth/signout` | Bearer | `{}` | `204` | Revoke refresh token if possible. |
| `GET /me` | Bearer | — | `{ userId, email, profile: ReaderProfile \| null, roles: StaffRole[], planSummary? }` | `ReaderProfile = { name, photoUrl, city, institution, interests, categories }`. Photo stored in S3; return `photoUrl` (signed or CDN key), not data URL. |
| `PUT /me/profile` | Bearer | `ReaderProfile` fields `{ name, photoKey?, city, institution, interests, categories: Category[] }` | `{ profile: ReaderProfile, version }` | Validate lengths, city/category enums or allow controlled lists; verified email required; category list from `catalog.ts` excluding “All books”. Upsert profile item atomically. |
| `GET /users/{userId}/public` | Public/optional Bearer | — | Public profile `{ userId, displayName, photoUrl?, city?, institution?, bio/interests?, readerStats? }` | Hide email, blocked/preferences, exact address. |

## 3. Catalog and Listings

Maps `Book`, `ListingDraft`, `CatalogQuery`, `MarketFilters`, `CatalogService`, `bookFacts`, `listingDetails.ts`. Proposed DDB models in `DATABASE.md`.

### 3.1 Query listings

`GET /listings` — public (personalized fields if Bearer).

Query parameters (align `CatalogQuery`/`MarketFilters`):
- `query` (free text; title, author, ISBN, subject, keywords, genre, category, university, city, area, note)
- `category` (enum from `categories`, excluding `All books`), `genre`, `subject`, `condition`, `language`, `edition`, `binding` (`Hardcover|Paperback`), `city`, `university`, `availability` (`Available|On loan`)
- Money filters use paise-suffixed fields (`priceMinPaise`, `priceMaxPaise`, `depositMinPaise`, `depositMaxPaise`) so there is no rupee/paise ambiguity. The current UI converts whole-rupee inputs to paise at the API boundary.
- `priceMinPaise`, `priceMaxPaise` (integers >= 0), `depositMinPaise`, `depositMaxPaise` (integers >= 0), `days` (must fit listing `minDays <= days <= maxDays`), `ratingMin` (0–5), `verifiedOnly` (boolean), `freeOnly` (boolean)
- `sort` (`relevance|price-asc|price-desc|popular|rating|distance|recent`)
- `origin` (city for distance sort), `limit`, `cursor`
- `promotedFirst` not client-controlled; server placement respects promoted flag and filters.

Response `200`:

```json
{
  "items": [{
    "id": "listing_id",
    "workId": "work_id",
    "title": "The Psychology of Money",
    "author": "Morgan Housel",
    "category": "Business",
    "pricePaise": 500,
    "depositPaise": 20000,
    "minDays": 3,
    "maxDays": 30,
    "city": "Bengaluru",
    "university": "IISc Bengaluru",
    "area": "Jayanagar",
    "condition": "Good",
    "availability": "Available",
    "paused": false,
    "cover": { "imageUrl": null, "tint": "#f1e4ce", "cover": "#3f342a" },
    "owner": { "id": "user_id", "name": "Ananya Rao", "verified": true },
    "rating": 4.8,
    "popularity": 120,
    "distanceKm": 3.2,
    "promoted": false,
    "createdAt": "2026-11-30T10:00:00.000Z"
  }],
  "nextCursor": null
}
```

Validation: unknown sort/enum → 400; invalid/number out of range → 400; `origin` optional; omit paused/removed listings from public results. Never return synthetic `distance: 5` or default metadata as facts; return `null` for unknown.

`GET /listings/suggest?q=` — public; `q` min 2 chars; returns `{ items: [{ title, author, workId }] }` max 5 (align `catalog.suggest`). Rate limited.

`GET /listings/{listingId}` — public/optional Bearer; returns hydrated detail: listing fields, `metadata` (optional fields only; missing fields omitted/`null`; `bookFacts` UI renders `Not provided`), `physical`, `terms`, `inspection` with media keys converted to short-lived URLs, `owner` public profile, `availabilitySummary` (blocked date rules in range, next available), `promoted`, `editionFacts`. `404 NOT_FOUND` if missing or removed to public. Do not include private lender data, other users' data, or internal notes.

`GET /listings/{listingId}/availability?from=&to=&days=` — public; returns `{ from, to, blocked: [{ date, reason: 'blocked_by_lender'|'reserved'|'maintenance'|'window' }], rentalWindowDays: 60 }` respecting today..+60 window and active holds. Could be embedded in detail; provide for calendar refresh.

### 3.2 Manage own listings

| Method & path | Auth | Request | Response / notes |
| --- | --- | --- | --- |
| `POST /listings` | Bearer verified | `ListingDraft` (no owner spoof; server sets owner = JWT sub) | `201 { listing: Listing, version: 1 }`; `Idempotency-Key` required. Validate fields per wizard (§7 SKILLS): required title/author/category/city/area/price/deposit/min/max/condition/notes/terms; ISBN-10/13 checksum if supplied; year range 1000..nextYear; pages 1..20,000; rate whole rupees 0 or 1..5000 → server stores `pricePaise`, max 100,000 for deposit/value/lateFee; duration 1..60 and min <= max; at least one continuous availability window of `minDays` within 60 days; delivery terms only if offered; image keys owned by caller and not claimed elsewhere; choose `workId` via exact ISBN/title+author match or new Work; never fabricate binding/language/condition/distance/rating. |
| `GET /me/listings` | Bearer | `tab` (`Published|Rented|Reserved|Unavailable|Draft`), `q`, `sort` (`Recent|Title|Rate`), pagination | `{ items: OwnedListing[], nextCursor }`. Owned listing includes `status`, `paused`, `promoted`, `openRental` boolean, `detailViews` (aggregated analytics), `draft?`; drafts from DDB or device-local migration path. Server derives tabs from holds/rentals/paused. |
| `PATCH /listings/{id}` | Bearer owner | Partial editable fields + optional `expectedVersion` | `200 { listing, version }`; reject `409 LISTING_LOCKED` if open rental (except allowed pause/resume? define: pause can be allowed but cannot unpause/hand-over conflicts; current UI disables edit/delete when locked, pause allowed). Day-lock/active rental safeguards. |
| `POST /listings/{id}/pause` / `/resume` | Bearer owner | `{ paused: boolean }` or command endpoints | `200`; updates availability; cannot resume a deleted listing; reflect in search after stream/projection update. Align UI `onSave({...paused})`. |
| `DELETE /listings/{id}` | Bearer owner | — | `204` or soft-delete `{ removed: true }`; `409 LISTING_LOCKED` if open rental; preserve rental history. Public search excludes; admin can view removed. |
| `POST /listings/bulk` | Bearer with active Lender Pro | `{ listings: ListingDraft[], sharedPickupArea }` (2–5 rows) | `201 { created: Listing[] }`; enforce plan server-side; each row validated; creates copies with defaults only for missing optional fields (no fake facts). `Idempotency-Key`. |
| `POST /listings/{id}/promote` / `DELETE .../promote` | Bearer with Lender Pro + owner | — | `200 { promoted: true/false }`; enforce active Lender Pro and listing active; promotion quota/rate limits to be defined. |
| `GET /listings/{id}/analytics` | Bearer owner | — | `{ detailViews, requests, inCustody, completed, earningsPaise }` aggregated server-side, never from client counters. |
| `POST /uploads/listing-media` | Bearer verified | `{ contentType, contentLength, kind: 'cover'|'inspection_front'|'inspection_back'|'inspection_spine'|'inspection_edges'|'inspection_photo'|'avatar'|'chat_image'|'evidence', entityId? }` | `201 { uploadUrl, fields?, objectKey, expiresAt }` presigned S3 POST/PUT. Validate allowed MIME (`image/jpeg`, `image/png`, `image/webp`), max size (listing <= 8 MB original; evidence <= 8 MB each, max 3 per report/case), key prefix bound to caller; post-upload verification via Lambda/event sets status `ready|rejected`; evidence/chat media use private signed GET. Never accept arbitrary `objectKey` in listing/dispute payload without ownership verification. |

Listing media response includes signed `url` for each image (or stable key plus short-lived URL). `imageService.upload` client resizing can remain UX optimization, but server validates/strips metadata/scans.

## 4. Rentals and Lifecycle

Maps `rentalLifecycle.ts` (`Rental`, `Command`, `RentalStatus`, `RentalQuote`, `RentalPayment`), `listingDetails.ts` (`calculateRental`), `readerData.ts`.

### 4.1 Quote and create

`POST /listings/{listingId}/quote` — optional Bearer (fees depend on borrower's Reader Plus and lender's Lender Pro, server resolves accounts).

Request: `{ start, end, method: 'Pickup'|'Delivery' }`
Response `200`:

```json
{
  "quote": {
    "daily": 500, "days": 14, "rent": 7000, "fee": 350, "deposit": 20000, "delivery": 0,
    "total": 27350, "commission": 700, "lenderEarnings": 6300, "platformRevenue": 1050,
    "borrowerBps": 500, "lenderBps": 1000,
    "start": "2026-12-20", "end": "2027-01-03", "method": "Pickup"
  }
}
```

Validation mirrors `calculateRental`: valid dates, start >= today, end <= today+60, end > start, days integer within min/max, no blocked/held date, delivery offered if chosen; errors `VALIDATION_ERROR` or `RESERVATION_CONFLICT` with message. Quote is advisory; `createRental` recomputes server-side.

`POST /listings/{listingId}/rentals` — Bearer verified. Header `Idempotency-Key` required.

Request: `{ start, end, method }` (no client totals/prices/fees/owner).
Server: compute quote, reject self-borrow (`400`/`409 SELF_BORROW`), verify listing active/not paused, verify borrower verified/not suspended, block duplicate overlapping pending request by same borrower, create `Rental` status `REQUESTED`, immutable quote snapshot, event. Response `201`:

```json
{
  "rental": {
    "id": "rental_...", "listingId": "listing_...", "bookSnapshot": { "id": "...", "title": "...", "author": "...", "ownerId": "...", "cover": {} },
    "borrowerId": "user_...", "borrowerName": "Aarav", "lenderId": "user_...", "lenderName": "Ananya",
    "quote": { "...": "as above" }, "status": "REQUESTED", "version": 1,
    "discountPaise": 0, "payments": [], "events": [{ "status": "REQUESTED", "note": "Borrower submitted the rental request.", "at": "..." }],
    "createdAt": "...", "updatedAt": "..."
  }
}
```

### 4.2 Read rentals

| Method & path | Auth | Response |
| --- | --- | --- |
| `GET /rentals` | Bearer | Query `role=borrower|lender|all` (default all), `tab=All|Active|Upcoming|Completed|Cancelled|Overdue` (server maps via same rules as `rentalTab`), `cursor`, `limit`. Returns `{ items: RentalSummary[], nextCursor }` scoped strictly to participant. |
| `GET /rentals/{id}` | Bearer participant | Full `Rental` incl. events, payments, condition reports with signed evidence URLs, handoff schedule (never the active handover secret unless borrower owner; see security), verification/refund/settlement, dispute summary, reviews. Non-participant → `404` (avoid existence leak) or `403`; choose `404` for privacy. |
| `GET /rentals/{id}/documents` | Bearer participant | `{ agreement: string, receipt: string }` generated server-side from persisted rental (not legal documents; label sandbox if still demo). |

### 4.3 Commands

`POST /rentals/{id}/commands` — Bearer participant. Header `Idempotency-Key` required. Body `{ command: Command }` using existing discriminated union names where practical. Server validates actor role from JWT + participant relation, current status, date window, conflict locks, and all invariants; recomputes money; writes transition event + state + side effects atomically.

| `command.kind` | Allowed actor/state/current rule | New state / effects | Error cases |
| --- | --- | --- | --- |
| `accept` | lender; `REQUESTED`; recheck range and listing availability | `ACCEPTED`; create booking locks; notify | `409 RESERVATION_CONFLICT`, `409 LISTING_UNAVAILABLE`, `409 INVALID_STATE_TRANSITION`, `403` |
| `reject` `{ reason }` | lender; `REQUESTED`; reason non-empty (trim, <=600) | `REJECTED`; release nothing; event | 400 validation, 409 |
| `checkout` | borrower; `ACCEPTED` | `AWAITING_PAYMENT`; mostly compatibility endpoint; payment order created via §5 | 409 |
| `discount` `{ apply }` | borrower; `AWAITING_PAYMENT` | only if demo discount policy enabled server-side; toggle 10% rent discount; else `403`/feature-flag error in production. Existing rule: `demoDiscount(rent)` | 409 |
| `pay` | **Deprecated for production**; if kept for demo sandbox behind flag: borrower; `AWAITING_PAYMENT`; validates start >= today, range, records itemized payment snapshot. Production uses `POST /rentals/{id}/payment-order` + provider webhook. | `PAID` on server-confirmed success; failure stays `AWAITING_PAYMENT` with failed payment record (amount 0) | Do not let client set `success: true` in production. |
| `schedule` `{ day, time, place }` | lender; `PAID` or `READY_FOR_HANDOVER` | `READY_FOR_HANDOVER`; validate day within `[max(today, quote.start), quote.end)`, time `HH:mm`, place 1..600; generate/rotate server handover secret + display token; store hash/TTL | 400/409 |
| `verify` `{ code }` | lender; `READY_FOR_HANDOVER`; code matches borrower-held secret; today >= handoff.day and < quote.end; no other physical custody | `ACTIVE`; clear code/hash; `handoffVerifiedAt`; keep custody lock | 400 `INVALID_HANDOVER_CODE` (rate limited), 409 |
| `condition.before` `{ report: ConditionInput }` | lender; `PAID`/`READY_FOR_HANDOVER`; once per rental; validate checklist/notes/photos (≤3 valid uploaded evidence, ≤600 notes) | status unchanged; store `condition.before` snapshot with S3 keys | 400/409 |
| `extend` `{ end }` | borrower; `ACTIVE`; extension allowed (`terms.extension`), no pending extension, rental not overdue (`quote.end >= today`), later end within `maxDays` and availability window, no newly blocked date, and no reservation conflict across the extended range | stays `ACTIVE`; store pending extension + computed additional quote; charge only when lender approves | 400/409 |
| `decideExtension` `{ yes }` | lender; `ACTIVE`; pending extension exists | decline clears pending extension; approve rechecks range/blocked dates, updates quote with locked rates from original quote, creates extension payment snapshot (currently simulated immediate success — production must authorize payment before/with approval), updates end | 409 / payment failure handling |
| `return` | borrower; `ACTIVE` or `OVERDUE`; clears pending extension | `RETURN_REQUESTED`; notify lender; custody stays | 409 |
| `inspect` `{ note, damagePaise, report? }` | lender; `RETURN_REQUESTED`; note 1..600, integer damage 0..deposit; late = max(0, overdue days) × lateFee (terms lateFee rupees→paise, or daily rate when terms are absent); optional after condition report | `RETURNED`; set returnedOn, verification `{ note, damage, late }`, condition.after. Date locks are released when the copy is physically returned (matching current availability rules where `RETURNED` is not a holding state); custody is cleared; deposit refund/settlement remain pending. | 400/409 |
| `refund` | lender; `RETURNED`; verification exists; refund not recorded | stays `RETURNED`; compute refund = max(0, deposit − damage − late); create refund ledger/payment instruction idempotently; in production provider refund confirmation may transition to `REFUND_PENDING`—**new status requires contract change**; interim keep `refund` recorded only after provider ack / sandbox flag | 409 |
| `settle` | lender; `RETURNED`; refund recorded; settlement not recorded | `COMPLETED`; settlement = lenderEarnings + delivery + deposit − refund; ledger entry; release locks; emit completed | 409 |
| `cancel` `{ reason }` | borrower or lender; `REQUESTED|ACCEPTED|AWAITING_PAYMENT|PAID|READY_FOR_HANDOVER`; reason required; compute refund per terms (24-hour borrower policy: within 24h of scheduled handover/start, only deposit refunded; lender full refund; otherwise full). Production executes payment refund via provider. | `CANCELLED`; release locks; record `cancellationRefund`; no further actions | 400/409 |
| `dispute` `{ reason }` | participant borrower/lender; eligible statuses (not `REQUESTED|REJECTED|CANCELLED|DISPUTED|COMPLETED`); reason >= 8 chars | `DISPUTED`; store previous status, reason, role; hold settlement/refund automation; create or link the dispute case in the same idempotent flow (the prototype keeps the rental command and separate Dispute Center case filing as two flows and must unify them in the backend). | 400/409 |
| `resolve` | **Proposed authorized reviewer** (`moderator`/support role) with audit reason; production must not allow participant/client role bypass. Current demo `transition` allows `resolve` with `require(null, ['DISPUTED'])`. | Resume previous status (and `OVERDUE` if active past end); recheck conflicts; release hold; linked case update; no funds moved unless explicit refund/settlement command | 403/409 |
| `review` `{ rating, text }` | borrower or lender participant; `COMPLETED`; once per role; rating integer 1..5; text non-empty (<=600) | stays `COMPLETED`; reviews stored; mutual publication computed in trust projection (only visible to trust score when both submitted per current rule—API may return own review and counterpart after publish) | 400/409 |

For every command response return updated `Rental` (with new `version`) or a compact command result plus rental; errors include allowed commands for UI. Automate `decorateOverdue` as scheduled job and/or read-time projection; state stored in DB may update via EventBridge Scheduler job rather than mutating on GET.

**Handover code/QR security:** server returns the handover secret only to the borrower (or displays QR encoding a short-lived token) and stores only a hash. Lender submits `verify` with code; server compares hash, enforces attempt limit (e.g., 5 per 15 min), time window, and custody. Never expose secret in general rental GET for lender or in logs.

**Reservation locks:** `accept` atomically creates one lock per night/date in range; conflicts reject entire transaction. Payment success/verify/return update custody; `cancel`/`REJECTED`/completion/refund as defined release date locks; overdue holds physical copy until `RETURNED`. See `DATABASE.md`.

### 4.4 Disputes, conditions, trust

Maps `trustModel.ts`. Domain endpoints can live under rentals/trust/admin.

| Method & path | Auth | Request / Response / rules |
| --- | --- | --- |
| `POST /rentals/{rentalId}/condition-reports` | Lender participant | `{ phase: 'before'|'after', checklist, notes, evidenceKeys: string[] }`; or keep under command `condition.before` and `inspect`. Evidence ≤3, keys owned by uploader, checklist all keys valid, at least one checked, notes 1..600. Returns report with signed URLs; stage-bound; before only in `PAID`/`READY_FOR_HANDOVER`, after in `RETURN_REQUESTED` inspect flow. |
| `POST /disputes` | Bearer participant | `{ rentalId, category, description, evidenceKeys?: string[], holdsRental?: boolean }`; `Idempotency-Key`. Validate participant and reject an existing non-terminal case for the same rental. Proposed rule: this endpoint creates the case and, when `holdsRental` is true, applies the rental `dispute` hold in the same idempotent transaction so the two prototype flows become one. Categories from `disputeCategories`: Damaged book, Missing pages, Incorrect book description, Late return, Non-return, Deposit disagreement, Payment disagreement, Inappropriate user behavior. Description 8..1400 chars; evidence ≤3. Initial timeline `Submitted`. Response `201 Dispute`. |
| `GET /disputes` | Bearer participant or reviewer | Participants see own cases (`reporter` or participant on linked rental) with cursor/filters `status`, `rentalId`; reviewers see queue via staff permission. Return `items`, `nextCursor`. |
| `GET /disputes/{id}` | Participant/reviewer (authorized roles) | Full case with evidence signed URLs and timeline only if `canReadCase` equivalent server check. |
| `POST /disputes/{id}/events` | Participant when status `Awaiting response` → `Under review`; or reviewer per `reviewerActions` (`Submitted→Under review`; `Under review→Awaiting response|Resolved`; `Resolved→Closed`) | `{ status, note }` note 8..1400. Server derives actor kind from role, not payload. Reviewer resolve should trigger rental resume decision with audit; currently mock only updates case timeline (note text says resume held rental; implementation must ensure consistency). |
| `POST /disputes/{id}/resolve-outcome` (proposed) | Reviewer | `{ rentalDecision: 'resume_previous'|'refund_deposit'|'partial_refund'|'release_settlement', refundPaise?, note }` explicit audited money/state action; idempotent; updates rental via rental command/transaction. Needed to avoid implicit fund movement. |
| `GET /me/trust-profile` | Bearer | Returns `{ policyVersion, profile: TrustSummary, verification: 'Unverified'|'Verified' }` (align `TrustProfileService`). `TrustSummary` fields from `trustSummary`: completed, returns, onTime, borrowerRating, lenderRating, borrowerReviews, lenderReviews, score (null if <3 completed or no weight), condition (rental refs). Computed server-side from validated events; never client-submitted. |
| `POST /me/verification-requests` | Bearer verified | `{ }` or minimal document-free check; returns `201 VerificationRequest` status `Pending`. No IDs/selfies collected in prototype; production must define reviewed, consented flow before collecting sensitive evidence. |
| `GET /me/verification-requests/latest` | Bearer | `{ request: VerificationRequest \| null }`. |

`mutualReviewsPublished` and trust score policy (`bookloop-demo-v1`: minimumCompleted 3, timeliness 60%, rating 40%) should be versioned; changing weights requires new policy version and recomputation.

## 5. Payments, Finance, Subscriptions, Payouts

Maps `money.ts`, `finance.ts`, `FinanceWorkspace.tsx`, `adminModel.ts` financial projections. All money mutations server-authoritative, idempotent, ledgered.

### 5.1 Payments and checkout

Current mock exposes a single `pay` rental command with `{ method, success }` and immediate itemized snapshot. Production flow:

| Method & path | Auth | Request | Response / notes |
| --- | --- | --- | --- |
| `POST /rentals/{id}/payment-order` | Borrower participant; rental `AWAITING_PAYMENT`; header `Idempotency-Key` | `{ method: 'UPI'|'Card'|'Net banking', discount?: false }` — server confirms amounts from locked quote and session policy | `201 { paymentId, provider, providerOrderId, amountPaise, currency: 'INR', itemized: MoneyLine[], checkout: { ... } }`; create provider order server-side. Do not accept amount/item lines from client. Discount must be server policy; current 10% demo discount only with explicit sandbox flag. |
| `GET /payments/{paymentId}` | Payer/participant | — | `{ paymentId, status: 'PENDING'|'SUCCESS'|'FAILED'|'REFUNDED'|'PARTIAL_REFUND', amountPaise, method, providerRef, itemized, rentalId, createdAt }`. |
| `POST /payments/webhooks/{provider}` | Provider signature, **no user JWT** | Raw provider payload | Verify signature/timestamp; use provider event ID as idempotency key; update payment and rental state in transaction (`AWAITING_PAYMENT→PAID` only on verified success; decline stays `AWAITING_PAYMENT` with failed attempt `amountPaise: 0` in user-facing ledger or failed record separate from successful ledger); write double-entry ledger/outbox; return 2xx quickly; unknown/failed verification 4xx; retries idempotent. |
| `POST /rentals/{id}/payments` (**deprecated demo-only** alternative) | Borrower | `{ method }` only; no `success` flag | If retained for local sandbox, gate by non-prod flag and never deploy with real provider; still record itemized snapshot. **Production must not include client-controlled success.** |

Itemized payment snapshot (`chargeItems`): `rentalSubtotal`, `borrowerServiceFee`, `refundableDeposit`, `delivery?`, `discount?` (negative), sum equals amount due. Keep immutable snapshot linked to payment.

### 5.2 Refunds and cancellation

Refunds are initiated by server rules (cancel, deposit refund, dispute outcome) and executed via provider; record idempotent `Refund`/ledger records linked to rental/payment. `refund` rental command should either:
- enqueue/execute provider refund and store `refundPaise`, provider refund ID, status; or
- if provider is async, add explicit `REFUND_PENDING` state or `refundStatus` field (contract extension to avoid pretending money moved before confirmation). The prototype simply records `r.refund`; due to idempotency, server should compute once and never duplicate.

`GET /me/billing?from=&to=&cursor=&limit=` — Bearer. Returns ledger rows aligned `borrowerLedger`/`billingTotals`:
- `{ rows: LedgerRow[], summary: { expenditurePaise, heldDepositPaise, refundedDepositPaise, pendingPaymentPaise, subscriptionPaise? }, balances: { heldDepositPaise, pendingPaymentPaise, refundedDepositPaise? } }`.
- Rows: id, kind (`Rental payment|Extension payment|Deposit refund|Cancellation refund|Subscription|Payment due`), status (`Recorded|Declined|Pending`), amountPaise, items: MoneyLine[], rentalId?, paymentId?, method?, at, coverage?.
- Date range filters cash activity; held/refunded/pending balances remain current as in existing `billingTotals` (or explicitly separate in response).
- `GET /me/billing/{rowId}/receipt` or `GET /rentals/{id}/documents` returns generated PDF/text; never claim tax invoice/legal receipt unless compliance approved.

### 5.3 Subscriptions/memberships

Maps `plans`, `PaidPlan`, `Membership`, `PlanCharge`, `changePlan`, `accountRates`. Prices: Reader Plus 4900 paise/month, Lender Pro 9900 paise/month; Free 0. Both plans coexist; benefits/rates: Free borrower 500 bps/lender 1000 bps; Reader Plus borrower 200 bps (lender side unaffected); Lender Pro lender 500 bps (borrower side unaffected).

| Method & path | Auth | Request | Response / notes |
| --- | --- | --- | --- |
| `GET /plans` | Public | — | `{ plans: { free, reader, lender } }` with names, pricePaise, rates, features. |
| `GET /me/memberships` | Bearer | — | `{ memberships: { reader?: { end, cancelling, active }, lender?: ... }, charges: PlanCharge[], rates: { borrowerBps, lenderBps }, today }`; server uses business date. |
| `POST /me/memberships/{plan}/commands` | Bearer (`plan`: `reader`\|`lender`); `Idempotency-Key` | `{ action: 'upgrade'|'renew'|'cancel'|'resume' }` | Validate current state per `changePlan`: `upgrade` only when the plan is not active (starts from `today`); `renew` requires an existing membership and is rejected while active+cancelling (active non-cancelling extends from `existing.end`; expired starts from `today`); `cancel`/`resume` require an active membership and toggle `cancelling` without changing `end`. Terms run from `from` to `until = nextMonth(from)` (same day next month, clamped to month end); `end` is excluded. Charge 4900 or 9900 paise. Integrate real payment for the charge before or atomically with activation; in sandbox return a simulated charge. `cancel` sets `cancelling: true` until the end date; `resume` clears it. There is no mid-term downgrade. Returns the updated membership/account and charge. The server recalculates rental quotes from membership status at request time; existing quotes remain locked. |
| `GET /me/subscription-charges` | Bearer | pagination | `{ items: PlanCharge[], nextCursor }`. |

### 5.4 Earnings, settlements, payouts

Maps `lenderLedger`, `pendingSettlement`, `settlementItems`, `requestPayout`, `completePayout`.

| Method & path | Auth | Request / response / rules |
| --- | --- | --- |
| `GET /me/earnings` | Bearer | Returns `{ availablePaise, pendingPaise, settledPaise, pendingSettlementRows: [...], payouts: Payout[] }` computed from settled rentals (`status COMPLETED`, settlement exists) minus active payout allocations. `settlementItems`: rent, negative commission, delivery, retained deposit etc. as line items summing to settlement. Only settled rentals are withdrawable; deposits held/refunded handled correctly. |
| `POST /me/payouts` | Bearer lender; `Idempotency-Key` | `{}` or `{ amountPaise? }` (current mock requests full balance; keep full-balance or explicit amount with min/max server policy). Server atomically reserves unallocated settlements (`PayoutAllocation`/conditional state) and creates payout `PENDING`; no double allocation. `409 NO_SETTLED_BALANCE` if zero; `201 { payout }`. Real provider payout integration requires bank/UPI payout account/KYC (not implemented; sandbox simulates). |
| `GET /me/payouts` | Bearer | `{ items: Payout[], nextCursor }` with allocations/timestamps/status. |
| `POST /payouts/{id}/complete` | **Proposed admin/finance role** in production (current mock lets lender self-complete; demo-only). In sandbox may be lender-triggered behind flag. | Marks pending payout completed/failed with provider reference; idempotent; never alters earnings totals (settled totals remain); failed payouts release allocations. |

## 6. Messaging, Realtime, Notifications

Maps `realtime.ts` (`RealtimeState`, `Thread`, `ChatMessage`, `ChatCommand`, `GatewayRequest`, `GatewayEvent`, `GatewayTransport`) and `notificationModel.ts`. Proposed: HTTP for history/preferences/reports + WebSocket API (`wss://...`) for live events. Actor always derived from JWT/connection mapping.

### 6.1 WebSocket

- Connect: `wss://<ws-api>/prod?token=<short-lived token>` (or subprotocol/header if client permits; validate at `$connect`), server maps connectionId→userId+session, rejects unauthenticated/expired (`401` equivalent).
- Client→server JSON `GatewayRequest`:
  - `{ action: 'thread.open', threadId }` (subscribe to thread; server checks membership/participation)
  - `{ action: 'message.send', threadId, clientMessageId, text?, imageKey?, bookId? }` — text trimmed ≤1500 or attachment/reference required; sender derived; block/mute rules enforced; server assigns messageId/time and persists; dedupe by clientMessageId/idempotency.
  - `{ action: 'thread.read', threadId, upToMessageId? }`
  - `{ action: 'thread.mute', threadId }` (toggle/explicit; align command)
  - `{ action: 'reader.block', targetUserId }` (toggle)
  - `{ action: 'reader.report', threadId, targetUserId, reason }` (dedupe already-reported by reporter+target/thread; do not store full message copies in report unless necessary; real moderation evidence retrieval controlled)
  - `{ action: 'privacy.update', key: 'hidePresence'|'hideReadReceipts', hidden }`
  - `{ action: 'notice.read', ids: string[] }`
  - `{ action: 'notice.preference', category, disabled? }` / `availability.watch` for watched copies.
- Server→client `GatewayEvent`: `thread.opened`/snapshot, `message.new`, `message.updated` (delivered/read receipt statuses honoring privacy prefs), `typing`, `presence`, `notice.new`, `notice.updated`, `error { code, message }`, and periodic ping/pong keepalive. Respect `hidePresence`/`hideReadReceipts` and block rules in fan-out. Simulated peer auto-replies must not exist in production; real users only (or explicitly labeled bot accounts if ever introduced).
- Reports review requires staff/moderator role, not hardcoded demo `aanya`/`'aanya'` (member ID and demo actor mapping must be replaced).

### 6.2 HTTP messaging/history

| Method & path | Auth | Request/response/notes |
| --- | --- | --- |
| `GET /threads?cursor=&limit=` | Bearer participant | `{ items: ThreadSummary[], nextCursor }`; direct/club threads with unread counts, last message preview respecting blocks/privacy. `Thread` type fields: id, type, name, members/participants, clubId?, bookId?, unread, muted, lastAt, presence? |
| `POST /threads/direct` | Bearer | `{ participantId, rentalId?, bookId? }` → `200 { thread }` or create; prevent self-thread/blocked pairs; idempotent pair. |
| `GET /threads/{id}/messages?before=&limit=` | Bearer with chat access (current participant/member) | Paginated history newest-first/chronological convention documented; message fields `{ id, thread, from, text, at, image?, bookId?, delivered, readBy, simulated? }`. Access check re-evaluated on membership changes. |
| `POST /threads/{id}/read` | Bearer with access | Marks read up to message; clears unread; emits receipts honoring privacy. |
| `PUT /me/privacy` | Bearer | `{ hidePresence?, hideReadReceipts? }`; get via `/me/privacy`. |
| `PUT /me/blocks/{userId}` / `DELETE` | Bearer | Block/unblock user; stops private messages both directions, filters shared group messages in UI/API projections; existing rentals not cancelled. |
| `POST /reports` | Bearer | `{ type: 'chat', threadId, targetUserId, reason }` or `{ type: 'listing', listingId, reason }` or `{ type: 'community_post', postId, reason }`; dedupe; returns report id/status. |
| `GET /notifications?cursor=&category=&unreadOnly=` | Bearer | `{ items: Notice[], unreadCount, nextCursor }`. Categories from prototype: `Messages|Rentals|Payments|Returns|Extensions|Availability|Community|Subscriptions`. Server-generated typed events (not string parsing). |
| `PUT /me/notification-preferences` | Bearer | `{ disabled?: NoticeCategory[], mutedThreads?: string[], watchedListingIds?: string[] }`; per-user isolated. |
| `POST /notifications/read` | Bearer | `{ ids: string[] }` or all; updates read state idempotently. |

## 7. Community

Maps `communityState.ts` (`Community`, `Person`, `Post`, `Comment`, `Club`, `Challenge`, `Report`, `SocialAction`), `CommunityHub.tsx`, `CommunityPosts.tsx`, `CommunitySpaces.tsx`. Proposed moderation permissions: staff `moderator` role or scoped club host.

| Method & path | Auth | Request/response/rules |
| --- | --- | --- |
| `GET /community/feed` | Optional Bearer | Query `tab=for_you|following|my_clubs`, `cursor`, `limit`; returns visible posts only (private clubs require approved membership; hidden moderated excluded) with pagination. |
| `GET /community/clubs?scope=all|public|private|joined&campus=&q=&cursor=` | Optional | Club cards with member counts/visibility; never reveal private club post content to non-members. |
| `POST /community/clubs` | Bearer | `{ name, text, campus?, private: boolean, bookId? }`; validate lengths; creator becomes host/member; returns `201 Club`. |
| `GET /community/clubs/{id}` | Optional (private requires membership) | Club detail: description, members, events/schedule, posts summary; private non-member gets limited metadata/join request state, not posts. |
| `POST /community/clubs/{id}/join-requests` | Bearer | Request membership; private clubs require host approval; public may join directly per existing behavior; returns state. |
| `POST /community/clubs/{id}/join-requests/{personId}/decision` | Host of club | `{ approve: boolean }` (existing `approve` action host-only); on approve adds member, on decline removes pending. |
| `POST /community/clubs/{id}/membership` | Bearer | Toggle/leave membership (existing `membership` action); host leaving rules (`hostCannotLeave` in reducer) must match server. |
| `GET /community/posts/{id}` | Optional | Post detail with comments/replies; access to private club post denied to non-members; hidden posts hidden except moderators. |
| `POST /community/posts` | Bearer | `{ text, clubId?, bookId?, workId?, imageKey?, request?: { title, author, city?, note? } }`. Validate text/image/limits; post visible in club requires membership. **Book request guard:** existing PostComposer blocks requesting a book when available matching marketplace copy exists (`matchingCopies`); enforce or at least annotate server-side consistently (product decision: keep block or allow request with notification; if enforcing, return `409 MATCHING_COPY_AVAILABLE` with matching listing IDs). |
| `PATCH /community/posts/{id}` | Bearer author (existing `edit` action checks owner) | `{ text?, bookId?, workId? }`; preserve post identity. |
| `DELETE /community/posts/{id}` (proposed) | Author or moderator | Soft-hide/delete; not in prototype reducer except moderation hide; propose for completeness. |
| `POST /community/posts/{id}/actions` | Bearer | `{ kind: 'like'|'save' }` toggle semantics align reducer; idempotent target final state or explicit desired state recommended. |
| `POST /community/posts/{id}/comments` | Bearer | `{ text, parentCommentId? }`; sanitize/validate; post must be visible; returns comment. |
| `POST /community/follows/{personId}` / `DELETE` | Bearer | Follow/unfollow; cannot follow self; affects following feed; returns state. |
| `GET /community/people/{id}` / `GET /community/reader/{id}` | Public/optional | Public reader profile with stats/follow state (no private info). |
| `GET /community/leaderboard` | Public | People sorted by contributions (align community data; avoid exposing private fields). |
| `POST /community/challenges` | Bearer (existing reducer allows any signed-in actor) | `{ title, text, goal, end }`; validate non-empty title/text, integer `goal` 1..100, and `end >= today` (align reducer); returns `201 Challenge`. |
| `POST /community/challenges/{id}/enroll` | Bearer | Enroll in challenge; idempotent/existing rules; rejects expired (`end < today`) or already-enrolled actors. |
| `POST /community/challenges/{id}/log` | Bearer participant | `{ title }`; require active challenge (`end >= today`), enrollment, non-empty title, unique against existing entries after trim/case normalization, and entry count below `goal`; stores trimmed title. |
| `POST /community/reports` | Bearer | `{ postId, reason }`; dedupe/report state Open; return report. Existing seeded report id etc. |
| `POST /community/reports/{id}/moderation` | Staff moderator (not client-chosen actor) | `{ decision: 'Hidden'|'Dismissed'|'Restored' }`; align moderation rules (`Hidden` hides post, `Dismissed` closes report, `Restored` restores unless another open/hidden report keeps it hidden); record moderator, timestamp, audit. In prototype only demo `aanya`; production role from Cognito authorizer. |
| `GET /community/search?q=&scope=&cursor=` | Optional | Search clubs/readers/books/posts/challenges visible to actor; min length; scoped results; never include private/hidden content. |
| `GET /community/books` / `GET /community/books/{workId}` | Optional | Book discussions grouped by `workId`, related marketplace copies (available copies only) and posts. |

## 8. AI Concierge

Maps `conciergeService.ts` (`ConciergeService`, `interpretPrompt`, `discoverBooks`, `suggestListingRate`, `suggestListingCopy`). Current implementation is rules-based; proposed API may keep deterministic endpoints.

| Method & path | Auth | Request | Response / rules |
| --- | --- | --- | --- |
| `POST /concierge/messages` | Optional Bearer (preferences/history for signed-in; rate-limited) | `{ message, criteria?: { days?, budgetPaise?, city?, titleIds?, ... }, historyId? }` or SSE stream | Non-stream JSON `{ message, status: 'matches'|'no-match'|'unavailable'|'needs-city'|'clarify', matches: [{ listingId, book snapshot, quote? }], criteria }`; max 6 matches. If streaming, emit SSE events `token`, `result`, `error`; support abort; `sessionId`/history returned. Validate message length (e.g., 1..1000), days 1..60. Ground in live catalog by city/availability/blocked dates/`calculateRental`; budget = rent + fee excluding deposit; no invented substitutes for unstocked topics; never assert highlighting without documented physical data (return "Highlighting not documented"). Use Bedrock server-side with guardrails/fallback; no AWS credentials client-side. |
| `GET /concierge/history` / `DELETE /concierge/history` | Bearer (or anonymous session token) | pagination / clear | Conversation history scoped to user/session; retention policy (not implemented currently beyond in-memory per reader in App state). |
| `POST /concierge/listing-suggestions/rate` | Bearer verified | `{ title, author, isbn?, category, city }` | `{ recommendation: { rupees, basis, count, lowPaise, highPaise } \| null }` computed from observed comparable paid listings; current `suggestListingRate` returns null when no comps; clamp ₹1..5000; never fabricate comps. |
| `POST /concierge/listing-suggestions/copy` | Bearer verified | supplied facts `{ title, author, edition?, language?, binding?, description? }` | `{ description }` template-only, deterministic, no invented claims; idempotent/read-like. |

## 9. Admin and Audit

Maps `adminModel.ts` (`AdminPrincipal`, `AdminRole`, `AdminCommand`, `AdminData`, `AdminAuthorizationService`, `adminPages`, `adminRows`, `overview`, `analytics`). All endpoints require Cognito-authenticated staff; server resolves principal and enforces role/page/command matrix; audit is written atomically with each mutation (actor, action, target, reason, at, requestId, before/after references). Client `demoOperator` is **not** an authorization mechanism.

| Method & path | Auth / roles | Request / response / rules |
| --- | --- | --- |
| `GET /admin/me` | Staff token | `{ principal: AdminPrincipal }` (id, label, roles) from server claims; non-staff 403. |
| `GET /admin/overview?days=30` | Staff with overview access (operator, moderator, finance; auditor has only `audit` page access) | Metrics and series aligned `overview`/`analytics`: registered, active, listings, activeRentals, completed, grossPaise, revenuePaise (rental fees net discounts + subscription charges; excludes deposits/delivery), rentalRevenuePaise, subscriptionRevenuePaise, disputes, reports, verification, paidUsers, subscriptions, series/categories. Server-calculated from ledger/records. |
| `GET /admin/{page}?q=&status=&cursor=&limit=` | Staff with page access per `allowedPages`: operator all; moderator overview/users/listings/communities/reports/disputes/verification; finance overview/rentals/payments/settlements/memberships; auditor audit | Paginated rows matching `adminRows` projection; sensitive evidence URLs signed and access-logged. Do not return password hashes/codes (current `mockAccountAdministration.list()` already excludes digest/code). |
| `GET /admin/records/{page}/{id}` | Same page read role | Detail drawer fields. |
| `POST /admin/commands` | Staff with `canRunAdmin` permission; `Idempotency-Key` | Body `{ command: AdminCommand, reason }`, reason non-empty (8+ chars, <=600), `requestId` optional. Command kinds: `user.status {id, suspended}`; `listing.remove {id}`; `post.moderate {id, decision}`; `chat.review {id}`; `dispute.review {id, status}`; `verification.review {id, status}`; `config.update {id, enabled}` (`registrationOpen`, `rentalsOpen`). Server checks role/action/page, writes audit record together with change in transaction; returns `{ auditId, result? }`. `user.status` only operator; moderator allowed listing.remove/post.moderate/chat.review/dispute.review/verification.review per current matrix; finance/auditor cannot run mutations (current matrix). |
| `GET /admin/audit?cursor=&actor=&action=&from=&to=` | Staff roles with page access (operator/auditor) | Paginated immutable audit entries `{ id, actor, action, target, reason, at, requestId }`. Audit records must not be editable via API. |
| `GET /admin/config` | Staff with page access; operator for edits | Read-only `{ registrationOpen, rentalsOpen, ... }`. Mutations go through `POST /admin/commands` (`config.update`) with an operator role and audit record; production should scope this to safe runtime flags, not business policy. Pricing policy is shown read-only in admin; changing fees requires a reviewed config/deploy process. |

Admin data consistency: overview/revenue uses ledger and settled fees, not client payments; `chat.review` marks report reviewed without altering conversation content; dispute review updates timeline and coordinates rental hold as per dispute contract; verification is document-free mock — production identity verification requires a reviewed provider/workflow and explicit consent.

## 10. WebSocket and async event summary (proposed)

| Channel | Direction | Events |
| --- | --- | --- |
| Chat WS | client→server | `thread.open`, `message.send`, `thread.read`, `thread.mute`, `reader.block`, `reader.report`, `privacy.update`, `notice.read`, `notice.preference`, availability watch commands |
| Chat WS | server→client | snapshot/opened, `message.new`, receipt/read updates, `typing`, presence, notices, errors |
| Internal events (DynamoDB Streams/EventBridge) | async | `rental.requested/accepted/paid/active/returned/completed/disputed`, `payment.succeeded/failed/refunded`, `payout.requested/completed/failed`, `membership.activated/cancelled`, `dispute.opened/updated/resolved`, `notification.created`, `search.index`, `trust.recompute` |
| EventBridge Scheduler jobs | async | due-soon reminders, overdue marking (`decorateOverdue`), membership expiry/cancelling transitions, stale idempotency cleanup (TTL handles most), analytics rollups, payout reconciliation |

Events carry IDs and minimal metadata; consumers fetch authoritative records. Every consumer must be idempotent, retry-safe, and send failures to DLQ with alarms.

## 11. Contract-to-implementation migration checklist

Before replacing any mock adapter with a live endpoint:

1. Agree on final enum names/field names vs existing TS types; update docs and types together.
2. Ensure server computes all money and authorization; remove any `success`, `amount`, `fee`, `discount`, or actor-role inputs from client mutations.
3. Implement idempotency + audit + tests for each mutation; verify error envelope and UI error mapping.
4. Handle async payment/refund states explicitly; do not fake synchronous settlement on production payments.
5. Validate uploads server-side and switch UI data-URL flows to S3 object keys/signed URLs.
6. Remove demo credentials/codes/banners only after real auth flows work; keep sandbox labeling until then.
7. Update `IMPLEMENTATION_STATUS.md`, `TASKS.md`, and `DATABASE.md` after merge.

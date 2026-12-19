# BookMate API contract

## GET /health

The public liveness route takes no parameters or request body. Call it at `{ApiBaseUrl}/health`, where the SAM output includes the configured stage. It responds with HTTP 200 and the following JSON.

```json
{
  "application": "BookMate",
  "apiVersion": "1.0.0",
  "status": "ok"
}
```

Responses from Lambda use `Content-Type: application/json; charset=utf-8` and `Cache-Control: no-store`. API Gateway handles CORS for configured origins. Requests from other origins receive no permission to read the response across origins.

Handler errors return an `error` object with `code`, `message`, and the API Gateway `requestId` when available. Handler codes are `INVALID_REQUEST` (400), `NOT_FOUND` (404), and `INTERNAL_ERROR` (500). API Gateway can reject unmatched routes or throttle traffic before Lambda, using its own response format.

## GET /me

Send `Authorization: Bearer <Cognito access token>`. The HTTP API authorizer verifies the signature, issuer, audience or client ID, expiry, and required `aws.cognito.signin.user.admin` scope. This scope comes from Cognito’s self-service sign-in flow and does not grant BookMate administrator permissions. Lambda checks `token_use=access`, issuer, client ID, expiry, and subject before returning identity.

```json
{
  "sub": "cognito-user-subject",
  "roles": ["reader"],
  "profile": null,
  "profileVersion": 1
}
```

The subject is the stable account key. Signed `Admin` group membership adds `admin` to the role array. The API derives roles from authorizer claims and ignores client-provided roles. Contact details are available to the SPA from Cognito’s ID token.

A missing, expired, or wrong token can produce HTTP 401. A token without the route scope can produce HTTP 403. The authorizer can respond before Lambda, using the API Gateway error format. Lambda errors use the existing `error` envelope, and its responses use `Cache-Control: no-store`. [HTTP API JWT authorizers](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html)

The first authenticated read creates a profile record idempotently. The `profile` field stays null until onboarding. `PATCH /me` accepts `{ version, profile, upload? }` and returns the same shape as `GET /me`. Profile fields are name, city, institution, interests, and preferred categories. A verified avatar upload may replace the photo. Pass null to remove it. `GET /users/{id}` returns the public profile and a signed avatar URL. It omits email, roles, profile version, and storage keys.

## Marketplace routes

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /books`, `GET /books/{id}` | Public | Read previously published editions |
| `GET /listings`, `GET /listings/{id}` | Public | Read published physical copies and signed photo URLs |
| `POST /listings` | Authenticated | Create a private draft or publish a copy |
| `PATCH /listings/{id}` | Owner | Edit allowed metadata, copy terms, status or photos |
| `DELETE /listings/{id}?version=N` | Owner | Delete a copy if it has no active rentals |
| `POST /me/listings/bulk` | Lender Pro | Publish one to five physical copies using `{ items: [{ id, book, copy }] }`. Reuse UUIDs to retry after a partial write |
| `GET /me/listings` | Authenticated | List the caller’s copies, including private drafts |
| `GET /me/wishlist` | Authenticated | List the caller’s currently published saved copies |
| `POST /me/wishlist` | Authenticated | Save a published copy via `{ listingId }` |
| `DELETE /me/wishlist/{listingId}` | Authenticated | Remove the caller’s saved copy |
| `POST /me/uploads` | Authenticated | Issue a five-minute S3 POST policy for one image |

Lists return `{ items, cursor? }`. Pass `limit` from 1 to 50, and pass a returned cursor unchanged with the same filters and order. A filtered page may be empty with a continuation cursor. `/books` accepts an exact validated `isbn`. `/listings` accepts `category`, `status` (`published`, `available`, `reserved`, `rented`), exact `city`, and `priceMax` in paise. Book and listing order is `newest` or `oldest`. Wishlist order is by listing identifier.

Create uses `{ id?, book, copy, uploads? }`. A UUID identifies retries of the same create request. `book` allows title, authors array, category and optional bibliographic fields. `copy` includes price, deposit, duration, condition, defects, location and terms. Money fields ending in `Paise` are bounded nonnegative integers. `PATCH` accepts `{ version, book?, copy?, uploads? }` with partial book and copy updates. An omitted photo slot keeps its photo. A null value removes it. See the [request types](backend/src/marketplace/model.ts).

Upload authorization accepts `{ slot, contentType, size }`. Slots are `front`, `back`, `spine`, `edges`, `condition` and `avatar`. Supported target formats are JPEG and non-interlaced PNG, with a maximum of 2 MiB and 1600 px per axis. Submit the returned fields as multipart form data, followed by the file, to the returned S3 URL. Send the returned staging key in the listing or avatar save. Before saving, Lambda decodes and re-encodes pixels without source metadata and writes an immutable object. Signed reads expire after ten minutes. A previously issued signature can remain usable for that window after a listing is unpublished.

Invalid requests return 400. Wrong ownership returns 403. Missing or unpublished public records return 404. Stale versions, conflicting create IDs and locked rentals return 409. Private routes require Cognito access tokens, and all Lambda errors use the existing envelope. Marketplace listings expose `promoted` for currently available copies selected by a lender with active Lender Pro.

## Rental and sandbox finance routes

All routes require a Cognito access token. The API uses the Cognito subject to determine the participant or administrative role. Dates use `YYYY-MM-DD` in `Asia/Kolkata`; handover time uses `HH:mm`. All money fields are integer paise.

| Method and path | Access and response |
| --- | --- |
| `GET /rentals` | Caller’s rentals, disputes, finance account, policy day, and trust projection |
| `POST /rentals/quote` | Server calculator for `{ listingId, start, end, method }`; method is `Pickup` or `Delivery` |
| `POST /rentals` | Same input as quote. Persists the request and locks listing terms and benefit rates |
| `GET /rentals/{id}` | Participant view, including condition evidence and agreement; Admin reviewers can read rentals with cases |
| `GET /rentals/{id}/invoices/{ref}` | Participant reads immutable successful payment lines, including extension invoices |
| `POST /rentals/{id}/uploads` | Issues a scoped S3 POST policy from `{ slot, contentType, size }`; lender-only slots `before` and `after`; `dispute` is available to either eligible participant |
| `POST /rentals/{id}/commands` | Execute a lifecycle command as the authorized actor |
| `POST /rental-finance/commands` | Activate or manage memberships, request payouts, or update promotion |
| `GET /rental-admin/disputes` | Admin reviewer queue and associated rentals |

Send `Idempotency-Key` on creates and command requests. A successful write returns `{ sandbox: true, id, version }`. Repeating the same actor, key and command returns that acknowledgment. Reusing a key for a different operation returns 409. Reads and upload tickets do not need a key. Unsuccessful OTP attempts return 422 and atomically count toward the limit.

The happy path is `REQUESTED → ACCEPTED → AWAITING_PAYMENT → PAID → READY_FOR_HANDOVER → ACTIVE → RETURN_REQUESTED → RETURNED → COMPLETED`. Use `{ kind }` for `accept`, `checkout`, `return`, `refund`, `settle`, `issueOtp`, or `confirmReturn`. Use `{ kind, reason }` for `reject` and `cancel`. Sandbox checkout accepts `{ kind: 'pay', method, scenario? }` with `UPI`, `Card` or `Net banking` and optional `approve` or `decline`. The server derives all amounts and honors the sandbox discount selected via `{ kind: 'discount', apply }`.

- Schedule with `{ kind: 'schedule', day, time, place }`. On the scheduled day or later, before the return date, a borrower requests `issueOtp` and reads the six-digit code from their rental view. The lender submits `{ kind: 'verify', code }`. The code expires in 15 minutes and locks after five incorrect submissions. A new code can be issued when that window expires.
- Record the before handover with `{ kind: 'condition.before', report }` and inspect on return with `{ kind: 'inspect', note, damage, report }`. `report` contains `checklist`, `notes`, and `photos`, and `damage` is an integer-paise proposed deduction capped at the deposit. Each photo has `{ src: stagingKey, name }`. The server validates and publishes the photos, then returns time-limited read URLs.
- Borrowers request `{ kind: 'extend', end }`; lenders submit `{ kind: 'decideExtension', yes }`. Approval updates the calendar and records the difference as an immutable sandbox charge. Verified returns can receive one review per side via `{ kind: 'review', rating, text }` after completion. Both reviews become visible once submitted.
- File with `{ kind: 'fileCase', category, description, evidence }`. `evidence` uses the same staging-key shape. Respond or review with `{ kind: 'case', id, status, note }`. Participants can return a case awaiting a response to review. Only an Admin outside the rental can perform reviewer transitions, including resolution. While disputed, the service rejects refund and settlement operations. After inspection, release requires borrower confirmation or 24 hours, even when a case has been resolved.
- Finance accepts `{ kind: 'plan', plan, action }` where plan is `reader` or `lender` and action is `upgrade`, `renew`, `cancel`, or `resume`. Reader Plus charges 4,900 paise per month and lowers the borrower fee from 500 to 200 basis points. Lender Pro charges 9,900 paise per month and lowers the lender commission from 1,000 to 500 basis points. Plans coexist. Payout requests use `{ kind: 'payout' }`; Admin completion uses `{ kind: 'completePayout', owner, id }`. Promotions use `{ kind: 'promote', listingId }` and require active Lender Pro.

The API rejects client-supplied prices, roles, arbitrary payment credentials and direct state assignments. Financial documents and responses are sandbox records.

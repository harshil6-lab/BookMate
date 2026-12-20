# BookMate API contract

The backend stack exposes `ApiBaseUrl` and `WebSocketUrl` in CloudFormation. Browser clients use the HTTP API for authoritative state and the WebSocket endpoint for live updates. The same exact `AllowedOrigins` list controls HTTP CORS, media upload CORS, and WebSocket-origin validation. All financial operations in this contract are sandbox simulations. [AWS resource map](README.md#aws-architecture) · [CORS deployment](DEPLOYMENT.md#phase-50-public-frontend-release)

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

## Realtime messaging and notifications

All HTTP routes in this section require a Cognito access token. The actor comes from its verified subject. Server timestamps and per-conversation sequence numbers govern ordering. A conversation ID is a 40-character opaque hexadecimal string.

| Method and path | Contract |
| --- | --- |
| `POST /realtime/ticket` | Configured browser origin required. Returns `{ ticket, expiresIn, connectionExpiresAt }`. Open `WebSocketUrl?ticket=<ticket>` once. |
| `GET /conversations` | Returns the caller’s conversations, invitations, unread counts, authorized online presence, preferences, and reports. |
| `POST /conversations` | `{ kind: 'rental' or 'reader', target, bookId? }` or `{ kind: 'group', name, id }`. For rentals, the server derives both participants from the rental. A book-linked reader chat verifies the published copy owner. |
| `GET /conversations/{id}/messages` | Returns `{ items, cursor?, head }`, newest first, up to 50 messages per page. Send `cursor` unchanged for older history. |
| `POST /conversations/{id}/messages` | `{ id, text, image?: {src, name}, bookId? }`. Use a new opaque ID for each message. Reuse the ID and body for retries. Image `src` is the staging key. Returns `{ id, seq, at }`. |
| `POST /conversations/{id}/read` | `{ through, deliveredOnly? }` advances the caller’s read or delivery watermark. |
| `POST /conversations/{id}/members` | `{ action: 'invite' or 'accept' or 'leave', target? }`. Only the owner can invite. The invitee must accept. |
| `POST /conversations/{id}/uploads` | `{ contentType, size }`. Issues a five-minute S3 POST policy bound to the conversation and sender. JPEG and non-interlaced PNG, at most 2 MiB. |
| `POST /conversations/{id}/report` | `{ target, reason }`. Target must be another conversation member. |
| `PATCH /realtime/preferences` | `{ kind, target?, enabled }` supports block, mute, notice category, watch, hidePresence and hideReadReceipts. |
| `GET /notifications` | Returns `{ items, read }` for the caller, with mute, block and category preferences applied. |
| `PATCH /notifications/{id}` | `{ read: boolean }` changes the caller’s read state. |
| `POST /notifications/read-all` | Marks the caller’s notifications read. |
| `GET /realtime-admin/reports`, `POST /realtime-admin/reports/{id}/review` | Cognito Admin report queue and review. The reporter and reported reader cannot review their own case. |

Ticket lifetime is capped at 45 seconds and by access-token expiry. Only the short-lived ticket is in the socket URL. The gateway consumes it once. After connecting, requests have `action` of `send`, `typing`, `delivered` or `presence`. The server resolves identity from the connection ID. `send` takes `{ conversationId, message }` in the HTTP message shape. `typing` takes `{ conversationId, typing }`, and `delivered` takes `{ conversationId, through }`. The SPA sends durable message writes over HTTP to receive direct acknowledgments.

| WebSocket event `type` | Additional fields and behavior |
| --- | --- |
| `message.created` | `conversationId`, `seq`. Fetch the newly saved message. |
| `message.delivered`, `message.read` | `conversationId`, `user`, `seq`. Read events honor the reader’s privacy setting. |
| `typing.started`, `typing.stopped` | `conversationId`, `user`. The client expires remote indicators after five seconds. |
| `presence.changed` | `user`, `online`. Applies only to authorized unblocked peers. |
| `rental.updated` | `rentalId`. Re-fetch authorized rental state. |
| `notification.created` | `id`. Re-fetch the inbox. |
| `conversation.updated` | `conversationId`. Re-fetch the conversation list and invitations. |

Each event has an `id` for deduplication. Recipient authorization applies again on HTTP reads. Clients should refresh state on reconnect because WebSocket delivery is best-effort. Private attachments are returned using temporary read links.

## Bedrock AI routes

All routes require a verified Cognito access token. Ownership comes from its subject. Inputs and outputs have strict bounds. AI results are advisory.

| Method and path | Request and response |
| --- | --- |
| `POST /ai/concierge` | `{ prompt, id?, filters? }`. Filters accept category, author, language, level, city, days, start and budgetPaise. Returns a saved turn and `{ summary, matches, compare, bounded }`. Existing turn IDs recheck saved results |
| `GET /ai/concierge/history`, `DELETE /ai/concierge/history` | Read or delete the caller’s bounded history |
| `GET /ai/preferences`, `PATCH /ai/preferences`, `DELETE /ai/preferences` | Read, replace, or delete personalization settings. Writes accept `{ enabled, interests?, authors?, categories?, city?, budgetPaise?, bookshelf? }` |
| `POST /ai/recommendations` | `{ bookshelf? }`. Disabled by default. Uses verified published inventory with authorized profile, wishlist, rental history, and submitted shelf hints |
| `POST /ai/listing-analysis` | At least one of `front`, `spine`, `back`, with owner-scoped staging keys from `POST /me/uploads`. Returns suggested fields and confidence, including `null` for unknowns |
| `POST /ai/price-advice` | `{ title?, author?, isbn?, category, city, condition?, days, listingId? }`. Returns `insufficient` or a range in integer paise with observed count and advice |
| `POST /ai/condition-analysis` | `{ rentalId }`. Either rental participant can analyze saved condition photos. Returns phase-tagged findings and a comparison indicator |
| `POST /ai/moderation` | `{ surface, text }` for `listing`, `review`, or `community`. Returns a classification and reason codes for human review |

Concierge results are limited to checked inventory. Book metadata and quotes come from DynamoDB and the verified server calculation. Budget covers rent and borrower fee unless the question explicitly specifies a daily rate. Refundable deposits are shown separately. AI never changes prices or booking availability.

The API returns structured `AI_DAILY_QUOTA` (429), `AI_INVALID_OUTPUT` (502), `AI_THROTTLED` or `AI_UNAVAILABLE` (503), and `AI_TIMEOUT` (504). The browser can abort a pending request. An in-flight model invocation can still finish server-side.


## Phase 3.9 community

Every route requires an access token from the configured Cognito pool and client with the existing reader API scope. Identity and platform role are derived from the JWT. Missing or invalid access tokens return `401`, privileged actions can return `403`, unavailable or inaccessible post details return `404`, and conflicts such as full events or closed challenges return `409`.

| Method and path | Contract |
| --- | --- |
| `GET /community` | Scoped overview including people, clubs, challenge progress, viewer preferences, viewer reports and optionally club events. Supports `section`, `club`, `challenge`, `author` and `post` |
| `GET /community/feed` | Returns `{ posts, people, cursor? }`. Modes are `latest`, `personalized`, `following`, and `saved`. Optional scopes are `club`, `author`, `work`, or `post` |
| `GET /community/posts/{id}/comments` | Returns `{ items, people, cursor? }`. Replies carry the parent ID |
| `GET /community/moderation` | Returns `{ items, cursor? }`. Platform moderators can review the global queue. Club staff supply `club` for their queue |
| `POST /community/uploads` | JSON body `{ contentType, size }` returns a short-lived signed S3 form and upload key. Use that key as `upload` in a post |
| `POST /community/commands` | Strict JSON with a `kind` discriminator. Success returns the affected ID, resulting state or server-computed count |

Cursors are opaque sort keys and must be reused with the same mode and scope. Feed pages contain at most 15 pointers, comment pages at most 20, and review pages at most 30. A page can contain fewer visible records when access changes. Continue while a cursor is present.

| Command | Required or optional fields beyond `kind` |
| --- | --- |
| `post`, `edit` | `id`, `text`, optional `bookId`, `upload` and `request: { title, author? }`; `club` for creation; `upload: null` removes the image on edit |
| `delete`, `resolve` | Post `id`; resolve toggles a book request |
| `like`, `save`, `follow` | `id`, desired boolean `enabled` |
| `comment`, `editComment`, `deleteComment` | Post `id`, `comment` ID, `text` for create/edit and optional `parent` for creation |
| `club` | `id`, `name`, `text`, `private`, optional `campus` and `bookId` |
| `membership` | Club `id`, `action` of join, leave, invite, accept, reject, approve, remove, role or transfer. Include `target` for another reader and `role` for role assignments |
| `reading` | Club `id`, marketplace `listingId`, desired boolean `enabled` |
| `challenge`, `enroll`, `complete` | Challenge `id`. Creation adds `title`, `text`, integer `goal`, `period` of month/year/custom, `end` for custom, `community`, `board`, optional `books`. Completion requires `listingId`; progress is server-computed |
| `privacy` | Boolean `enabled` toggles publication of the viewer's totals |
| `event`, `cancelEvent`, `rsvp` | Event `id`. Event creation or edit includes `club`, `title`, ISO UTC `startsAt`, `mode`, `category`, `place` and integer `capacity`. RSVP includes desired boolean `enabled` |
| `report`, `moderate` | Report a post `id` with `reason` and optional `comment`. Review uses report `id`, `reason` and `decision` of analysis, Hidden, Dismissed, appeal, Upheld or Restored |

Through the existing conversation API, `{ kind: "club", target: clubId }` opens a conversation for a current member. Existing notification REST and WebSocket contracts are reused. Each WebSocket notification signals the frontend to load its authorized records.

## Phase 3.10 administration

All requests use the existing Cognito access token and scope. Admin endpoints additionally require the exact verified `Admin` group. Reader request endpoints use the caller's subject and do not accept caller-selected ownership.

| Method and path | Contract |
| --- | --- |
| `GET /admin/records` | `section` selects users, listings, rentals, payments, settlements, memberships, communities, reports, disputes, verification, configuration, audit or notifications. Optional `cursor`, and for date-driven views `from` and `to`. Returns `{ items, cursor? }` |
| `GET /admin/analytics` | Optional ISO `from`, `to`, and `bucket` of day/week/month. Up to 366 days. Returns `series`, `total`, `complete`, freshness timestamps, and available inventory and retention |
| `POST /admin/commands` | `{ confirmed: true, reason, operationId, command }`. Reason is 8–600 characters and operation ID is a stable UUID. Unknown action kinds and client-provided role fields fail validation |
| `GET /admin/exports/{kind}` | `analytics`, `rentals`, `reconciliation`, or `moderation`. Supports date controls and returns CSV. Paged exports return `X-Next-Cursor` when more source records are available. Exports are audited |
| `GET /me/verification`, `POST /me/verification` | Read or submit the caller's document-free request. POST uses `{}` |
| `POST /listings/{id}/reports` | Body is `{ reason }`. The same reader/listing pair resolves to one report |

Commands cover restricting a reader, removing a listing, closing a listing report, community moderation and appeals, chat-report review, dispute transitions, verification review, platform flags, sandbox payout completion and explicit subscription actions. Unsupported transitions and idempotency key reuse with different input return `409`. Account, case and financial actions have independent reviewer protections. CSV protects formula-leading text and excludes contact details, chat and private evidence.

Metrics use India Standard Time for rental, membership and community activity. AI reservations use the quota's UTC date. Active readers are unique subjects with observed community, listing, rental, subscription or AI activity. Retention is the share of active readers in the immediately preceding equal-length period who also appear in the selected period. The API omits retention when the prior cohort is empty, outside coverage or either query reaches the read cap. Requests and their conversion/cancellation rates use the request cohort. Activity totals for completions use actual settlement dates. Genre and author demand uses the rental snapshot. Revenue is settled borrower fees plus lender commissions minus discounts plus recorded subscription charges. Money remains integer paise in analytics and reconciliation CSV. Deposits, transfers, and lender settlements are separate cash and balance measures.


## Phase 4.0 protections

JSON requests accept up to 24 KiB where the shared reader is used. Oversized bodies return HTTP 413 and an unsupported content format returns HTTP 415. Some endpoints enforce a lower limit. Cognito access tokens require a valid configured issuer/client and verified claims. Clients use each initiating reader's session and treat private data as uncached. `POST /realtime/ticket` can return HTTP 429 once 12 tickets are issued for that reader in the same minute. Private rental, chat and community attachment URLs expire after five minutes. Sandbox manual renewal advances each plan at most once per India business day.

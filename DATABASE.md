# BookMate persistence

Phase 3.5 uses four on-demand DynamoDB tables with seven days of point-in-time recovery. CloudFormation retains the tables on deletion or replacement. Cognito `sub` is the user key. Cognito owns credentials and group membership. Marketplace profiles do not store passwords, access tokens, email addresses, or administrator roles.

| Entity | Primary key | Secondary access |
| --- | --- | --- |
| Users | `id = sub` | Conditional initial creation and versioned profile updates |
| Books | `id = SHA-256(normalized edition metadata)` | `BookCatalog` for public editions and `ByIsbn` for exact ISBN lookup |
| Listings | `id = listing UUID` | `ByOwner` for all owner statuses, sparse `ByAvailability` for public copies, and sparse `ByCategory` for public copies by category |
| Wishlists | `ownerId = sub`, `listingId` | Query one reader’s saved copies |

Edition metadata includes title, authors, category, ISBN, edition, publisher, subtitle, description, language, year, pages, binding, and dimensions when supplied. A listing holds a snapshot of that metadata for display, plus its own condition, photos, location, rental terms, availability, and integer-paise amounts. Draft and unpublished edits stay in the listing. Publishing writes the edition and physical copy together. Previously published edition records remain searchable even after the last physical copy is removed. ISBN lookup can return multiple distinct metadata records for the same ISBN.

Listings move between private `draft` or `unavailable` and public `available`. The rental service owns transitions into `reserved` or `rented` and writes the listing status, version and `activeRentals` count in the same transaction as changes to the listing calendar. Conditional marketplace edits and deletes require the current owner and version, and reject a copy that is reserved, rented, or has a nonzero `activeRentals` count.

Listing index projections contain keys only. Public reads recheck the base record with strongly consistent reads before returning details or signing images. An unpublished listing can temporarily occupy a GSI page slot while its index entry propagates, but its record is excluded from the response.

List APIs use DynamoDB Query and continuation cursors. Advance on a nonempty cursor even when a page has no matches. Category narrows the index partition. Status, exact city and maximum rate filter the returned public page. Book and listing creation order is indexed. Wishlist pages have stable listing-ID order. The browser uses the existing search and sort logic on up to the latest 500 fetched listings. Exact ISBN metadata lookup uses DynamoDB. Title and author suggestions search the latest 50 edition records. This phase has no full-text, fuzzy, geospatial, or global price index.

Photograph references are S3 keys. Read signatures are never stored in DynamoDB. The private versioned bucket expires staging uploads under `uploads/` after one day, expires noncurrent staging versions after one day, and cleans eligible staging delete markers. Validated images under `images/` are retained, including superseded or unreferenced objects. Application-level reclamation requires a reference-aware cleanup process.

## Rental engine persistence

The retained on-demand rental table uses string keys `pk` and `sk`, encryption at rest and point-in-time recovery.

| Partition key | Sort key | Contents |
| --- | --- | --- |
| `RENTAL#<id>` | `STATE` | Versioned rental snapshot, immutable payment lines, handover verification state, return reports and disputes |
| `LISTING#<id>` | `CALENDAR` | Versioned open intervals and custody status for one physical copy |
| `USER#<sub>` | `RENTAL#<id>` | Strongly consistent participant index |
| `USER#<sub>` | `ACCOUNT` | Independent membership terms, transaction history, promoted listing IDs and sandbox payouts |
| `USER#<sub>` | `IDEMPOTENCY#<key>` | Durable request fingerprint and acknowledgment |
| `DISPUTES` | `RENTAL#<id>` | Authorized reviewer index |
| Rental or user partition | `AUDIT#<version>` | Append-only actor, event, timestamp and sandbox financial data |

Condition checks cover the rental or account version, the listing and its calendar, and membership versions used when pricing a new request. Overlapping requests may coexist before acceptance. Acceptance and approved extensions serialize on the calendar. The calendar keeps the physical copy assigned through return verification, and an overdue copy blocks future handovers and new reservations. Accepted intervals include pickup and return dates. Stale pending requests are dropped from the calendar on new requests while their history remains. The open-calendar limit is 200 requests and reservations per copy.

Financial writes commit the state change, receipt and audit entry atomically. The audit log stores the quote and line items for successful and declined payments, the deposit liability separately, refund and settlement deltas, membership changes and payout allocations. An invoice reads one immutable successful payment by reference. Settlement uses the recorded fee rates. Refundable deposits do not contribute platform revenue. A deducted portion passes to the lender in sandbox settlement.

The borrower-only handover code lives in the private encrypted rental record. It is scoped to one rental and removed upon successful verification, rescheduling or cancellation. Expired and locked codes are suppressed in responses. Private condition and dispute evidence uses `uploads/rentals/<id>/<sub>/<slot>/` and `images/rentals/<id>/<sub>/<slot>/`. Reads return short-lived signatures instead of database keys.

Per-account history and dispute listings currently return full records. Paginate account and moderator history and split growing account/rental snapshots before production-scale use. [DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html)

## Realtime persistence

The retained on-demand realtime table uses `pk` and `sk`, encryption at rest, point-in-time recovery, and a `ttl` attribute for connection records and tickets.

| Partition | Sort key | Record |
| --- | --- | --- |
| `CHAT#<id>` | `META` | Conversation metadata, owner and current participants, membership version, message sequence and timestamp |
| `CHAT#<id>` | `MESSAGE#<sequence>` | Immutable message content, author, permitted recipients, private media key and server timestamp |
| `CHAT#<id>` | `SEND#<sub>#<messageId>` | Payload fingerprint and immutable acknowledgment sequence |
| `USER#<sub>` | `CHAT#<id>` | Membership or pending invitation, join cutoff, delivery and read watermarks, and unread count |
| `USER#<sub>` | `PREFERENCES`, `NOTICE#<id>`, `REPORT#<id>` | Mutes, blocks, privacy settings, notifications, and reports |
| `CHAT-REPORTS` | `REPORT#<id>` | Administrator review record without a message transcript |
| `CONNECTION#<id>` and `USER#<sub>` | `STATE` or `CONNECTION#<id>` | Session binding, expiry, activation, and heartbeat lease |
| `TICKET#<digest>` | `STATE` | Single-use ticket digest, permitted origin, Cognito subject and expiry |

A send increments the sequence, creates the message and idempotency receipt, and updates recipient unread counts and unmuted notifications in one transaction. Membership and preferences are version-checked against concurrent writes. Groups require owner invitations, support up to 12 participants, and expose history only after joining. Receipt updates use per-member watermarks. The message history cursor is a descending sequence key bounded to the requested conversation partition.

Rental and finance transactions append `OUTBOX#<version>` to their existing partition. The stream worker consumes only outbox inserts and creates one notice per recipient and domain event. The original outbox remains available after the stream window, and the failure queue retains event-source failure metadata for investigation or redrive. Each message attachment stages at `uploads/chat/<conversation>/<sub>/message/` and is normalized into `images/chat/<conversation>/<sub>/message/`. Use existing S3 lifecycle cleanup for staging objects.

## AI persistence

The on-demand AI table has generated physical names, subject-scoped composite keys, encryption, and item expiry. There are no secondary indexes.

| Partition | Sort key | Retention and content |
| --- | --- | --- |
| `USER#<sub>` | `HISTORY` | Up to 16 Concierge turns, trimmed after each write and logically expired after 30 days without a successful new turn. Version checks protect against stale writes after deletion |
| `USER#<sub>` | `PREFERENCES` | Opt-in, interests, authors, genres, location, paise budget, and shelf references. Users can delete preferences |
| `USER#<sub>` | `RECOMMENDATIONS` | Hash of verified candidate facts and explanation codes. The cache expires after 15 minutes and is cleared with preferences |
| `USER#<sub>` | `USAGE#<UTC-date>#<mode>` | Atomic text or vision quota counter with two-day TTL |

Only the authenticated owner can read or delete AI data. Expired records are ignored before DynamoDB TTL removes them. Photos and raw model responses are not written to the AI table. Rental references are read from existing participant pointers and authorization is checked again for condition photos.


## Phase 3.9 community table

`CommunityTable` owns community state. It uses DynamoDB on-demand billing, a composite `pk` and `sk`, a `NEW_IMAGE` stream and an outbox TTL. CloudFormation generates the physical name and publishes it as `CommunityTableName`. Creation rollback uses `RetainExceptOnCreate` and replacement uses `Retain`. No GSI or scan is needed for these access patterns.

| Partition and sort key | Access pattern |
| --- | --- |
| `POST#id / META` | Canonical post, listing and private image references, reaction and comment counts, version and visibility |
| `POST#id / LIKE#reader`, `COMMENT#time#id`, `COMMENT-ID#id` | Unique likes, paginated comments and direct comment lookup |
| `FEED#PUBLIC#shard`, `FEED#AUTHOR#id`, `FEED#CLUB#id`, `FEED#WORK#id` / `POST#time#id` | Ordered pointers to canonical posts. The public feed merges four shards |
| `USER#reader / SAVE#id`, `FOLLOW#reader`, `COUNT#type`, `CLUB#id`, `CHALLENGE#id`, `REPORT#id`, `PRIVACY` | Actor-owned lists, limits, participation, report access and leaderboard opt-in |
| `CLUB#id / META`, `DISCOVERY#CLUB / CLUB#time#id` | Versioned member roles, requests, invitations and reading list with discovery pointers |
| `CHALLENGE#id / META`, `READER#reader`, `COMPLETION#reader#edition` | Calendar rules, versioned progress and one completion per edition per reader. Community challenges appear under `DISCOVERY#CHALLENGE` |
| `EVENT#id / META`, `EVENTS#club / EVENT#time#id`, `REMINDER#day / DUE#time#event` | Versioned events, capacity-protected RSVP list, club history and pending one-hour reminders |
| `MODERATION / REPORT#id`, `MODERATION#club / REPORT#id`, `REPORT#id / AUDIT#uuid` | Global and club review queues, case state and immutable audit records |
| `OUTBOX#id / OUTBOX#COMMUNITY` | Transactional notification payload. Existing worker deduplicates by recipient and notification ID |

Transactions bind writes to the current club version and serialize competing likes, comments, requests, RSVP changes and completions. DynamoDB read paths recheck the canonical records before returning data. Club limits are 12 members, 20 reading-list entries and 12 RSVPs per event. Community challenges support 60 participants and display up to 15 leaderboard positions. Each reader can follow up to 16 accounts and save up to 80 posts. Discovery and event history return bounded recent lists. Current marketplace listing and edition metadata lives in the existing marketplace tables. Reading completion is self-reported against that metadata.

## Phase 3.10 admin and analytics table

`AdminTable` uses a generated physical name, on-demand capacity and composite keys. It retains data after successful creation, discards a newly created table if initial creation rolls back, and preserves any replaced table. The business stores remain canonical for profiles, listings, rental snapshots, ledgers, subscriptions and community reports.

| Key | Access pattern |
| --- | --- |
| `POLICY#SETTINGS / META`, `POLICY#USER#<sub> / META` | Strongly consistent platform gates and reader participation restrictions |
| `ADMIN-AUDIT / EVENT#<time>#<actor>#<operation>#<outcome>` | Append-only reason, actor, target, time and gateway correlation |
| `ADMIN-OP#<actor> / <operationId>` | Stable request fingerprint and result for a confirmed administrative operation |
| `VERIFICATION / RECORD#<sub>`, `LISTING-REPORTS / REPORT#<id>` | Versioned reader requests and listing cases |
| `FACT#<semantic-id> / META` | Permanent deduplication marker, transacted with its daily increment |
| `DAILY#<0–3> / <business-day>` | Additive counters, immutable-snapshot paise totals, demand categories and authors |
| `ACTIVE#<0–3> / <business-day>#<sub>` | Distinct daily activity participants and period retention. TTL covers 370 days |
| `AGGREGATION / BACKFILL`, `AGGREGATION / SNAPSHOT` | Versioned scan checkpoint and latest completed inventory totals |
| `DELIVERY#<digest> / META` | Scoped outbox delivery acknowledgement with a 14-day TTL |
| `OPERATIONS / LATEST`, `OPERATIONS-SIGNALS / SIGNAL#...` | Scheduler run status and time-limited review signals |

Native source scans use bounded pages and arity-checked cursor keys. Management pages return a limited evaluated slice and can be empty while a continuation exists. The scheduler scans a small fixed number of pages per run. Historical activity is bounded to 366 days. Existing reader profiles without recorded creation dates contribute to inventory totals but cannot reconstruct growth dates. Inventory is eventually consistent throughout a pass. Workflow receipts, audit records and financial facts have no automatic expiry.


## Phase 4.0 operational safeguards

The existing realtime rate store enforces a 12-per-reader-per-minute ticket limit with a conditional transaction. Sandbox membership renewal is limited to once per plan per India business day using the existing account version guard. Rental index reads use bounded per-page batches. Admin scheduled reads project only the fields used for metrics and audit facts. Existing financial and messaging data protection remains enabled. The SAM parameter `EnableAdditionalPointInTimeRecovery` optionally adds PITR for the Admin table and defaults to false. See [restore steps](DEPLOYMENT.md#recovery).

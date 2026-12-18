# DATABASE — Proposed DynamoDB Design

> **Status: proposed, not implemented.** The current app has no database; all data is seeded TypeScript or in-memory browser state. This document defines a target DynamoDB design that supports the contracts in `API_CONTRACTS.md`. It favors a single-table design with explicit access patterns, atomic booking locks, idempotency, and append-only events/audit.

## 1. Design principles

- **Single table** `BookMateMain` (environment-prefixed, e.g., `bookmate-dev-main`) with generic keys `PK`, `SK` and GSIs. Single-table keeps related items in item collections for transactional updates and reduces operational overhead.
- **No scans in request paths.** Every query uses PK/SK or a GSI.
- **Server-authoritative writes.** Clients never write DynamoDB directly. Lambdas use least-privilege IAM and enforce authorization from Cognito claims.
- **Money is integer paise** (`Number` in DynamoDB is safe up to 2^53; balances well below that). Store currency `INR` alongside amounts.
- **Immutable events and ledger.** Rental events, ledgers, audit entries, payment snapshots, and dispute timelines are append-only items with deterministic ordering; mutable aggregates hold current status/version.
- **Concurrency control:** every mutable aggregate has `version`; writes use `ConditionExpression` (`attribute_not_exists(PK)` for create, `version = :expected` and/or `status = :expected` for transitions). Multi-item invariants use `TransactWriteItems` (max 100 items; keep booking locks bounded by max rental days of 60).
- **Derived data via DynamoDB Streams:** search index (optional OpenSearch), notification delivery, trust score projection, listing availability summaries, analytics rollups, and outbox processing are asynchronous and idempotent.
- **TTL** on idempotency records, handover secrets, WebSocket connections, and ephemeral sessions; explicit deletion still used where correctness matters (booking locks released on transition/cancel/complete).
- **Sensitive data minimization:** no raw passwords (Cognito stores credentials), no real card data, no verification codes in plaintext logs. Evidence/chat images live in S3; DynamoDB stores object keys and metadata only.

## 2. Table and index configuration

| Setting | Proposed value |
| --- | --- |
| Table | `BookMateMain` (partition key `PK` string, sort key `SK` string) |
| Billing mode | `PAY_PER_REQUEST` initially; switch to provisioned + autoscaling only with measured traffic |
| Encryption | AWS KMS customer-managed key |
| PITR | Enabled in all environments; deletion protection in prod |
| Streams | `NEW_AND_OLD_IMAGES` for projections/outbox/notifications |
| TTL attribute | `ttl` (epoch seconds) on idempotency records, handover secrets/tokens, WS connections, OTP/session artifacts if any, temporary uploads |
| Backups | PITR + scheduled on-demand backups for prod |

### GSIs (proposed)

All GSIs are `PAY_PER_REQUEST`, projection `KEYS_ONLY` or `INCLUDE` minimal fields; avoid `ALL` unless justified by query shape.

| GSI | Partition key | Sort key | Used for |
| --- | --- | --- | --- |
| `GSI1` | `GSI1PK` | `GSI1SK` | User-owned/related queries: listing by owner, rentals by borrower/lender, conversations by user, notifications by user, etc. |
| `GSI2` | `GSI2PK` | `GSI2SK` | Secondary access/queues: work/city listings, admin/report queues by status, rental balances, email uniqueness mapping, payouts pending. |
| `GSI3` (optional) | `GSI3PK` | `GSI3SK` | Sparse alternate views only where needed, e.g. community reports by post (`GSI3PK=POST#<postId>`). Start with GSI1 and GSI2 and add GSI3 only when an access pattern cannot be met. |

> Key naming below uses `GSI1PK/GSI1SK`, `GSI2PK/GSI2SK`, and (where explicitly noted) `GSI3PK/GSI3SK`. The same GSI can serve multiple item types through distinct key prefixes. Every item writes only the GSI keys it needs (sparse indexes).

## 3. Entity catalog and item keys

All item types include `entityType`, `createdAt`, `updatedAt`, `version` (for mutable aggregates), `ownerId` or participant refs where relevant. Dates/timestamps are ISO UTC strings except TTL epoch seconds.

### 3.1 Identity, profile, and preferences

| Entity | PK / SK | Attributes (selected) | Indexes |
| --- | --- | --- | --- |
| `UserProfile` | `USER#<userId>` / `PROFILE` | `email` (unique, lowercase), `displayName`, `photoKey`, `city`, `institution`, `interests`, `categories[]`, `roles[]` (staff roles only; source of truth in Cognito claims/groups too), `suspended` (bool, or reflect Cognito status), `verifiedEmail` (mirror), `createdAt`, `updatedAt`, `version` | `GSI2PK=EMAIL#<email>`, `GSI2SK=USER` for email lookup (also enforce uniqueness via separate `EMAIL#` item) |
| `EmailUniqueness` | `EMAIL#<normalizedEmail>` / `USER` | `userId`, `createdAt` | — (conditional put prevents duplicate email mapping) |
| `PrivacySettings` | `USER#<userId>` / `PRIVACY` | `hidePresence`, `hideReadReceipts`, `blockedUserIds[]` (small list; consider separate `BLOCK` items if large), `updatedAt`, `version` | — |
| `NotificationPreference` | `USER#<userId>` / `NOTIF_PREF` | `disabledCategories[]`, `mutedThreadIds[]`, `watchedListingIds[]`, `updatedAt`, `version` | Read state lives on each `Notice` item rather than in an unbounded preference list. |
| `VerificationRequest` | `VERIFICATION#<id>` / `META` | `userId`, `email`, `status` (`Pending|Approved|Declined`), `reviewedAt`, `reviewedBy`, `note`, `createdAt`, `version` | `GSI1PK=USER#<userId>`, `GSI1SK=VERIFICATION#<createdAt>`; `GSI2PK=VERIFICATION_STATUS#<status>`, `GSI2SK=VERIFICATION#<createdAt>#<id>` (admin queue) |

### 3.2 Catalog works and physical listings

Separate **Work** (bibliographic title) from **Listing** (physical copy owned by a user, matching current `Book.workId` grouping).

| Entity | PK / SK | Attributes | Indexes |
| --- | --- | --- | --- |
| `Work` | `WORK#<workId>` / `META` | `title`, `author`, `isbn13?`, `isbn10?`, `subtitle?`, `publisher?`, `year?`, `pages?`, `dimensions?`, `language?`, `genre?`, `subject?`, `category`, `keywords`, `edition?`, `createdAt`, `updatedAt` | `GSI2PK=ISBN#<normalizedIsbn>` sparse for exact ISBN lookup (`GSI2SK=WORK#<workId>`); title+author match uses `WorkLookup` below |
| `WorkLookup` (optional) | `WORK_LOOKUP#<normalizedTitle>#<normalizedAuthor>` / `WORK` | `workId` | Conditional create to dedupe new works on title+author if ISBN absent |
| `Listing` | `LISTING#<listingId>` / `META` | `ownerId`, `workId`, `title`, `author`, `category`, `pricePaise`, `depositPaise`, `minDays`, `maxDays`, `city`, `university`, `area`, `condition`, `conditionNotes`, `binding?`, `language?`, `edition?`, `isbn?`, `genre?`, `subject?`, `keywords`, `note`, `cover` (`{ imageKey?, tint, cover }`), `availability` (`Available|On loan`), `paused`, `removed` (soft delete), `promoted` (bool), `ratingAvg`, `ratingCount`, `popularity`, `detailViews`, `openRentalId?` / `custodyStatus?`, `minRentalWindow?`, `terms` (`blockedDates[]`, `lateFeePaise`, `extension`, `cancellation`, `handover`, `delivery? { feePaise, area }`), `metadata` (optional fields, only present when supplied; never fabricated defaults), `physical` (`highlighting?`, `handwriting?`, `coverDamage?`, `missingPages?`, `other?`, `notes?` — preserve unknown vs false with presence/optional or explicit nullable enum), `inspection` (object keys by angle/photos/thickness), `createdAt`, `updatedAt`, `version` | `GSI1PK=USER#<ownerId>`, `GSI1SK=LISTING#<createdAt>#<listingId>` (owner listings); `GSI2PK=WORK#<workId>`, `GSI2SK=LISTING#<city>#<createdAt>#<listingId>` (work copies)
| `ListingPromotion` (optional) | `LISTING#<listingId>` / `PROMO` | `enabled`, `since`, `until?`, `updatedBy`, `updatedAt` | Could be embedded on Listing; separate if promotion history/limits needed |
| `MediaObject` (optional metadata) | `MEDIA#<objectKeyHash or mediaId>` / `META` | `ownerId`, `bucket`, `objectKey`, `kind` (`listing_cover|inspection|avatar|chat|evidence`), `contentType`, `bytes`, `status` (`pending|ready|rejected`), `entityType?`, `entityId?`, `createdAt`, `version` | `GSI1PK=USER#<ownerId>`, `GSI1SK=MEDIA#<createdAt>`; `GSI2PK=ENTITY#<entityType>#<entityId>`, `GSI2SK=MEDIA#<createdAt>` for attachment lookup/validation |

**Search:** DynamoDB cannot do arbitrary full-text ranking (`Book` search matches title/author/subject/keywords/genre/category/university/city/area/note with token matching and distance sort). Proposed:
- **Phase 1 (low scale):** normalized filter attributes + GSIs (e.g., by city/category/work) and limited prefix/contains logic not possible on arbitrary attributes without scans — therefore implement OpenSearch only when real search is needed, or keep DynamoDB for exact/structured queries and use a search service for free text. A DynamoDB-only implementation of the current free-text search would require scans or denormalized token buckets; document this tradeoff instead of pretending GSIs solve it.
- **Phase 2 (recommended for production search):** Amazon OpenSearch Serverless index synced from DynamoDB Streams; DynamoDB remains source of truth. Index fields: title, author, ISBN, subject, keywords, genre, category, university, city, area, note, condition, language, edition, binding, pricePaise, depositPaise, minDays, maxDays, availability, paused/removed, owner verified, rating, popularity, promoted, geo point/city. Query in Lambda, hydrate listing IDs from DDB.

### 3.3 Rentals, booking locks, events, payments, ledger

| Entity | PK / SK | Attributes | Indexes |
| --- | --- | --- | --- |
| `Rental` | `RENTAL#<rentalId>` / `META` | `listingId`, `bookSnapshot` (title/author/ownerId/cover/category; immutable snapshot at request), `borrowerId`, `borrowerName`, `lenderId`, `lenderName`, `status` (`REQUESTED|ACCEPTED|REJECTED|AWAITING_PAYMENT|PAID|READY_FOR_HANDOVER|ACTIVE|RETURN_REQUESTED|RETURNED|COMPLETED|CANCELLED|OVERDUE|DISPUTED`), `quote` (immutable locked quote incl. rates, daily, days, rent, fee, deposit, delivery, total, commission, lenderEarnings, platformRevenue, start, end, method), `discountPaise`, `statusBeforeDispute?`, `handoff?` (day/time/place; **do not store plaintext code**; store `handoffCodeHash`, `handoffCodeExpiresAt`, `handoffVerifiedAt`), `extension?` `{ end, additionalPaise }`, `returnedOn`, `verification?` `{ note, damagePaise, latePaise }`, `refundPaise?`, `settlementPaise?`, `cancellationRefundPaise?`, `disputeId?`, `paymentSummary?` (denormalized totals/status), `reviewFlags` / reviews published flag, `createdAt`, `updatedAt`, `version` | `GSI1PK=USER#<borrowerId>`, `GSI1SK=RENTAL#<updatedAt>#<rentalId>`; `GSI2PK=USER#<lenderId>`, `GSI2SK=RENTAL#<updatedAt>#<rentalId>`; listing rental history uses a link item `LISTING#<listingId>` / `RENTAL#<start>#<rentalId>` (see §3.3 note) so no third GSI is required. |
| `ListingRentalLink` (optional) | `LISTING#<listingId>` / `RENTAL#<start>#<rentalId>` | `rentalId`, `borrowerId`, `lenderId`, `status`, `start`, `end` | Listing item collection for copy rental history and `listingHasOpenRental` checks without another GSI; updated with the rental status. |
| `RentalEvent` | `RENTAL#<rentalId>` / `EVENT#<at>#<eventId>` | `status`, `note`, `actorId?`, `actorRole?` (`borrower|lender|system|reviewer`), `commandKind`, `requestId`, `metadata?` typed (paymentId, extensionId, refundId), `at` | Read with `PK=RENTAL#<rentalId>` sorted by SK (includes META first/alphabetical; query `begins_with(SK, 'EVENT#')` to exclude META) |
| `BookingLock` | `LISTING#<listingId>` / `LOCK#<YYYY-MM-DD>` | `rentalId`, `borrowerId`, `status` (`held|active|overdue`), `expiresAt?` (not TTL-critical; explicit release), `createdAt` | Shares the `LISTING#<listingId>` partition with the listing `META` item, so a transaction can conditionally create locks and checks can query `SK BETWEEN LOCK#start AND LOCK#end`. `Put` with `attribute_not_exists(PK) AND attribute_not_exists(SK)` is atomic. |
| `CustodyLock` | `LISTING#<listingId>` / `CUSTODY` | `rentalId`, `borrowerId`, `since`, `status` (`active|overdue|return_requested|disputed`) | One conditional item per physical copy prevents concurrent handovers while a borrower holds the book; removed on `RETURNED` (or when a dispute resolves to `RETURNED`). |
| `Payment` | `PAYMENT#<paymentId>` / `META` | `rentalId`, `payerId`, `kind` (`rental|extension`), `method`, `provider`, `providerOrderId`, `providerPaymentId?`, `amountPaise`, `currency`, `status` (`PENDING|SUCCESS|FAILED|REFUNDED|PARTIAL_REFUND`), `itemized[]` (immutable MoneyLine snapshot: label/amountPaise), `failureReason?`, `idempotencyKey`, `createdAt`, `updatedAt`, `version` | `GSI1PK=RENTAL#<rentalId>`, `GSI1SK=PAYMENT#<createdAt>#<paymentId>`; `GSI2PK=USER#<payerId>`, `GSI2SK=PAYMENT#<createdAt>#<paymentId>` (or query ledger instead); provider lookup via `GSI2PK=PROVIDER#<provider>#<providerOrderId>` sparse if needed |
| `LedgerEntry` (append-only posting) | `LEDGER#<accountId>` / `ENTRY#<at>#<entryId>` | `rentalId?`, `paymentId?`, `payoutId?`, `planChargeId?`, `entryType` (`RENTAL_PAYMENT`, `EXTENSION_PAYMENT`, `DEPOSIT_COLLECTED`, `DEPOSIT_REFUND`, `DAMAGE_RETAINED`, `LATE_FEE_RETAINED`, `PLATFORM_FEE`, `LENDER_COMMISSION`, `LENDER_EARNING`, `DELIVERY_PASSTHROUGH`, `SUBSCRIPTION_CHARGE`, `PAYOUT_ALLOCATION`, `PAYOUT_PAID`, `REFUND`, `CANCELLATION_REFUND`), `direction` (`debit|credit`), `amountPaise`, `currency`, `counterpartyAccount?`, `providerRef?`, `at`, `immutable: true` | Accounts include user ledgers (`LEDGER#USER#<userId>`), lender settlement ledgers (`LEDGER#LENDER#<userId>`), and platform/clearing accounts (`LEDGER#PLATFORM`, `LEDGER#DEPOSITS`). Double-entry: every money movement writes paired postings in one transaction. Query a single account by PK with an SK range on `ENTRY#<at>`; admin overview reads `LEDGER#PLATFORM` by period or a rollup. |
| `IdempotencyRecord` | `IDEMPOTENCY#<scope>#<key>` / `RECORD` | `actorId`, `route`, `requestHash`, `status` (`in_progress|completed`), `responseStatus?`, `responseBody?`, `resourceId?`, `createdAt`, `ttl` (epoch + 24h/7d) | Conditional put `attribute_not_exists(PK)` to claim; update on completion; TTL cleanup. Scope includes route+actor to avoid cross-user key collision. |
| `OutboxEvent` (optional if not pure Stream) | `OUTBOX#<eventId>` / `META` | `eventType`, `aggregateType`, `aggregateId`, `payload` (IDs/minimal), `status`, `attempts`, `createdAt`, `nextAttemptAt`, `ttl` | `GSI2PK=OUTBOX#<status>`, `GSI2SK=<nextAttemptAt>#<eventId>` for poller. Streams can replace for many projections; outbox useful for reliable external calls. |

**Double-entry proposal:** Keep customer-facing `borrowerLedger`/`lenderLedger` projections as queries over ledger postings; deposits tracked in a liability account (`LEDGER#DEPOSITS` or per-rental deposit sub-account) so deposits never count as revenue. Platform revenue recognized from `PLATFORM_FEE` + `LENDER_COMMISSION` postings net of discounts. Settlement from escrow/clearing account to lender account at completion. Exact chart of accounts to be finalized with finance/payment provider requirements before implementation.

### 3.4 Extensions, memberships, subscriptions, payouts

| Entity | PK / SK | Attributes | Indexes |
| --- | --- | --- | --- |
| `ConditionReport` (optional separate or on rental) | `RENTAL#<rentalId>` / `CONDITION#before` or `#after` | `checklist` (5 keys), `notes`, `evidenceKeys[]` (≤3), `reportedBy`, `at`, `version` | Same rental item collection; current `Rental.condition` can be stored denormalized when immutable; separate item easier for audit/access. |
| `Membership` | `USER#<userId>` / `MEMBERSHIP#<plan>` (`reader`\|`lender`) | `status`/`end` (date), `cancelling`, `startedAt`, `updatedAt`, `version` | Query with profile item collection; no GSI needed |
| `PlanCharge` | `USER#<userId>` / `CHARGE#<createdAt>#<chargeId>` | `plan`, `amountPaise` (4900/9900), `kind` (`Upgrade|Renewal`), `from`, `until` (end date exclusive), `paymentId?`, `providerRef?`, `status` (`PENDING|PAID|FAILED|REFUNDED`), `at`, `createdAt` | Same user item collection; admin subscription revenue derived from ledger/charges via query or stream rollup (global admin query by period uses ledger `LEDGER#PLATFORM` or a dedicated `SUBSCRIPTION#<yyyy-mm>` / analytics projection). |
| `Payout` | `USER#<lenderId>` / `PAYOUT#<requestedAt>#<payoutId>` | `amountPaise`, `status` (`PENDING|COMPLETED|FAILED`), `requestedAt`, `completedAt?`, `providerRef?`, `allocations[]` or separate `PayoutAllocation` items, `version` | Same user item collection; sparse `GSI2PK=PAYOUT_STATUS#<status>`, `GSI2SK=<requestedAt>#<id>` for finance/admin pending queue |
| `PayoutAllocation` | `PAYOUT#<payoutId>` / `SETTLEMENT#<rentalId>` | `rentalId`, `lenderId`, `amountPaise`, `createdAt` | Conditional put ensures one payout per settlement; the same transaction conditionally sets `allocatedPayoutId` on the lender's settlement ledger/rental record, and payout failure reverses both with a guarded transaction. |

### 3.5 Messaging, notifications

| Entity | PK / SK | Attributes | Indexes |
| --- | --- | --- | --- |
| `Thread` | `THREAD#<threadId>` / `META` | `type` (`direct|club`), `participantIds[]` (direct, exactly 2), `clubId?`, `bookId?`, `rentalId?`, `name?`, `createdAt`, `updatedAt`, `lastMessageAt?`, `lastMessagePreview?` (respect blocks at read/fan-out), `version` | Primary item holds canonical metadata; per-user inbox rows are `ThreadMember` items below. |
| `ThreadMember` | `USER#<userId>` / `THREAD#<threadId>` | `threadId`, `type`, `clubId?`, `lastReadMessageId?`, `lastReadAt?`, `lastMessageAt?`, `muted`, `unreadCount`, `joinedAt`, `updatedAt`, `version` | Query the user item collection with `begins_with(SK, 'THREAD#')` for the inbox and sort by `lastMessageAt` (or move to `THREAD#<lastMessageAt>#<threadId>` if inbox scale requires ordered range queries). |
| `ClubMembership` | `CLUB#<clubId>` / `MEMBER#<userId>` | `role` (`host|member`), `status` (`approved|pending`), `joinedAt`, `requestedAt?` | Main club collection for membership lists; `GSI1PK=USER#<userId>`, `GSI1SK=CLUB#<clubId>` for user's clubs. For chat access check `Club#<id>` / `MEMBER#<userId>` + status approved strongly consistent. |
| `Message` | `THREAD#<threadId>` / `MSG#<createdAt>#<messageId>` | `senderId`, `text?` (≤1500), `imageKey?`, `imageMeta?`, `bookId?`, `clientMessageId?`, `createdAt`, `deliveredTo[]?`, `readBy[]?`, `simulated` (must be false/absent in production), `editedAt?`, `deletedAt?` | Query `PK=THREAD#<threadId>` sorted by time; access checked against thread participants/club membership server-side. `clientMessageId` uniqueness handled by idempotency or a `MSG_IDEMPOTENCY` item per sender/thread/clientMessageId. |
| `ChatReport` | `REPORT#<id>` / `META` | `type: 'chat'`, `threadId`, `reporterId`, `targetUserId`, `reason`, `reviewed` (bool), `reviewedBy?`, `reviewedAt?`, `createdAt`, `version` | `GSI2PK=REPORT_STATUS#<open|reviewed>`, `GSI2SK=REPORT#<createdAt>#<id>`; access staff moderator/operator only; do not duplicate full message content in report unless explicitly required by moderation policy |
| `Notice` | `USER#<userId>` / `NOTICE#<createdAt>#<noticeId>` | `category` (`Messages|Rentals|Payments|Returns|Extensions|Availability|Community|Subscriptions`), `title`/`templateKey`, `data` (IDs), `href`, `read`, `priority`, `sourceUserId?`, `threadId?`, `dedupeKey`, `createdAt`, `expiresAt?` | Query user notice collection; unread counts via projection/stream; TTL optional for expired notices. `dedupeKey` uniqueness via item ID composed deterministically (e.g., `NOTICE#<dedupeKey>`) or condition check. |
| `RealtimeConnection` | `CONNECTION#<connectionId>` / `META` | `userId`, `connectedAt`, `lastSeenAt`, `ttl` (e.g., 2h refreshed) | `GSI1PK=USER#<userId>`, `GSI1SK=CONNECTION#<connectionId>` for fan-out to all user sockets; delete on `$disconnect`; TTL hygiene for stale connections |

### 3.6 Community

| Entity | PK / SK | Attributes | Indexes |
| --- | --- | --- | --- |
| `Person`/Reader public profile | `USER#<userId>` / `PROFILE` (same as UserProfile; community-specific fields on it) | display name/photo/city/institution/interests/categories; community stats derived | Query as needed |
| `Club` | `CLUB#<clubId>` / `META` | `name`, `text`, `campus?`, `private`, `bookId?`, `hostId`, `memberCount`, `postCount`, `events[]` (or separate items), `createdAt`, `updatedAt`, `version` | `GSI1PK=CLUB_CAMPUS#<campus or public>`, `GSI1SK=CLUB#<createdAt>#<clubId>` for directories; joins/requests via club collection; private posts gated by membership checks |
| `ClubJoinRequest` | `CLUB#<clubId>` / `REQUEST#<userId>` | `userId`, `status` (`pending|approved|declined`), `requestedAt`, `decidedBy?`, `decidedAt?` | Same club item collection; host queries pending; `GSI1PK=USER#<userId>`, `GSI1SK=REQ#<clubId>` for user's pending requests if needed |
| `Post` | `POST#<postId>` / `META` | `authorId`, `text`, `imageKey?`, `clubId?`, `bookId?`, `workId?`, `request?` `{title, author, city?, note?}`, `hidden` (bool), `likeCount`, `commentCount`, `createdAt`, `updatedAt`, `version` | Canonical post item; `GSI1PK=FEED#GLOBAL`, `GSI1SK=POST#<createdAt>#<postId>` for the public feed. Additional scopes use `PostFeedEntry` items (below) because one item can write only one value per GSI key. |
| `PostFeedEntry` (proposed fan-out) | `FEED#<scope>` / `POST#<createdAt>#<postId>` | `postId`, `authorId`, `scope` (`GLOBAL|CLUB#<id>|AUTHOR#<id>|WORK#<id>|BOOK#<id>`), `createdAt`, `hidden` | Query feeds by scope via the main table (no extra GSI). Write one entry per relevant scope transactionally or via stream; delete/hide with the post. For `for_you`/`following`/`my_clubs`, server merges followed authors' and joined clubs' entries; at larger scale add precomputed per-user timelines or OpenSearch. |
| `PostComment` | `POST#<postId>` / `COMMENT#<createdAt>#<commentId>` | `authorId`, `text`, `parentCommentId?`, `createdAt`, `updatedAt?`, `hidden` | Same post collection; query sorted; count updated transactionally or via stream |
| `Like` | `POST#<postId>` / `LIKE#<userId>` | `userId`, `createdAt` | Same post collection; conditional put prevents duplicate like; delete to unlike |
| `Save` | `USER#<userId>` / `SAVE#<postId>` | `postId`, `createdAt` | User collection for bookmarks; conditional put/dedupe |
| `Follow` | `USER#<followerId>` / `FOLLOW#<followedId>` | `followedId`, `createdAt` | Following list query; reverse followers query via `GSI1PK=FOLLOWED#<followedId>`, `GSI1SK=FOLLOWER#<followerId>` sparse |
| `Challenge` | `CHALLENGE#<challengeId>` / `META` | `title`, `text`, `goal`, `end`, `createdBy`, `createdAt`, `version` | `GSI1PK=CHALLENGE_LIST`, `GSI1SK=END#<end>#<id>` for list; small scale can query a known partition |
| `ChallengeParticipant` | `CHALLENGE#<challengeId>` / `PARTICIPANT#<userId>` | `userId`, `titles[]` (validated unique normalized titles), `joinedAt`, `progress` derived from `titles.length`, `version` | Query challenge participants for leaderboard; `GSI1PK=USER#<userId>`, `GSI1SK=CHALLENGE#<id>` for user's challenges |
| `CommunityReport` | `REPORT#<reportId>` / `META` | `type: 'post'`, `postId`, `reporterId`, `reason`, `state` (`Open|Hidden|Dismissed|Restored`), `reviewedBy?`, `reviewedAt?`, `createdAt`, `version` | `GSI2PK=REPORT_STATUS#<state>`, `GSI2SK=REPORT#<createdAt>#<reportId>` for the moderation queue; sparse `GSI3PK=POST#<postId>`, `GSI3SK=REPORT#<createdAt>#<reportId>` to evaluate all reports for a post transactionally (restore only when no other active hidden report keeps the post hidden). |

### 3.7 Trust, disputes, admin, configuration, audit

| Entity | PK / SK | Attributes | Indexes |
| --- | --- | --- | --- |
| `TrustProjection` | `USER#<userId>` / `TRUST_PROJECTION` | `policyVersion`, `completed`, `onTimeReturns`, `returnCount`, `borrowerRatingAvg`, `borrowerReviews`, `lenderRatingAvg`, `lenderReviews`, `score` (nullable), `conditionRentalIds[]` or summary, `updatedAt`, `version` | Computed from server-validated rental events/reviews by stream consumer or on-demand projection job; never client-supplied. Query direct item. |
| `Review` | `RENTAL#<rentalId>` / `REVIEW#<role>` (`borrower` or `lender`) | `role`, `authorId`, `rating` 1..5 int, `text`, `createdAt` | Same rental collection; mutual publication rule: API returns/aggregates only when both exist and policy allows; trust projection checks both. Conditional create ensures once per role. |
| `Dispute` | `CASE#<caseId>` / `META` | `rentalId`, `reporterId`, `participantIds[]`, `category`, `description`, `holdsRental`, `status` (latest, denormalized), `previousRentalStatus?`, `evidenceKeys[]` (≤3), `createdAt`, `updatedAt`, `closedAt?`, `version` | `GSI2PK=CASE_STATUS#<status>`, `GSI2SK=CASE#<createdAt>#<caseId>` for the reviewer queue; participant lists use link items `USER#<userId>` / `CASE#<caseId>` (one per participant, written in the same transaction) and `RENTAL#<rentalId>` / `CASE#<caseId>` links for open-case checks. |
| `CaseEvent` | `CASE#<caseId>` / `EVENT#<at>#<eventId>` | `status`, `note` (8..1400), `actorId`, `actorKind` (`Participant|Reviewer|System`), `at`, `requestId` | Same case collection query chronological; immutable |
| `AdminConfig` | `CONFIG` / `RUNTIME` | `registrationOpen`, `rentalsOpen`, `featureFlags?`, `updatedBy`, `updatedAt`, `version` | Direct read; mutations via operator command + audit/transaction |
| `AuditEvent` | `AUDIT#<yyyy-mm>` / `EVENT#<at>#<eventId>` (or `AUDIT#<id>` / `META`) | `actorId`, `actorRoles[]`, `action`, `targetType`, `targetId`, `reason`, `requestId`, `before?`, `after?` (minimal references), `at` | Query by month partition for admin list; `GSI1PK=AUDIT_ACTOR#<actorId>`, `GSI1SK=AUDIT#<at>#<eventId>`; `GSI2PK=AUDIT_TARGET#<targetType>#<targetId>` if needed. Immutable; export to S3/CloudWatch for long-term retention; access operator/auditor. |

### 3.8 Analytics/rollups (optional, derived)

| Entity | PK / SK | Attributes | Notes |
| --- | --- | --- | --- |
| `AnalyticsDaily` | `ANALYTICS#<yyyy-mm-dd>` / `METRICS` | counts/amounts: requests, completed, fees, subs, posts, replies, gross, revenue components | Increment atomically per event or nightly job; admin overview queries range by SK; rebuildable from ledger/events. |
| `SearchSyncState` / outbox not required if Streams used. | — | — | — |

## 4. Access patterns

| # | Access pattern | Operation / key |
| --- | --- | --- |
| 1 | Get profile by Cognito `sub` | Get `USER#<sub>` / `PROFILE` |
| 2 | Look up email uniqueness / login mapping | Get `EMAIL#<email>` / `USER` (or `GSI2` on profile) |
| 3 | Update profile / privacy / notification prefs | Conditional UpdateItem on specific SK; optimistic `version` |
| 4 | Get single listing | Get `LISTING#<id>` / `META` |
| 5 | List listings owned by user (filter tab/status) | Query `GSI1PK=USER#<ownerId>`, `GSI1SK begins_with LISTING#`, filter parsed via projection/status attributes or client; server can add status prefix in SK if needed (e.g., `LISTING#<status>#<createdAt>` requires update/move on status change — avoid; filter in Lambda over paginated results or maintain separate status index) |
| 6 | List copies of a work | Query `GSI2PK=WORK#<workId>`, `GSI2SK begins_with LISTING#` |
| 7 | Check listing availability calendar | Query `PK=LISTING#<id>`, `SK BETWEEN LOCK#<from> AND LOCK#<to>` + Listing META blocked/paused/terms |
| 8 | Create a rental request | TransactWrite: Put `RENTAL#<id>/META` (cond not exists), Put `RENTAL#<id>/EVENT#...`, Put pending-request guard `LISTING#<id>` / `PENDING#<borrowerId>#<start>#<end>#<rentalId>` (cond not exists, TTL or explicit release on reject/cancel/accept) to prevent duplicate overlapping pending requests by the same borrower, and claim the idempotency record. Claiming and completing idempotency around the same transaction can use the in-progress/complete pattern in §5.4. |
| 9 | Accept rental & reserve dates atomically | Read listing terms/status; compute quote; TransactWrite: Update Rental `status=ACCEPTED` cond expected status/version; Put each `LISTING#<id>/LOCK#<date>` cond not exists (one per inclusive date, at most 61 for a 60-day rental); update `ListingRentalLink`; Put RentalEvent; Put Outbox. `CUSTODY` is created later at `verify`/handover. Conflict → transaction cancel, map to 409. |
| 10 | Get rental detail with events/conditions | Query `PK=RENTAL#<id>` returns META + EVENT# + CONDITION#/REVIEW# sorted; filter SK prefixes; check participant auth. Evidence keys presigned via S3. |
| 11 | List my rentals (borrower/lender, tab) | Query `GSI1PK=USER#<borrowerId>` for borrowing and `GSI2PK=USER#<lenderId>` for lending; filter tab/status in Lambda. For listing rental history and open-rental checks, query `LISTING#<id>` with `begins_with(SK, 'RENTAL#')` using `ListingRentalLink` items. |
| 12 | Check conflict for date range | Option A: query locks `PK=LISTING#<id>`, `SK BETWEEN LOCK#start AND LOCK#end`; authoritative check still enforced by conditional Put transaction. |
| 13 | Save payment order / confirm webhook | TransactWrite on `PAYMENT#<id>/META`, `RENTAL#<id>/META` guard status, ledger postings, Outbox, provider event idempotency item `IDEMPOTENCY#PROVIDER#<eventId>/RECORD` cond not exists, RentalEvent. |
| 14 | Get billing ledger by user/period | Query `PK=LEDGER#USER#<userId>`, `SK BETWEEN ENTRY#<from> AND ENTRY#<to>`; pending/held balances from active rentals/ledger projection. |
| 15 | Get lender earnings/pending settlements | Query lender settled rentals via `GSI2PK=USER#<lenderId>` with filter status `COMPLETED` and settlement exists, minus payout allocations (or query ledger account `LEDGER#LENDER#<userId>`). Better: ledger accounts: settled earnings credited to lender ledger at completion; payout allocations tracked on ledger/rental items. |
| 16 | Request payout | TransactWrite: Put `USER#<lenderId>/PAYOUT#...` (cond), create allocation items `PAYOUT#<payoutId>/SETTLEMENT#<rentalId>` (cond not exists for each rental), update each rental/ledger allocation marker (or use allocation item uniqueness with condition + offsetting query) and Outbox/Idempotency. Since DynamoDB transactions can't conditionally query, compute candidate unallocated settlement IDs from consistent read, then include conditional Put/Update for each with `attribute_not_exists(allocation)` / `allocatedPayoutId` condition; conflict triggers retry/fail. |
| 17 | Get thread messages / open thread | Query `PK=THREAD#<id>` sorted; check `Thread` participants/club membership; get member inbox via Query `USER#<userId>` `begins_with THREAD#` (sort by `lastMessageAt`) |
| 18 | Send message | Validate membership/block/mute; Put `Message` (with idempotency/clientMessageId conditional), update `Thread` lastMessagePreview/updatedAt, update each `ThreadMember` unread/last preview (transaction up to participant count; direct=2; club fan-out via stream), Outbox; publish WS via stream/outbox. |
| 19 | Get notifications | Query `USER#<userId>` `begins_with NOTICE#` sorted; preferences item |
| 20 | List community feed scope | Query main-table `FEED#GLOBAL`/`FEED#CLUB#<id>`/`FEED#AUTHOR#<id>` items via `PostFeedEntry`, or `GSI1PK=FEED#GLOBAL` for the canonical post item; merge scopes for following/my clubs; apply visibility filters. Larger scale uses precomputed timelines/search. |
| 21 | List club members / requests | Query `CLUB#<id>` `begins_with MEMBER#` / `REQUEST#`; user's clubs via `GSI1PK=USER#<userId>` `begins_with CLUB#` |
| 22 | List post comments | Query `POST#<postId>` `begins_with COMMENT#` |
| 23 | Check book request matching copy | Search listings by normalized work/title in search index/GSI; server applies `matchingCopies` rules. |
| 24 | Get dispute queue / rental cases | Query `GSI2PK=CASE_STATUS#<status>` for reviewers; participant cases via link items `USER#<userId>/CASE#<caseId>` or `GSI1`. Get case detail Query `CASE#<id>` for META+EVENT#; check access. |
| 25 | Admin overview/rows | Query analytics/ledger/GSI status projections; paginate/filter server-side; avoid scanning huge tables in UI requests. Admin list endpoints use status/createdAt GSIs or derived projections; large exports run through async jobs. |
| 26 | Write admin command + audit atomically | TransactWrite target item update (cond version/status) + `AUDIT#<month>/EVENT#...` put + Idempotency + Outbox for notifications; audit append-only. For commands not transactional with target (e.g., chat.review report update) still transact report + audit. |
| 27 | Idempotent mutation replay | Get `IDEMPOTENCY#<scope>#<key>` / `RECORD`; validate request hash; return stored response or conflict if in progress. |

## 5. Transactions, conditional writes, and concurrency

### 5.1 Standard transition transaction

All rental commands use a transaction shaped like:

1. **Update `RENTAL#<id>/META`** with `ConditionExpression: status = :expected AND version = :version` (or `attribute_not_exists` create) and `UpdateExpression` setting status, version + 1, attributes, updatedAt.
2. **Put `RENTAL#<id>/EVENT#<at>#<eventId>`** immutable.
3. **Put/Update/Delete relevant lock/custody items** under `LISTING#<id>` with conditions (`attribute_not_exists(PK)` for booking locks; release deletes guarded by `rentalId = :rentalId`).
4. **Put ledger/payment/refund/settlement items** where applicable (append-only, deterministic IDs to avoid duplicates).
5. **Put `OUTBOX#<eventId>`** (or rely on Streams) for notifications/search/projections.
6. **Put/Update `IDEMPOTENCY`** record (claim/complete strategy documented).
7. Optional: update denormalized counters (listing custody, `Rental.paymentSummary`) with conditions.

Transactions are all-or-nothing; `TransactionCanceledException` reason codes map to API errors (`ConditionalCheckFailed` on lock → `409 RESERVATION_CONFLICT`; on rental status → `409 INVALID_STATE_TRANSITION` or `VERSION_CONFLICT`). Transaction item limit (100) is safe for at most 61 inclusive daily locks plus metadata/event/outbox/idempotency items; if rental maximum days grows, switch to a range/reservation item or interval model. The current UI window is today..+60 days and wizard `maxDays` is at most 60, so the item count is bounded.

### 5.2 Booking overlap prevention

- Daily lock item per date in the inclusive rental range. The current implementation's `calculateRental` day count is `end - start` while its blocked-date loop runs `i <= days`, so a 3-day rental from D to D+3 marks four calendar dates (D through D+3) as unavailable. Lock creation/release must mirror this exact inclusive behavior unless the product intentionally changes it with tests and a documented migration.
- At `accept` (or transition to holding status): transactional Put of locks with `attribute_not_exists(PK)` fails if any date already held.
- `REQUESTED` does not lock dates for other borrowers; multiple borrowers may request the same dates. Only the listing owner can `accept`, and competing accepts race on the rental status condition plus lock-item conditions.
- Release: `reject` creates no date locks; `cancel` and `COMPLETED` delete locks in range guarded by `rentalId`; date locks are released at `RETURNED` because `RETURNED` is not a holding status in the current client rules and the physical copy is back. `CUSTODY` persists from `ACTIVE`/`OVERDUE`/`RETURN_REQUESTED` (and `DISPUTED` when returning to one of those states) until `RETURNED`, and `verify` requires no existing custody item. Past dates no longer block new requests, while an overdue copy still blocks future reservations through `CUSTODY`. Extension approval atomically adds locks for newly covered dates and updates the rental; a concurrent accept for the same dates fails its conditional lock put.
- `dispute` keeps locks and custody in place. `resolve` back to a holding previous status rechecks conflicts and restores guards atomically; to keep the hold consistent, locks remain while `DISPUTED` and are released explicitly only when resolution changes state to a non-holding status.

### 5.3 Money/ledger consistency

- Never compute balances by summing mutable rental fields alone; use append-only ledger postings as source of truth for balances/revenue. Denormalized summaries can be projections.
- Payment webhook processing: verify signature; claim provider event ID idempotency item conditionally; if already processed, return 200 idempotently; else transaction updates payment + rental (if `AWAITING_PAYMENT` and amount matches server order) + ledger postings + outbox + marks event processed. If payment arrives after cancellation/expiry, record orphan/needs-refund state and flag for ops.
- Refund: transaction creates refund ledger posting (negative cash) and conditionally updates rental/payment refund status; actual provider refund call is outside DynamoDB transaction → use outbox/saga pattern with `REFUND_PENDING` status/field and reconcile webhook; never double refund.
- Payout: request reserves unallocated settled amounts by conditional updates/allocations per rental; failure releases via reverse transaction; completion records ledger payout posting. No negative balance.
- Deposit liability: collect deposit into a dedicated liability ledger account; refund reduces liability; retained damage/late fees move from liability to appropriate revenue/lender compensation account per policy; platform revenue excludes deposit. Finance team must approve exact accounting treatment before production.
- Subscription charge: payment order + webhook transaction activates membership (end date) and records PlanCharge + ledger; renewal initiated by scheduler creates new payment order/charge when due (do not silently activate without payment unless sandbox). Cancel/resume flags guarded by version.

### 5.4 Other conditional invariants

- Listing edit/delete: condition `ownerId = :uid AND version = :v AND attribute_not_exists(openRentalId)` or `openRentalCount = 0`; keep `openRentalId`/custody maintained transactionally on accept/complete/cancel/reject/return. Pause/resume is allowed while a rental is open (matching the current UI, which locks edit/delete but still allows pause); pricing/terms edits are locked while open rentals exist. Streams update search visibility after pause/resume.
- Work dedupe: transactional create of `WorkLookup` + Work with condition not exists; on race fetch existing.
- Media claims: update `MediaObject.status/entityId` with condition `ownerId = caller AND (attribute_not_exists(entityId) OR entityId = :this)` when attaching to listing/dispute/chat; prevents reusing someone else's S3 key.
- Community counters: update `likeCount` with condition + reaction put in same transaction; unique reaction key prevents duplicate; comments count increments; stream can recompute for repair.
- Admin commands: transaction updates target + audit + idempotency; conditional on status/version (e.g., dispute status allowed transition, verification `Pending`→decision, config version).
- Idempotency race: two identical requests arrive concurrently; first claims `in_progress` conditionally, second reads in-progress and either waits/returns `409 IN_PROGRESS` with retry-after or performs same result; document timeout/TTL and allow retry with same key.

## 6. Conceptual relationship diagram

```mermaid
erDiagram
    USER_PROFILE ||--o{ LISTING : owns
    USER_PROFILE ||--o{ RENTAL : borrows
    USER_PROFILE ||--o{ RENTAL : lends
    WORK ||--o{ LISTING : "has physical copies"
    LISTING ||--o{ BOOKING_LOCK : "holds dates"
    LISTING ||--o{ RENTAL : "rented as"
    RENTAL ||--o{ RENTAL_EVENT : "has events"
    RENTAL ||--o{ PAYMENT : "paid by"
    RENTAL ||--o{ CONDITION_REPORT : "condition (before/after)"
    RENTAL ||--o{ REVIEW : "mutual reviews"
    RENTAL ||--o{ LEDGER_ENTRY : "produces postings"
    RENTAL ||--o{ DISPUTE : "may have cases"
    DISPUTE ||--o{ CASE_EVENT : "timeline"
    USER_PROFILE ||--o{ MEMBERSHIP : "has plan"
    USER_PROFILE ||--o{ PLAN_CHARGE : "subscription charges"
    USER_PROFILE ||--o{ LEDGER_ENTRY : "user ledger"
    USER_PROFILE ||--o{ PAYOUT : "requests"
    PAYOUT ||--o{ PAYOUT_ALLOCATION : "allocates settlements"
    RENTAL ||--o{ PAYOUT_ALLOCATION : "settlement allocated once"
    USER_PROFILE ||--o{ THREAD_MEMBER : "participates"
    THREAD ||--o{ THREAD_MEMBER : "has members"
    THREAD ||--o{ MESSAGE : "contains"
    THREAD ||--o{ CHAT_REPORT : "may be reported"
    USER_PROFILE ||--o{ NOTICE : "receives"
    USER_PROFILE ||--o{ PRIVACY_SETTINGS : "has"
    USER_PROFILE ||--o{ NOTIFICATION_PREFERENCE : "has"
    USER_PROFILE ||--o{ VERIFICATION_REQUEST : "submits"
    USER_PROFILE ||--o{ TRUST_PROJECTION : "projected from events"
    USER_PROFILE ||--o{ CLUB_MEMBERSHIP : "joins"
    CLUB ||--o{ CLUB_MEMBERSHIP : "has members"
    CLUB ||--o{ CLUB_JOIN_REQUEST : "receives requests"
    CLUB ||--o{ POST : "hosts (optional)"
    USER_PROFILE ||--o{ POST : "authors"
    POST ||--o{ POST_COMMENT : "has comments"
    POST ||--o{ LIKE : "receives"
    USER_PROFILE ||--o{ SAVE : "bookmarks"
    POST ||--o{ SAVE : "saved as"
    USER_PROFILE ||--o{ FOLLOW : "follows"
    CHALLENGE ||--o{ CHALLENGE_PARTICIPANT : "enrolls"
    USER_PROFILE ||--o{ CHALLENGE_PARTICIPANT : "participates"
    POST ||--o{ COMMUNITY_REPORT : "reported via"
    USER_PROFILE ||--o{ AUDIT_EVENT : "actor"
    WORK {
        string workId PK
        string title
        string author
        string isbn13
        string category
    }
    LISTING {
        string listingId PK
        string ownerId
        string workId
        int pricePaise
        int depositPaise
        int version
    }
    RENTAL {
        string rentalId PK
        string listingId
        string borrowerId
        string lenderId
        string status
        int version
    }
    PAYMENT {
        string paymentId PK
        string rentalId
        string status
        int amountPaise
    }
    LEDGER_ENTRY {
        string accountId PK
        string entryId SK
        int amountPaise
        string entryType
    }
    DISPUTE {
        string caseId PK
        string rentalId
        string reporterId
        string status
        int version
    }
    TRUST_PROJECTION {
        string userId PK
        string policyVersion
        int score
    }
```

## 7. Data lifecycle, retention, and privacy

- **Account deletion/data export:** production needs a privacy workflow across Cognito, DynamoDB, S3, search index, logs. Proposed soft-delete/anonymize keeping financial records as legally required; delete/expire private media and chat/report content per policy; not implemented.
- **Idempotency TTL:** 24h–7d depending on endpoint; keep payment provider event IDs longer if reconciliation needs them.
- **Notifications:** TTL after read/retention window; keep preferences.
- **Rental/ledger/audit:** long retention (financial/audit requirements to be confirmed); ledger and audit immutable; rental data retained for dispute/legal period; do not hard-delete evidence while open case exists.
- **S3 media:** lifecycle rules for abandoned pending uploads (e.g., 1 day), quarantine rejected, delete orphaned media; evidence/chat retention aligned with dispute/legal policy; encryption and access logs.
- **Analytics:** derived/rebuildable; avoid storing PII in analytics partitions.
- **Backups:** PITR 35 days (AWS default range) plus periodic backups exported/managed per policy; test restore procedure.

## 8. Local development seed strategy (proposed)

- Current seeded data (`marketInventory.ts`, `rentalScenarios.ts`, `communityState.ts`, `seedRealtime`) remains demo-only. For local backend development, create deterministic seed scripts that write explicit dev tenant data with clearly fake IDs (`demo-*`), never enable demo credentials in staging/prod.
- Use DynamoDB Local or a dev AWS stack with SAM; integration tests should create isolated temp tables or key prefixes and clean up. Do not run tests against prod tables.
- Seed accounts' passwords in Cognito dev pool via admin API in test setup only; never commit real credentials.

## 9. Open decisions before implementation

1. Single table with 2 vs 3 GSIs; whether listing-status tab filtering uses Lambda filters over paginated owner listings or maintained status index/link items.
2. Exact inclusive date semantics for locks (current `calculateRental` loop includes both start and end dates; align lock creation/release with product/tests).
3. Double-entry chart of accounts and revenue/liability recognition with finance/payment provider; provider selection (Razorpay/Stripe/etc. for India) affects payout/refund state fields.
4. Refund async states (`REFUND_PENDING`, `PAYOUT_PROCESSING`) vs current prototype synchronous `refund`/`completePayout`.
5. Search architecture trigger point for OpenSearch vs DynamoDB structured queries only.
6. Community feed fan-out strategy (query+merge vs precomputed timelines) and private-club/report visibility edge cases.
7. Retention/deletion policy and legal compliance for financial records, evidence, chat, and minors; this document is technical design, not legal advice.

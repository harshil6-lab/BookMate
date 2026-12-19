# Marketplace persistence

Phase 3.5 uses four on-demand DynamoDB tables with seven days of point-in-time recovery. CloudFormation retains the tables on deletion or replacement. Cognito `sub` is the user key. The database stores no passwords, access tokens, email addresses, or administrator roles.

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

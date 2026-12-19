# Marketplace persistence

Phase 3.5 uses four on-demand DynamoDB tables with seven days of point-in-time recovery. CloudFormation retains the tables on deletion or replacement. Cognito `sub` is the user key. The database stores no passwords, access tokens, email addresses, or administrator roles.

| Entity | Primary key | Secondary access |
| --- | --- | --- |
| Users | `id = sub` | Conditional initial creation and versioned profile updates |
| Books | `id = SHA-256(normalized edition metadata)` | `BookCatalog` for public editions and `ByIsbn` for exact ISBN lookup |
| Listings | `id = listing UUID` | `ByOwner` for all owner statuses, sparse `ByAvailability` for public copies, and sparse `ByCategory` for public copies by category |
| Wishlists | `ownerId = sub`, `listingId` | Query one reader’s saved copies |

Edition metadata includes title, authors, category, ISBN, edition, publisher, subtitle, description, language, year, pages, binding, and dimensions when supplied. A listing holds a snapshot of that metadata for display, plus its own condition, photos, location, rental terms, availability, and integer-paise amounts. Draft and unpublished edits stay in the listing. Publishing writes the edition and physical copy together. Previously published edition records remain searchable even after the last physical copy is removed. ISBN lookup can return multiple distinct metadata records for the same ISBN.

Listings move between private `draft` or `unavailable` and public `available`. The future rental service owns transitions into `reserved` or `rented`. Conditional updates and deletes require the current owner and version and fail if the copy is reserved, rented, or has a nonzero `activeRentals` count. The rental phase must maintain that count and listing state in the same transaction as reservation changes. Current simulated rentals exist only in the browser and also disable edits and deletion there.

Listing index projections contain keys only. Public reads recheck the base record with strongly consistent reads before returning details or signing images. An unpublished listing can temporarily occupy a GSI page slot while its index entry propagates, but its record is excluded from the response.

List APIs use DynamoDB Query and continuation cursors. Advance on a nonempty cursor even when a page has no matches. Category narrows the index partition. Status, exact city and maximum rate filter the returned public page. Book and listing creation order is indexed. Wishlist pages have stable listing-ID order. The browser uses the existing search and sort logic on up to the latest 500 fetched listings. Exact ISBN metadata lookup uses DynamoDB. Title and author suggestions search the latest 50 edition records. This phase has no full-text, fuzzy, geospatial, or global price index.

Photograph references are S3 keys. Read signatures are never stored in DynamoDB. The private versioned bucket expires staging uploads under `uploads/` after one day, expires noncurrent staging versions after one day, and cleans eligible staging delete markers. Validated images under `images/` are retained, including superseded or unreferenced objects. Application-level reclamation requires a reference-aware cleanup process.

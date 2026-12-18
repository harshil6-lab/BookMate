# SKILLS — BookMate Engineering Playbook

This playbook explains how to work safely in the BookMate repository and how to evolve the current client-side prototype toward the proposed AWS architecture. It combines observed codebase conventions with proposed implementation guidance. Anything marked **Proposed** or **Target** is not implemented yet.

## 1. Repository literacy and change workflow

1. Read the relevant docs before changing code: `README.md`, `AGENTS.md`, `DESIGN.md`, `ARCHITECTURE.md`, `API_CONTRACTS.md`, `DATABASE.md`, `IMPLEMENTATION_STATUS.md`, and `TASKS.md`.
2. Inspect the actual source files involved. The project is a Figma Make app; `src/App.tsx` is the composition root for routing, session state, domain state, and action handlers.
3. Identify whether a behavior is **real UI logic** or a **client-side simulation**. Almost every domain service in `src/` is a mock with explicit interface boundaries for a future backend.
4. Keep changes small and reviewable. Do not mix a design refactor, a domain-rule change, and a backend integration in one change unless the task requires it.
5. Preserve existing UI and behavior unless the task explicitly asks for a redesign. Follow `DESIGN.md` tokens and existing components before inventing new patterns.
6. Never install dependencies casually. The project deliberately has a small dependency set. Check whether an existing utility or platform API solves the problem first.
7. Never commit, push, or merge without explicit authorization. Leave unrelated files, especially untracked platform directories such as `.refact/`, untouched.
8. Run the relevant checks and report the exact commands and results. If a check could not run, state why. Never claim a test passed without seeing it run.

### Build and dev environment facts

- Runtime: React 19, React DOM 19 (resolved 19.2.4), TypeScript 5.9.3, Vite 8.1.7, Tailwind CSS v4 with `@tailwindcss/vite`.
- Formatting: `pnpm format` (`oxfmt`). There is no `lint`, `test`, or `typecheck` script yet.
- Dev server: Vite, default `PORT=8443`, host `0.0.0.0`, `strictPort: true`.
- Path alias: `@/*` → `./src/*` (the codebase mostly uses relative imports).
- Figma Make plugins in `vite.config.ts` inject site configuration from `.figma/make/site.json`, HMR helpers, and sourcemap behavior. Avoid editing the plugin block unless necessary.
- `.env*` is gitignored. Only safe client-visible variables belong in `VITE_*` variables; no AWS/Bedrock/payment secrets may ever be prefixed with `VITE_`.
- Tests under `tests/` are CommonJS `node:test` files. They require built `.js` modules from `process.env.RENTAL_TEST_BUILD`; there is currently no npm script that builds that directory. See §12.

## 2. React and TypeScript conventions

- Functional components only; export components as default exports where the existing file does so. Shared primitives may be named exports (`src/ui.tsx`, `src/publicUi.tsx`).
- Strict TypeScript is enabled (`strict`, `noFallthroughCasesInSwitch`, `isolatedModules`, `noEmit`). Avoid `any`; use discriminated unions and literal unions already defined in domain files.
- Strings containing apostrophes use double quotes or escaped apostrophes. JSX tags and braces must be balanced.
- Use Tailwind utility classes directly in JSX. Global element defaults and theme tokens live in `src/index.css` under `@theme` and `@layer base`.
- Use `lucide-react` icons with decorative icons marked `aria-hidden` where appropriate; icon-only buttons use `IconButton` from `src/ui.tsx`, which requires an accessible `label`.
- Keep route-link semantics: routes use hash URLs (`#/marketplace`). Use `routeHref`, `sectionHref`, and `withNext` from `src/publicUi.tsx` rather than raw string concatenation where possible.
- Avoid state libraries. The current app uses local React state plus pure domain functions and module-level mock stores. When adding state, prefer the smallest scope that works and keep pure calculations outside components.

## 3. State management patterns

### Existing patterns

- **Composition state:** `src/App.tsx` owns session, listings, rentals (`listings`, `rentals`, `finance`, `disputes`, `verification`, `admin` config/audit, `community`, `communications`, reader data, drafts, search, and dialog state). Actions are passed down as callbacks.
- **Module-level mock stores:** `src/catalog.ts` (`catalog`) and `src/authService.ts` hold mutable module state. This state is shared across components and resets on reload. Do not assume tests or reloads reset it automatically; some tests mutate `catalog` directly.
- **Pure reducers / transition functions:** preferred for domain rules:
  - `communityChange(state, actor, action)` in `src/communityState.ts` returns new state or the original state when an actor is not allowed.
  - `transition(rental, command, role, allRentals, today)` in `src/rentalLifecycle.ts` validates actor role and state, then returns a new immutable rental or throws.
  - `changePlan`, `requestPayout`, `completePayout` in `src/finance.ts` return new finance accounts or throw.
  - `fileCase`, `advanceCase` in `src/trustModel.ts` return new dispute records or throw.
- **External-store style mock realtime:** `src/realtime.ts` exposes `createMockRealtime` with `subscribe`, `getSnapshot`, `execute`; `App.tsx` integrates it with React's `useSyncExternalStore`.
- **Persistence:** Only the listing wizard draft persists to `localStorage` under `bookloop:list-wizard:v1:<email>`. Everything else (including uploaded images and profile photos as data URLs) is in-memory and resets on reload.
- **Query parameters:** Parsed from the hash route with `URLSearchParams`. Examples: `?next=`, `?category=`, `?q=`, `?tab=`, `?view=`, `?id=`, `?chat=`, `?case=`, `?rental=`, `?record=`, `?section=`, `?reset=success`.

### Proposed evolution

- Keep pure domain transition functions as the single source of truth for business rules, then call them from both the mock adapter and the future API server package.
- Replace module-level mock stores incrementally with service adapters that match the existing interfaces (`AuthService`, `CatalogService`, `TrustProfileService`, `AdminAuthorizationService`, `ConciergeService`, `GatewayTransport`).
- Do not spread fetch calls across UI components. Add a typed API client per domain with request/response types that align with `API_CONTRACTS.md`.
- For server state, introduce a query/cache layer only when needed; avoid adding a large dependency solely for one screen.

## 4. Service interfaces and adapter boundaries

Existing interfaces are deliberately shaped to allow backend adapters:

| Interface | File | Purpose / current implementation |
| --- | --- | --- |
| `AuthService` | `src/authService.ts` | Sign up/in/out, verify/reset challenges, profile save. Mock implementation uses in-memory accounts and 430 ms simulated delay; comment explicitly says a Cognito adapter can translate these flows later. |
| `CatalogService` | `src/catalog.ts` | `list`, `search`, `load(query, signal)`, `suggest`, `add`, `update`, `remove`. Mock implementation searches a seeded 27-item in-memory inventory and simulates 180 ms loading with `AbortController`. |
| `TrustProfileService` | `src/trustModel.ts` | Proposed read of versioned trust projection from server-validated events. Comment warns the client must never submit its own score. |
| `AdminAuthorizationService` | `src/adminModel.ts` | Proposed `getPrincipal` and `execute({command, reason, requestId})`; server resolves actor, authorizes per action, writes audit atomically. |
| `ConciergeService` / `BedrockConciergeTransport` | `src/conciergeService.ts` | Mock rules-based Concierge with streaming/abort/retry simulation; transport interface reserved for a Bedrock adapter. |
| `GatewayRequest` / `GatewayEvent` / `GatewayTransport` | `src/realtime.ts` | Reserved boundary for an API Gateway WebSocket adapter; current `createMockRealtime` simulates peers, receipts, typing, auto-replies. |
| `imageService` | `src/listingServices.ts` | Client-side file type/size validation and image resize/WebP data URL conversion. A server version should issue S3 presigned uploads. |

Rules for adapters:

- Keep UI-facing return shapes and error behavior as stable as possible when swapping a mock for a real adapter. If a contract must change, update `API_CONTRACTS.md` and the TypeScript types together.
- Every adapter method that mutates state must assume the backend is authoritative for role/ownership validation. Client checks are UX only.
- Keep mock and real implementations behind the same interface so the app can migrate screen by screen.
- Never silently fall back to a mock in production when a real call fails; surface an error state and retry path.

## 5. Money and finance rules

Money rules are implemented in `src/money.ts` and `src/finance.ts`.

### Core invariants

- Store and calculate money as **integer paise** (`Paise = number`). Convert rupee inputs at the boundary with `toPaise(rupees)`.
- `money(paise)` formats with `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })`. Note `inr` in `catalog.ts` is a separate round-rupee formatter for listing card prices.
- `rateAmount(paise, basisPoints) = Math.floor((paise * basisPoints + 5000) / 10000)` (half-up rounding to paise).
- Rates:
  - `freeRates`: `{ borrowerBps: 500, lenderBps: 1000 }` → 5% borrower fee, 10% lender commission.
  - `paidPlanRates`: `{ borrowerBps: 200, lenderBps: 500 }` → 2% borrower fee, 5% lender commission.
- Plans (`src/finance.ts`):
  - `free`: ₹0.
  - `reader` / Reader Plus: 4900 paise/month; applies 2% borrower fee when active (`hasPlan`).
  - `lender` / Lender Pro: 9900 paise/month; applies 5% lender commission when active.
  - An account may hold both plans simultaneously. `accountRates(borrowerAccount, lenderAccount, today)` combines the borrower's Reader Plus state and the lender's Lender Pro state independently. Never apply Reader Plus to the lender side or Lender Pro to the borrower side.
  - `hasPlan` is active while `membership.end > today` (the end date is excluded). Plan changes in `changePlan`:
    - `upgrade` (initial purchase or purchase after expiry) is allowed only when the plan is **not active** (no membership or `end <= today`); it charges one month from `today` to `nextMonth(today)`. It throws while a plan is active, even if `cancelling` is set.
    - `renew` requires an existing membership, and is rejected while the plan is active and `cancelling`. For an active non-cancelling plan it extends from `existing.end` to `nextMonth(existing.end)`; for an expired plan it starts from `today` to `nextMonth(today)`. It throws when no membership exists.
    - `cancel` / `resume` require an existing, active membership and toggle `cancelling` (`true` / `false`); toggling to the current value throws. The end date is unchanged.
    - `nextMonth(day)` moves to the same day in the next calendar month, clamped to that month's last day (for example Jan 31 → Feb 28), and the end date remains exclusive. Charges are simulated `SUB-…` records for 4900 or 9900 paise. See `tests/finance.test.cjs` for expected cases (tests not executed in the documentation pass).
- `rentalAmounts(daily, days, deposit, delivery, rates)` returns:
  - `rent = daily * days`
  - `fee = rateAmount(rent, borrowerBps)`
  - `commission = rateAmount(rent, lenderBps)`
  - `total = rent + fee + deposit + delivery`
  - `lenderEarnings = rent - commission`
  - `platformRevenue = fee + commission`
- **Deposits are refundable liabilities, not revenue.** Platform revenue is fee + commission only. Delivery is passed through to the lender in settlement. Discounts reduce platform revenue as recorded in the current code (`quote.fee + quote.commission - discount` in admin overview).
- Worked example (Free plan): ₹5/day × 14 days = ₹70.00 rent (7000 paise); borrower fee 5% = ₹3.50 (350 paise); deposit ₹200 (20000 paise); total ₹273.50 (27350 paise); lender commission 10% = ₹7.00 (700 paise); lender earnings ₹63.00 (6300 paise); platform revenue ₹10.50 (1050 paise). `total = deposit + lenderEarnings + platformRevenue`.
- Demo discount: `demoDiscount(rent) = rateAmount(rent, 1000)` (10% of rent), applied only in sandbox checkout via `discount` command. This is a prototype mechanic and should not be treated as a finalized business rule for production.
- `chargeItems(quote, discount)` produces immutable itemized lines: rental subtotal, borrower service fee, refundable deposit, optional delivery, optional negative discount. Payment snapshots keep these lines.
- `lenderSettlement(quote, refund) = quote.lenderEarnings + quote.delivery + quote.deposit - refund`. `depositRefund(deposit, damage, late) = max(0, deposit - damage - late)`.
- Ledger behavior (`src/finance.ts`):
  - Billing totals show cash activity by date range, but deposit held/refunded and payment pending are current balances and are not blanked by date filters.
  - Held deposits are not expenditure until retained (damage/late fee).
  - Subscription charges count toward subscription revenue when recorded.
  - Payouts allocate only settled rentals not yet allocated; requesting a payout reserves the settled balance once and completion does not change earnings.

### Proposed backend rules

- All payment, refund, payout, and subscription mutations must be authorized and computed server-side, with idempotency keys, immutable ledger entries, and provider webhooks.
- Never trust client-submitted quotes, fees, discounts, settlement amounts, trust scores, or membership rates. The server recomputes them from persisted listing terms, dates, plan state, and server config.
- Represent money as integer paise in the API and database. Use string serialization only if a language runtime risks precision loss.
- Keep deposit funds segregated as a liability account; platform revenue recognition must exclude deposits and unearned amounts.
- Store tax/payment-provider references; never store raw card data.

## 6. Rental lifecycle and booking rules

Authoritative current implementation: `src/rentalLifecycle.ts`, `src/listingDetails.ts`, `src/readerData.ts`, `src/rentalScenarios.ts`.

### States (`statuses`)

`REQUESTED`, `ACCEPTED`, `REJECTED`, `AWAITING_PAYMENT`, `PAID`, `READY_FOR_HANDOVER`, `ACTIVE`, `RETURN_REQUESTED`, `RETURNED`, `COMPLETED`, `CANCELLED`, `OVERDUE`, `DISPUTED`.

### Implemented transitions (client-side)

| From | Action / actor | To | Notes |
| --- | --- | --- | --- |
| — | `createRental` (borrower) | `REQUESTED` | Blocks self-borrow, invalid dates, delivery not offered, conflicts with holding rentals, and duplicate overlapping pending request by same borrower on same copy. Quote is recomputed and rates are locked from quote time. |
| `REQUESTED` | `accept` (lender) | `ACCEPTED` | Rechecks range conflicts and current book availability via `calculateRental`. |
| `REQUESTED` | `reject` with reason (lender) | `REJECTED` | Reason required. |
| `ACCEPTED` | `checkout` (borrower) | `AWAITING_PAYMENT` | Payment not yet taken. |
| `AWAITING_PAYMENT` | `discount` (borrower) | `AWAITING_PAYMENT` | Toggles 10% demo discount on rent. |
| `AWAITING_PAYMENT` | `pay` (borrower) | `PAID` on success; stays on failure | Simulated payment ref `SIM-…`, itemized snapshot, failure recorded with amount 0 and can be retried. Rechecks range and start date. |
| `PAID` / `READY_FOR_HANDOVER` | `schedule` (lender) | `READY_FOR_HANDOVER` | Date must be within rental period and >= today, time valid, place non-empty; regenerates six-digit handover code. |
| `PAID` / `READY_FOR_HANDOVER` | `condition.before` (lender) | unchanged | One before-handover condition report, only for those states. |
| `READY_FOR_HANDOVER` | `verify` (lender) with borrower code | `ACTIVE` | Code must match; date constraints; no other physical holder; clears code and stamps `handoffVerifiedAt`. |
| `ACTIVE` | `extend` (borrower) | `ACTIVE` | Requires extension allowed, later end within max days, no blocked dates, no conflict, not already having pending extension; stores pending extension and extra charge. |
| `ACTIVE` | `decideExtension` (lender) | `ACTIVE` | Decline clears; approve rechecks range/blocked dates, updates quote, adds extension payment snapshot, applies charge. |
| `ACTIVE` / `OVERDUE` | `return` (borrower) | `RETURN_REQUESTED` | Clears pending extension. |
| `ACTIVE` (past end) | `decorateOverdue(all, today)` | `OVERDUE` | Housekeeping moves active rentals past `quote.end` into `OVERDUE`. |
| `RETURN_REQUESTED` | `inspect` (lender) | `RETURNED` | Requires note and integer damage from 0 to deposit; computes late fee per overdue day (`terms.lateFee` rupees or daily rate); optionally records after-condition report. |
| `RETURNED` | `refund` (lender) | `RETURNED` | Records deposit refund = deposit − damage − late; once only. |
| `RETURNED` | `settle` (lender) | `COMPLETED` | Requires deposit refund recorded; computes `lenderSettlement`. |
| before handoff: `REQUESTED`, `ACCEPTED`, `AWAITING_PAYMENT`, `PAID`, `READY_FOR_HANDOVER` | `cancel` (borrower or lender) | `CANCELLED` | Requires reason; computes cancellation refund. If terms include a 24-hour rule and borrower cancels within 24 hours of scheduled handover (or start date when unscheduled), only deposit is refunded; lender cancellations fully refunded; otherwise full refund. |
| Eligible states except `REQUESTED`, `REJECTED`, `CANCELLED`, `DISPUTED`, `COMPLETED` | `dispute` (participant role) | `DISPUTED` | Requires reason >= 8 chars; stores previous status; holds rental and funds. |
| `DISPUTED` | `resolve` (demo mediator action, no role check in `transition`) | previous status | Rechecks conflicts if returning to holding state, then `decorateOverdue`; no funds are moved by the client resolution. |
| `COMPLETED` | `review` (borrower or lender) | `COMPLETED` | One review per role (1–5 integer rating + text). Trust score only uses mutually published reviews. |

Closed states: `REJECTED`, `CANCELLED`, `COMPLETED`.

### Availability and conflict rules (`src/listingDetails.ts`, `src/rentalLifecycle.ts`)

- `availabilityFor(book, today)` exposes today through today + 60 days; dates are blocked if outside that window, paused/on-loan, in `terms.blockedDates`, or in hardcoded sample restrictions for the `money` sample.
- `calculateRental(book, today, start, end, method, rates?)` validates valid range, end > start, integer days within `minDays`..`maxDays`, no blocked date in the inclusive range, computes delivery fee (flat fee from `book.terms.delivery.fee` when delivery is selected; the `money` sample falls back to ₹35, while other listings without delivery terms fall back to 0; pickup is 0), then `rentalAmounts`. The delivery fee is flat per rental, not per day.
- Holding statuses considered for reservation conflict: `ACCEPTED`, `AWAITING_PAYMENT`, `PAID`, `READY_FOR_HANDOVER`, `ACTIVE`, `OVERDUE`, `RETURN_REQUESTED`, `DISPUTED` (unless dispute previous status was `RETURNED`). In addition, an overdue physical copy blocks any new reservation for that copy.
- `reservationConflict(all, bookId, start, end, exceptId)` uses inclusive date overlap: `start <= other.end && end >= other.start`.
- Pending `REQUESTED` items do not hold the copy for other borrowers, but `createRental` blocks the same borrower's overlapping pending request and caps/handles conflict at `accept`. Multiple requests can exist; lender `accept` rechecks conflict.
- `listingHasOpenRental(id, rentals)` locks listing editing/deletion while any non-closed rental exists.
- `decorateOverdue` and `inCustody` control dashboard/listing states.

### Target backend rules

- The backend owns the state machine. Clients send commands (e.g., `accept`, `return`), never arbitrary status writes.
- Every command validates authenticated actor, participant role, current status, expected version, idempotency key, and all invariants in a DynamoDB transaction (see `DATABASE.md`).
- Reserve the physical copy atomically using day-level lock items when a rental moves to a holding status. Release locks atomically on reject, cancel, completion, or return release; keep custody flags for overdue copies.
- Persist every transition as an append-only event with timestamp, actor, request ID, and note. Derive notifications and projections from events/streams.
- Enforce date windows and blocked dates using the server's clock/timezone (document the business timezone, likely `Asia/Kolkata`).
- Payment success must be driven by a verified provider webhook or server-side payment confirmation, never a client `success: true` flag. The mock `pay` command should become two steps: create payment intent/order, then confirm via provider callback.
- Extension and cancellation rules must be recomputed from persisted terms; client-supplied amounts are ignored.
- Dispute resolution should be an authorized reviewer action with an audited timeline; resolving a dispute must not silently move money unless an explicit refund/settlement decision is recorded.

## 7. Forms, validation, and media handling

- Listing wizard (`src/ListingForm.tsx`): 7 steps with validation on Continue/submit; autosaves draft in localStorage under `bookloop:list-wizard:v1:<email>`. Validates required title/author, ISBN-10/13 checksum when entered, language/category/description, publication year 1000..next year, pages 1..20,000, condition grade + >=10 chars notes, whole-rupee rate 0(free) or 1..5000, values/deposit/late fee 0..100,000, rental duration 1..60 with min <= max, city/pickup, delivery area/fee, at least one continuous availability window of `minDays` within 60 days, and final terms confirmation.
- `buildListing` in `listingServices.ts` uses lenient fallbacks (`'Your book'`, `'Author not entered'`, `'Fiction'`, etc.) in some paths, and only stores a 13-digit ISBN as `isbn` (10-digit goes to `metadata.isbn10`). `bookFromDraft` in `catalog.ts` fabricates defaults (`binding: 'Paperback'`, `distance: 5`, `language/edition/condition: 'Not specified'`, empty genre/subject, etc.). For production, missing metadata must remain unknown/null; do not fabricate bibliographic facts or user-visible trust signals.
- Cover/metadata extraction in the wizard is simulated: it uses filename/hints, not OCR. No Textract call exists.
- Image upload UI validates JPG/PNG/WebP and size (<= 8 MB original), resizes to max ~1000 px, encodes WebP data URL at quality 0.8 (`imageService`), and restricts evidence to up to 3 images (regex for data URLs, max ~5 MB encoded). Production target: validate server-side, issue S3 presigned POST/PUT URLs, scan/limit content type and dimensions, strip EXIF, serve via CDN with signed access for evidence/chat images, and store only object keys in DynamoDB.
- Chat attachments and profile photos are also data URLs stored in memory; same production constraints apply.
- Never render unsanitized HTML from user content. Current React text rendering escapes strings; keep it that way.

## 8. 3D and inspection media

Three distinct implementations exist; do not conflate them:

1. **`CssBook` in `src/MarketBookCard.tsx`** — lightweight decorative CSS book cover used in cards, quick view, rental workspace, and Concierge.
2. **`InspectionViewer.tsx`** — interactive CSS 3D inspection experience: drag/pinch/keyboard rotation, zoom, reset, view presets, fullscreen, texture support, fallback handling, reduced-motion CSS. Use this for book-condition inspection when media exists.
3. **`BookModel.tsx`** — separate lazy-loaded Three.js/WebGL 360° book viewer opened from quick view ("Rotate in 3D"). It builds a box with a canvas-generated front cover from title/author/cover colors; it supports a rotation slider (−180..180) and WebGL fallback message, **not** zoom, fullscreen, reset, or uploaded photo textures. It ignores uploaded inspection photos. Do not claim the Three.js viewer uses uploaded textures unless that is implemented.

Guidance for future 3D work: keep lazy loading and fallbacks; respect reduced motion; avoid loading WebGL/Three.js on pages that only need a static cover; use `requestAnimationFrame` cleanup on unmount; compress textures; and ensure mobile touch behavior does not trap page scroll.

## 9. Routing, shell, and accessibility

- Hash routing in `src/App.tsx`: `getLocation() = window.location.hash.slice(1) || '/'`, `hashchange` listener, `navigate` sets `window.location.hash`. No react-router.
- Routes are declared in `src/routes.ts`; dynamic sections are matched manually in `App.tsx` and `CommunityHub.tsx`. `validNext` restricts auth redirect targets to known routes.
- Accessibility conventions in the existing code:
  - Main content receives focus on route change; anchor `/?section=` scrolls instead.
  - Unique page `h1` via `SectionHeading` / page headers; landmarks (`header`, `nav`, `main`, `aside`, `footer`) with `aria-label` where repeated.
  - Skip links exist in Admin and account shell (check every new layout).
  - Touch targets are generally `min-h-11` (44 px); keep at least 44×44 for controls.
  - Native `<dialog>`-style components via `Dialog`/`Confirmation` in `src/ui.tsx`; preserve focus handling, Escape/close, `aria-haspopup="dialog"` on triggers, and backdrop click behavior.
  - Icon buttons require labels. Status changes use `role="status"` where implemented. Charts have accessible data table fallbacks (`<details><summary>Chart data</summary>…`).
  - Focus-visible outline is global (2 px currentColor, 2 px offset). CSS collapses animations/transitions under `prefers-reduced-motion: reduce`.
  - Forms use labels, `required`, max/min lengths, inline error `ErrorState`, and `aria-describedby`/hints via `Field` helper in many places.
- Known gaps to test/fix: dialog focus trap/restore, route 404 handling (unknown paths fall through to a shell/home fallback), hash-route scroll/focus for all section changes, color contrast on arbitrary hex colors, keyboard behavior of custom 3D, ARIA live regions for async actions, and charts rely on visual color plus legend/table.

## 10. Realtime, community, trust, and Concierge patterns

- **Realtime mock** (`src/realtime.ts`): commands via `execute(actor, command)`, snapshot via `getSnapshot()`, subscribers via `subscribe()`. Threads are direct or club; access checks use current participants/membership; sending handles blocks, mutes, message trim to 1500 chars, image/book attachments, simulated delivery/read/typing/auto-reply timers, reports, notification preferences/read state, and unread counts. `isMockPeer` limits auto-replies to seeded peers. The mock uses `setTimeout`; always call `shutdown()` in tests/subscriptions when done.
- **Notifications** (`src/notificationModel.ts`): `rentalNotices` derives per-user notices from rental events (new request, payment recorded/declined, cancellation/deposit refunds, settlement, returns, overdue/due reminders) and `filterNotices` applies category disable, blocked/muted filters, priority, and read state. Some event text parsing is string-based (`note.includes(...)`), which is brittle and should become typed event metadata in the backend.
- **Community** (`src/communityState.ts`): seeded people/clubs/posts/follows/saves/challenges/reports. `communityChange` enforces moderator/owner host permissions; `postVisible` hides private club posts from non-members and moderated posts; `matchingCopies` matches physical listings by normalized title/author. Posts can tie to a listing/work; book requests are blocked when an available matching copy exists in the UI. Moderation is restricted to hardcoded `aanya` demo person.
- **Trust** (`src/trustModel.ts`): `trustSummary` computes completed count, on-time borrower returns, ratings only from mutual reviews, conditional score (minimum 3 completed rentals, timeliness 60%, rating 40%, null when insufficient/weightless), condition history, and verification. `conditionChecks`, `recordCondition`, `validateEvidence`, dispute categories/statuses, `fileCase`, `advanceCase`, `reviewerActions` define current rules. The client must never submit its own score; future backend computes a versioned projection from validated events.
- **Concierge** (`src/conciergeService.ts`): `ConciergeService` with `interpretPrompt`, `discoverBooks`, `suggestListingRate`, `suggestListingCopy`, and mock streaming service. Rules-based parsing covers topics, titles, novels/nearby/beginner/highlighting/lowCost/budget/duration/compare/city/follow-ups; statuses `matches | no-match | unavailable | needs-city | clarify`; returns at most 6 results; validates days 1..60; uses `calculateRental`; budget covers rent + fee excluding deposit; no invented substitutes and no undocumented highlighting claims; simulation adds 420 ms latency and 55 ms streamed chunks, optional failure/retry. Listing rate suggestion uses median of observed paid comps clamped ₹1..5000; copy suggestion is template-only from supplied facts. No Bedrock/network call exists. Future Bedrock use must keep these honesty constraints and ground output in retrieved catalog facts.

## 11. Security and privacy rules

Current prototype risks (verified from source):

- All auth and authorization are client-side. `demoOperator` and admin email gating are not security boundaries.
- Passwords are stored as unsalted SHA-256 digests in browser memory; challenge codes are 6-digit and shown in the demo UI; demo credentials exist in source.
- Suspended-account and registration gates are in-memory booleans.
- Admin role checks (`operator`, `moderator`, `finance`, `auditor`) only shape UI/actions in the browser.
- Data URLs for photos/evidence/chat attachments can exceed storage limits; localStorage data is not encrypted and can contain personal data.
- External Google Fonts import leaks visitor IP/browser metadata to a third party.
- No CSP, security headers, rate limiting, bot protection, audit immutability, input sanitization server-side, or idempotency.
- Community/realtime actor identity is passed from app state/URL; a real server must derive identity from verified tokens only.

Non-negotiable rules for new work:

1. Never place AWS keys, Bedrock credentials, payment secrets, private tokens, or service-role credentials in `VITE_*` variables or client code. Vite inlines `VITE_*` into the bundle.
2. Derive actor identity from the verified Cognito JWT (API Gateway authorizer / Lambda context); never accept `actor`, `role`, `fees`, `amount`, `success`, or `status` from the client for authorization or money decisions.
3. Validate every input server-side (schemas, bounds, enums, ownership, file type/size), return safe errors, and log correlation request IDs without sensitive payloads.
4. Use least-privilege IAM per Lambda; scope S3 prefixes by user/entity; block public access; encrypt at rest with KMS; keep evidence/chat media private via presigned URLs.
5. Make payment/refund/payout/subscription endpoints idempotent with `Idempotency-Key` persisted in DynamoDB; verify provider webhooks and signatures.
6. Do not log verification codes, tokens, raw evidence URLs, email bodies, or full personal data. Redact in CloudWatch.
7. Collect minimal data for verification/disputes; the prototype deliberately says verification is document-free mock, and evidence UI warns not to share IDs/faces/addresses/payment details. Production needs a privacy review before changing that.

## 12. Testing and verification

### Current state

- `tests/` contains 8 CommonJS files: `admin.test.cjs`, `communityState.test.cjs`, `concierge.test.cjs`, `finance.test.cjs`, `readerData.test.cjs`, `realtime.test.cjs`, `rentalLifecycle.test.cjs`, `trust.test.cjs`.
- They use `node:test` and `node:assert/strict`, and import compiled modules from `process.env.RENTAL_TEST_BUILD` (for example `require(join(process.env.RENTAL_TEST_BUILD, 'finance.js'))`).
- `package.json` has no `test` script and no dependency/tool config that compiles `src/` to that directory. No compiled output was present during the documentation pass. Therefore the tests are not currently runnable from a clean checkout as-is.
- During the documentation-only pass, dependencies were not installed and no build/test/typecheck command was run. Do not describe the test suite as passing until it is wired and executed.

### Target testing strategy

- Add scripts such as `typecheck` (`tsc --noEmit`), `test` (build/test runner for `src/` modules or Vitest/tsx), and `build` in CI. Prefer the smallest tool addition that makes tests runnable in Node.
- Unit test pure domain rules first: `money`, `rentalLifecycle`, `listingDetails`, `finance`, `readerData`, `trustModel`, `adminModel`, `communityState`, `conciergeService`, `notificationModel`, `realtime`.
- Add component/integration tests for critical flows: listing wizard validation, rental command UI, checkout failure/retry, dispute evidence limits, admin guard behavior, reduced-motion/accessibility smoke checks.
- For the backend, test with local DynamoDB (or DynamoDB Local) transactional reservation tests covering concurrent accepts/overlaps, idempotent payments/webhooks, refund/settlement math, authorization denials, and audit log writes.
- Keep test data deterministic: inject dates/clocks rather than relying on `new Date()` where possible. Existing tests seed dates with today's date; be careful with DST/timezones (code uses local date constructors and ISO strings; production should use explicit business timezone).
- Test accessibility: keyboard-only navigation, focus restore from dialogs, screen-reader names, contrast, reduced motion, form errors.

## 13. Proposed AWS implementation guidance

See `ARCHITECTURE.md` and `DATABASE.md` for the full design. Practical rules for implementing it:

- **Amplify Hosting** for the static Vite SPA/SSR if adopted; configure SPA fallback, headers, and environment variables without secrets.
- **Cognito User Pools** for auth (email verification, password reset, groups/roles or custom claims for admin roles). Use the hosted/managed flows or Amplify Auth client; never handle raw passwords in application Lambdas.
- **API Gateway HTTP API** for REST domains with Cognito JWT authorizer (or Lambda authorizer for richer checks), request validation, throttling, and CORS scoped to allowed origins.
- **API Gateway WebSocket API** for chat/presence/notifications; authenticate `$connect` with token, track connection IDs in DynamoDB/TTL, route messages through Lambda, and fan out via `ApiGatewayManagementApi`. Do not trust sender IDs in message payloads.
- **Lambda** handlers per bounded context; keep handlers thin (validate → authorize → transaction → event) and share domain logic as a package with tests. Configure reserved/provisioned concurrency only when justified; set timeouts and memory deliberately; structured JSON logs with request IDs.
- **DynamoDB** single-table design with GSIs, conditional writes, transactions, TTL for idempotency/ephemeral data, and Streams for projections/notifications/search indexing. Avoid scans in request paths.
- **S3** for listing images, evidence, avatars, chat attachments; private buckets, presigned URLs, lifecycle policies, object ownership, KMS, malware scanning hook (GuardDuty Malware Protection for S3 or similar if approved), no direct public ACLs.
- **Bedrock** for Concierge: server-side only, grounded prompts with retrieved catalog data, guardrails, no PII in prompts, output validation/filtering, fallback when unavailable. Keep listing rate/copy suggestions deterministic/template-based where possible to avoid fabricated facts.
- **Textract** optional: only for user-uploaded cover/ISBN OCR with explicit consent and retention limits; never present extracted data as verified without user confirmation. Current app does not call it.
- **EventBridge Scheduler** for time-based jobs: rental due/overdue reminders, membership renewal/cancellation expiry, reminder emails, stale request expiry, payout batch triggers. Scheduler invokes a Lambda that processes idempotently in batches.
- **SNS** (and SES where email is needed) for notification fan-out (push/email/SMS as approved); store preferences and dedupe notification sends. Do not put PII in SNS message bodies if avoidable; use IDs and fetch content securely.
- **CloudWatch** logs, metrics, alarms, dashboards, X-Ray tracing optionally; alert on payment webhook failures, dispute SLA, 5xx, throttles, DLQ depth, abnormal auth failures.
- **AWS SAM** (or CDK/Terraform if team standard) for infrastructure as code, per-environment stacks (`dev`, staging, prod), secrets in SSM/Secrets Manager, IAM least privilege, WAF/rate limits for public APIs, backups/PITR on DynamoDB, S3 versioning.
- Add an outbox/event pattern or DynamoDB Streams for reliable side effects; do not perform external payment/email calls inside a DynamoDB transaction.

## 14. Git, review, and agent behavior

- Branch naming observed: `harshil/frontend`, `harshil/project-documentation`; use descriptive branches.
- Commit messages: imperative, scoped (e.g., `feat: ...`, `docs: ...`, `fix: ...`). Do not commit unless asked.
- Do not rewrite history, force-push, amend others' commits, or merge without explicit approval.
- Keep diffs focused. Do not reformat entire files with `oxfmt` unless the change requires it; avoid noisy unrelated churn.
- Preserve existing user work and untracked directories (`.refact/` exists and is platform-managed; leave it alone).
- When you discover a mismatch between docs and code, update the docs only if that is in scope; otherwise report it. Do not silently "fix" product decisions (for example BookMate vs BookLoop naming or pricing) without approval.

## 15. Quick checklist before finishing a task

- [ ] Read the relevant docs and source; identified mock vs real behavior.
- [ ] Kept UI consistent with `DESIGN.md` and reused existing primitives.
- [ ] Kept domain rules in pure functions/adapters, not duplicated in components.
- [ ] Kept money as integer paise; deposits excluded from revenue; server authority noted for backend work.
- [ ] Protected secrets and PII; no sensitive data in `VITE_*`, logs, or test fixtures.
- [ ] Added/updated tests where runnable; ran typecheck/build/tests actually available.
- [ ] Updated relevant docs (`IMPLEMENTATION_STATUS.md`, `API_CONTRACTS.md`, `DATABASE.md`, `TASKS.md`, etc.) if behavior or scope changed.
- [ ] Reported exact verification commands/results and any limitations; did not claim unrun checks passed.
- [ ] Did not commit/push/merge without explicit authorization.

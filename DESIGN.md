# DESIGN — BookMate Design System and Screen Inventory

This document records the **actual implemented UI** in `src/`, not an aspirational redesign. Where the proposed product direction differs, it is labeled clearly. All colors are copied from `src/index.css` or utility classes in source.

## Brand and naming

| Item | Current implementation | Product direction / note |
| --- | --- | --- |
| Product name | **BookMate** in user-facing copy and current demo data | The Phase 6.1 name is ready for the next approved release |
| Wordmark | BookMate in outlined Playfair Display beside the custom open-book mark | Forest green, warm paper and muted-gold accents |
| Tagline | “Knowledge never stops circulating.” (`index.html` title and landing) | BookMate title and landing |
| Demo accounts | Three separate Cognito accounts planned for live acceptance | Historical local fixtures keep their existing identifiers |
| `index.html` | `lang="en-IN"`, theme-color `#f8f5ed`, title `BookMate — Knowledge never stops circulating.` | The title changes when the updated frontend is released |

The open-book mark uses two facing pages, a clear center seam and a muted-gold binding. The horizontal lockup uses a 234 × 48 viewBox, with the mark and lettering optically aligned at the center. In the interface, `BrandLogo` displays the wordmark at 32 px high. The authentication panel and mobile admin header use the standalone mark at their existing icon sizes. Keep surrounding link labels for assistive technology when using a decorative logo. [Playfair Display source and license](https://github.com/google/fonts/tree/main/ofl/playfairdisplay)

| Asset | Use |
| --- | --- |
| [Horizontal logo](public/brand/bookmate.svg) and [dark-surface logo](public/brand/bookmate-dark.svg) | Navigation, footer and admin identity |
| [Standalone mark](public/brand/bookmate-mark.svg) and [dark-surface mark](public/brand/bookmate-mark-dark.svg) | Compact surfaces |
| [Monochrome logo](public/brand/bookmate-mono.svg) | Single-ink reproduction |
| [Favicon SVG](public/favicon.svg), [ICO](public/favicon.ico) and [32 px PNG](public/favicon-32x32.png) | Browser tabs and compatibility fallback |
| [Apple touch icon](public/apple-touch-icon.png), [192 px icon](public/icon-192.png) and [512 px icon](public/icon-512.png) | Home-screen and app shortcuts via [manifest](public/site.webmanifest) |
| [Open Graph image](public/brand/bookmate-social.png) | 1200 × 630 share image for the approved CloudFront frontend |

The favicon removes the page lines and retains the page silhouette and binding for legibility at 16 px. Existing draft storage keys, trust policy identifiers, historical fixture identifiers, Cognito configuration, AWS resources and persisted records are retained.

## Design direction (implemented)

The interface is an editorial, bookish marketplace: warm ivory paper background, deep forest green primary surfaces, muted gold accents, dark ink text, generous serif display headings, and compact sans-serif body copy. It favors book-cover cards, paper-like bordered panels, small caps/eyebrow labels, and gentle hover lifts over heavy shadows.

## Design tokens

### Color tokens (`src/index.css` `@theme`)

| Token | Hex | Tailwind usage | Primary role |
| --- | --- | --- | --- |
| `--color-paper` | `#f8f5ed` | `bg-paper`, `text-paper` | Page background, light text on forest |
| `--color-forest` | `#173f35` | `bg-forest`, `text-forest`, `border-forest` | Primary brand surface, headings, primary buttons, focus accents |
| `--color-ink` | `#1c2522` | `text-ink` | Main body text on light surfaces |
| `--color-gold` | `#c49b55` | `text-gold`, `bg-gold`, `border-gold` | Eyebrow accents, editorial highlights, CTA accent on forest |
| `--color-muted` | `#555c54` | `text-muted` | Secondary body copy, metadata, placeholders |
| `--color-rule` | `#e2dcd0` | `border-rule`, `divide-rule` | Hairline borders and dividers |
| `--color-mosswash` | `#eaf0e8` | `bg-mosswash` | Soft green tint for badges, icon tiles, selected states, active nav |

### Additional hardcoded / arbitrary colors in use

These are not consolidated into theme tokens. They are listed so future cleanup can replace them deliberately rather than accidentally shifting visuals.

| Hex / utility | Where observed (examples) |
| --- | --- |
| `#fffdf8`, `#fcfaf5` | Cards, community panels, admin header, workspace sidebar (`bg-[#fffdf8]`, `bg-[#fcfaf5]`) |
| `#245548` | Primary button hover (`hover:bg-[#245548]`) |
| `#e5eee3`, `#eaf0e8` | Soft green surfaces |
| `#eee7d9`, `#e9e1d0`, `#ebe4d6`, `#ebe0ce` | Muted warm borders/surfaces |
| `#f0d39f`, `#dfc48c`, `#e2c992`, `#e2c78f`, `#d8b779`, `#d8b67d`, `#ae8243`, `#9b6b27`, `#f0d7a6` | Gold/tan illustration, admin accents, chart secondary, impact bars |
| `#91672c`, `#624318`, `#785522`, `#765220`, `#6e4c20`, `#694620`, `#694d24`, `#684719`, `#63421a`, `#733d2e`, `#713929`, `#813d30`, `#873f32`, `#74342a`, `#6e3526` | Dark gold/brown text and destructive button/error tones |
| `#f9e9e2`, `#fbede7`, `#f6ead9`, `#f7e9d9`, `#f5ead2`, `#fbf4e5`, `#f2ebd9`, `#f8efdc`, `#f7efdc`, `#f8f4e9`, `#f1e1c3`, `#f5ecda` | Warning/error/soft gold surfaces |
| `#c6a97a`, `#eedcb5`, `#ebce93`, `#e8c995`, `#e0c18b`, `#dfd2b6`, `#e5e8dd`, `#d6b783` | Borders, hover golds, decorative fills |
| `#d6b6a7`, `#6e3526` | Error state border/background/text combinations |
| `#273d33` / `#274c40` / seed cover palettes | Generated book cover tints/inks (data, not UI tokens) |

**Cleanup proposal (not implemented):** define semantic tokens for `surface`, `surface-strong`, `border-strong`, `warning`, `danger`, `gold-ink`, `gold-surface`, `gold-border`, and `primary-hover`; migrate arbitrary values progressively with visual regression checks. Do not bulk-replace without screenshots/tests.

### Typography

- Font loading: Google Fonts `@import` in `src/index.css` for **Inter** (400, 500, 600, 700) and **Playfair Display** (500, 600, 700, italic 500, 600). External network request; see security/privacy notes.
- `--font-sans: 'Inter', sans-serif` → `font-sans`; default `body` text.
- `--font-editorial: 'Playfair Display', Georgia, serif` → `font-editorial`; used for display headlines, panel titles, numeric metrics, editorial hero copy.
- Common scale (Tailwind utilities observed):
  - Display/hero headings: `font-editorial`, responsive `clamp()` sizes such as `text-[clamp(2.1rem,4.5vw,3.65rem)]`, `text-[clamp(2.35rem,4.2vw,4.05rem)]`, or `text-4xl sm:text-5xl`; tight leading (`leading-[.99]` to `leading-tight`) and tracking (`tracking-tight`, `tracking-[-.045em]`).
  - Section/panel headings: `font-editorial text-2xl leading-tight font-semibold text-forest`; admin title `text-xl sm:text-2xl`.
  - Metric values: `font-editorial text-3xl leading-tight font-semibold text-forest` (sometimes `text-2xl` in admin cards).
  - Body: `text-sm leading-relaxed` (14 px) with `text-base` (16 px) for hero/supporting paragraphs; common `description = 'text-sm leading-relaxed text-muted'`.
  - Eyebrow/labels: `text-xs font-bold uppercase tracking-[.13em]`–`[.19em]`, often forest, gold, or brown accents.
  - Buttons/links/forms: `text-sm font-semibold`; badges `text-xs font-semibold` (pills) or `text-xs` in compact table badges.
- System fallbacks are sans-serif and Georgia. No local font files are bundled.

### Spacing, layout, radius, elevation, motion

- Page container: `pageWidth` in `src/publicUi.tsx` is `max-w-[1424px] px-5 sm:px-8 xl:px-14`. Admin main uses `max-w-[1510px] p-4 sm:p-6 xl:p-8`.
- Common gaps: `gap-2` (8 px), `gap-3` (12 px), `gap-4` (16 px), `gap-5` (20 px); stack spacing `space-y-4`/`space-y-5`.
- Responsive breakpoints: Tailwind defaults (`sm` 640, `md` 768, `lg` 1024, `xl` 1280) plus custom `min-[400px]`, `min-[420px]`, `min-[440px]`, `min-[1120px]` breakpoints for header and grids.
- Radii:
  - Cards/panels: `rounded-xl` (common card), `rounded-2xl` (admin boxes, Concierge panels), `rounded-lg` (fields, small panels, workspace sidebar, nav items), `rounded-md` (buttons, action links, inputs), `rounded-full` (pills, avatars, progress bars).
  - Book covers use colored `tint`/`cover` data fields with CSS art and optional images.
- Borders/shadows: mostly 1 px `border-rule` with flat surfaces; hover `hover:border-forest/45`, `hover:border-forest/55`, `hover:shadow-md` on marketplace cards; no large drop shadows. Focus uses outline, not shadow.
- Backdrop/overlays: native `<dialog>` with `bg-ink/45` (approx. 45% ink overlay), centered dialog `max-w-[590px]` or right drawer `max-w-[380px]`.
- Motion: skeletons use `motion-safe:animate-pulse`; transitions generally subtle (`transition-shadow`, CSS 3D transforms in `InspectionViewer`); global `prefers-reduced-motion` rule collapses animation/transition durations to `0.01ms` and sets `scroll-behavior: auto`.
- Touch sizing: controls target `min-h-11` (44 px), icon buttons typically `size-11` or `min-h-11 min-w-11`; header heights around `min-h-[73px]`.

## Component inventory (actual)

| Primitive / pattern | Location | Notes |
| --- | --- | --- |
| `Action`, `ActionLink`, `Field`, `SectionHeading`, `routeHref`, `sectionHref`, `withNext`, `pageWidth` | `src/publicUi.tsx` | Buttons/links with `primary` (forest fill/white text, hover `#245548`), `secondary` (outline forest/35), `quiet` (text), `text` variants; inputs `min-h-11 rounded-md border-rule bg-white px-3 text-sm`; error border `red-700`; labels `text-sm font-semibold text-forest`. |
| `Badge`, `Empty`, `Skeleton`, `ErrorState`, `Dialog`, `Confirmation`, `Pagination`, `DataTable`, `IconButton`, `CoverFallback` | `src/ui.tsx` | Shared primitives. `Dialog` uses native dialog, optional `drawer`; `Confirmation` for destructive confirmations; `ErrorState` with optional retry; `Skeleton` label; `DataTable` responsive table with caption. |
| `MarketBookCard`, `CssBook` | `src/MarketBookCard.tsx` | Grid/list/compact modes, distance, promoted marker, saved/shelf quick actions, lightweight decorative 3D CSS book. |
| `InspectionViewer`, `DetailPhoto` | `src/InspectionViewer.tsx` | CSS 3D inspection with drag/pinch/keyboard/zoom/reset/presets/fullscreen, texture/photo support, fallback, reduced motion. |
| `BookModel` | `src/BookModel.tsx` | Lazy Three.js 360° box book in quick view; slider rotation; canvas title/author cover; WebGL fallback. No zoom/fullscreen/reset or uploaded textures. |
| Reader workspace primitives: `Panel`, `FilterLinks`, `surface`, `description`, `sectionHeading` | `src/ReaderDashboard.tsx` | Shared account surface patterns. |
| `EvidencePicker`, `ConditionSnapshot`, `ConditionForm`, `SafetySettings`, `SafetyHeader`, `DisputeCenter` | `src/TrustWorkspace.tsx` | Condition checklists, evidence photos, safety preferences, dispute timeline UI. |
| `ChartCard`, `Trend`, `Status`, `AdminAccess`, `AdminNavigation`, `Management` | `src/AdminWorkspace.tsx` | Custom accessible charts with data-table fallback; role-filtered nav; record detail drawer; confirmation dialog requiring reason. |
| `ReaderAvatar`, `Header`, `Footer`, `Workspace`, `RoutePreview`, `BookCard`/`BookGrid` | `src/App.tsx` | Shell and nav; footer sections; account workspace layout. |
| Community cards/composers/portraits | `src/CommunityPosts.tsx`, `CommunitySpaces.tsx`, `CommunityHub.tsx` | Post cards, composer dialog, image field, club/reader pages, challenges, moderation. |
| Finance tables/cards | `src/FinanceWorkspace.tsx` | Billing/earnings/membership cards, plan comparison, payment tables, payout simulation, fee example. |
| Messaging, NotificationCenter | `src/Messaging.tsx`, `src/NotificationCenter.tsx` | Chat threads, receipts/typing/presence, reports, attachments, category preferences. |
| Concierge | `src/Concierge.tsx` | Chat-style assistant, prompts, compare table, preferences, streaming/retry states. |

### Shared state patterns in UI

- Empty, loading/skeleton, error, busy/pending, success/toast/status (`role="status"`), disabled, and reduced-motion states exist across screens.
- Sandbox/demo banners are written into copy on finance, admin, community, trust, messaging, and dashboard surfaces; preserve honesty when replacing mocks with backend calls.
- Focus visible is globally defined; main content is focused after route changes; dialogs use native `<dialog>`; charts provide `<details>` data tables.

## Route and screen inventory (actual)

Routing is custom hash routing (`#/...`) in `src/App.tsx`. Unknown paths show the public shell with a “planned” or fallback state; there is no server-side route manifest.

### Public routes

| Route | Query params | Screen / behavior |
| --- | --- | --- |
| `#/` | `section` (anchor scroll, e.g. `how-it-works`, `membership`, `faq`) | Landing page: hero, editorial photos, featured books, club section, how-it-works, membership, FAQ, CTA. Opens quick-view book dialog; hero can open 3D model. |
| `#/marketplace` | `q`, `category` (one of catalog categories excluding/including `All books`) | Marketplace with search suggestions/recent searches, filters, sorting (relevance/price/popularity/rating/distance/recent), grid/list toggle, pagination, recommended/recently viewed/promoted listings, quick view. Unsaved auth state is handled per action. |
| `#/community` and nested paths | `q` for search/challenges | Community hub; see nested route list below. |
| `#/concierge` | — | AI Concierge simulation; history per reader; preference controls (budget/days/city); compare table; 3D quick preview; retry/interruption. |
| `#/books/:id` | — | Book detail: cover/gallery, inspection media (CSS 3D / photos), availability calendar (today..+60 days), metadata facts (`Not provided` when unknown), physical condition, lender terms, quote calculation/rental request, lender panel, similar/budget books, share/report, save, discussion link. Requires auth for request flow; handles missing listing. |
| `#/admin` and `#/admin/:page` | `record` (open detail drawer for record id) | Admin access gate then Admin workspace (client-side demo). Pages: `overview` (default), `users`, `listings`, `rentals`, `payments`, `settlements`, `memberships`, `communities`, `reports`, `disputes`, `verification`, `configuration`, `audit`. Path helper `adminPath(page)` returns `/admin` for overview. |

### Auth routes (`authPaths` in `src/AuthPages.tsx`)

| Route | Query params | Screen |
| --- | --- | --- |
| `#/signin` | `next` | Cognito sign-in and redirect to the requested supported route or `/account`. |
| `#/signup` | `next` | Create account; email/password validation; moves to verification flow. |
| `#/verify-email` | `next` | Enter the six-digit Cognito email code, with a resend action. |
| `#/forgot-password` | `next` | Request an account recovery code and show delivery guidance. |
| `#/reset-password` | `reset=success` | Enter six-digit code + new password; success indicator. |
| `#/onboarding` | `next` | Reader profile: name, photo upload (data URL), city, institution, interests, categories; saves profile; can edit from settings. |

Authentication uses Cognito while keeping the existing form components and layout. Codes arrive by email and the UI shows loading, delivery guidance, and errors. The administration workspace requires the Cognito Admin role and operates on sandbox data.

### Account workspace routes

Account routes are in `accountRoutes` (`src/routes.ts`). Reader workspaces require a Cognito session and a local profile. Membership pricing has a public view.

| Route | Query params | Screen / behavior |
| --- | --- | --- |
| `#/account` | — | Reader dashboard: welcome header, active/upcoming/lent/earnings metrics, return deadlines, pending requests, activity feed, notifications preview, books lent, quick actions, recommendations (Reader Plus pick note), sandbox notice. Redirects/guards to auth if profile incomplete. |
| `#/account/rentals` | `id`, `view` (`lender` or default `borrower`), `tab` (`All`, `Active`, `Upcoming`, `Completed`, `Cancelled`, `Overdue`) | Rental workspace: list/detail and lifecycle actions (accept/reject/checkout/discount/pay/schedule/condition/handover OTP+QR/extend/return/inspect/refund/settle/cancel/dispute/resolve/review), downloadable text documents, message lender/borrower, role switch demo capability. |
| `#/account/listings` | `tab` (`Published`, `Rented`, `Reserved`, `Unavailable`, `Draft`) | Listing management: status counts, search/sort, analytics modal, edit modal, pause/resume, delete confirmation, promote/unpromote (Lender Pro), bulk listing dialog (Lender Pro), draft resume/discard; locked editing/deletion when open rental exists. |
| `#/account/bookshelf` | `tab` (`Currently reading`, `Completed books`, `Want to read`, `Wishlist`, `Owned books`) | Bookshelf: annual reading goal, reading entries/progress, wishlist from marketplace, Track on bookshelf, Reader Plus reading analytics, and owned copies from listings. |
| `#/account/impact` | — | Personal impact: completed reuse cycles, unique books circulated, estimated purchase costs avoided (with explanation that it is not verified savings), community participation, 3/6-month bar chart. |
| `#/account/billing` | `tab` | Billing ledger: sandbox charges/refunds/subscriptions, date filters, invoices/receipts (mock downloadable docs), held deposit display. |
| `#/account/earnings` | — | Earnings: simulated settlements, available balance, payout request/complete simulation, settlement line items. |
| `#/account/membership` | — | Membership: Free/Reader Plus/Lender Pro comparison, worked fee example, plan upgrade/renew/cancel/resume sandbox flows, signed-out view still shows plans. |
| `#/account/notifications` | — | Notification center: categories, unread/read, preferences, watched copies/availability alerts, links to rentals/messages/books. |
| `#/account/messages` | `chat` or `id` (selected thread), query passed to Messaging | Messaging: direct/club threads, simulated realtime receipts/typing/presence, message send/attachments/book refs, mute/block, report user/message, start chat choices from rentals/community; chat reports panel. |
| `#/account/trust` | — | Trust profile: score/explanation, verification request (mock), completed rentals, on-time returns, ratings, return/condition history, community reputation, reporting tools, safety settings (messaging privacy, blocked readers). |
| `#/account/disputes` | `case`, `rental` | Dispute center: file case against eligible rental, case list/filter, case detail/timeline/evidence, participant response, demo reviewer controls. |
| `#/account/settings` | — | Account summary/edit profile link, safety settings (privacy/blocked). |
| `#/account/list-a-book` | — | 7-step listing wizard (requires verified profile): book basics, metadata/ISBN, physical condition, photos & 3D inspection order, pricing/deposit, availability/terms/delivery, review/publish. Draft autosave. |

### Community routes (`#/community/...` in `src/CommunityHub.tsx`)

| Route | Query params | Screen / behavior |
| --- | --- | --- |
| `#/community` | — | Feed with For you / Following / My clubs when signed in, composer, rail highlights. |
| `#/community/discover` | — | Directory of communities/readers. |
| `#/community/campuses` | — | Campus community filter. |
| `#/community/clubs` | — | Reading clubs directory with Public/Private/Joined filters and Start a club. |
| `#/community/club/:id` | — | Club page: details, private gating for non-members, join request/approval state, members, events, posts, compose. |
| `#/community/reader/:id` | — | Reader profile: bio, stats, follow, message, posts/tabs. |
| `#/community/post/:id` | — | Single post detail with comments/replies/like/save/report. |
| `#/community/books` | — | Book discussions directory sorted by post activity. |
| `#/community/book/:workId` | — | Book discussion page with marketplace copies and related posts; start discussion. |
| `#/community/challenges` | `q` (filter) | Reading challenges: create/enroll/log titles/leaderboard. |
| `#/community/moderation` | — | Moderation queue (demo moderator `aanya` only); report decisions Hide/Dismiss/Restore. |
| `#/community/search` | `q` | Community search across clubs, readers, books, posts, challenges. |
| `#/community/saved` | — | Bookmarks (own saved posts). |
| `#/community/requests` | — | Book requests feed; composer in request mode blocks requests when available matching copy exists. |

### Legacy/edge routes

`App.tsx` includes a `RoutePreview` helper for planned routes, but all routes listed in `accountRoutes` now have implementations or specific handling. Unknown paths fall back to an empty/planned state or marketplace links depending on route branch; production should add an explicit 404 route.

## Screen-by-screen design notes and UX gaps

- **Landing / marketplace / detail:** Use editorial serif headings, paper cards, cover art, and compact metadata. Quick view opens a modal dialog with 3D toggle; inspection viewer is on detail. Search/filter controls are dense but wrap; mobile filters/suggestions should be usability-tested.
- **Listing wizard:** Long multi-step form; validation errors surface inline and on Continue. Progress and draft resume need mobile testing; cover extraction/AI copy are simulated and clearly labeled as suggestions where applicable. The metadata honesty rule (`Not provided`, no fabricated facts) is implemented in `bookFacts` but not fully in `bookFromDraft` defaults.
- **Rentals:** Dense state machine UI with role-specific actions. OTP and QR are mock handover affordances (custom version 1-L QR generated client-side). Ensure destructive/irreversible actions have clear consequences; current copy explains sandbox behavior.
- **Finance:** Plan cards and fee example are strong; generated invoices/agreements are text files/prints, not legal documents or real receipts. Payout/deposit numbers must be understood as sandbox records.
- **Messaging:** Two-pane/thread layout with realtime simulation. Ensure mobile thread/detail navigation and scroll management are tested; focus management on chat switches and new message announcements are candidates for improvement.
- **Community:** Card-heavy editorial layout with image uploads. `PostComposer` blocks duplicate bookstore-like requests when a copy is available. Private club visibility and moderation affordances rely on demo identity.
- **Admin:** Distinct staff-console visual language within the same palette (dark forest sidebar, paper content, `#fcfaf5` header, role badge “Session sandbox”). Charts are custom SVG/divs plus accessible data tables. It is explicitly labeled as a frontend prototype, not a security boundary.
- **Status/feedback:** Toast/status messages appear bottom-right forest/white (`role="status"`); errors use soft terracotta panels (`ErrorState`). Keep status messages voiced and not color-only.
- **Typography risk:** Google Fonts import blocks render and adds third-party dependency; proposed self-hosting with `@font-face` in `src/index.css` after license check.
- **Token sprawl:** many one-off hex values (see table above) make theme changes risky. Consolidation should be incremental with visual checks.
- **Responsive risk:** custom breakpoints and dense grids may need real-device testing at 320–400 px widths, especially admin tables, marketplace filters, listing wizard, and messaging.
- **Accessibility gaps to verify:** dialog focus trap and restore, toast announcement timing, custom chart tooltips/values, 3D keyboard instructions, reduced-motion for JS-driven transitions, color contrast of gold-on-paper/muted text, and form error association beyond visual `ErrorState`.

## Design system rules for future work

1. Reuse `Action`, `ActionLink`, `Field`, `Badge`, `Panel`, `Dialog`, `Empty`, `ErrorState`, `DataTable`, `FilterLinks`, and existing surface strings before creating new primitives.
2. Keep forest/paper/gold as the core palette, Playfair Display for editorial/display headings, and Inter for UI/body. Use tokens where available; avoid adding new arbitrary hex values.
3. Maintain 44 px minimum interactive target height, visible focus outlines, semantic landmarks, labeled icon buttons, and `prefers-reduced-motion` support.
4. Keep product copy honest: label simulations, do not claim real verification/payment/funding, do not fabricate metadata, savings, trust, or availability.
5. Preserve the existing screen routes and query-parameter behavior unless the task explicitly changes navigation; update this document when adding/changing routes or components.

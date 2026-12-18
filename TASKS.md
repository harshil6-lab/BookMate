# TASKS — Prioritized Implementation Backlog

This backlog turns the audit in `IMPLEMENTATION_STATUS.md` into actionable work. It does **not** authorize starting implementation; the current phase was documentation-only. Estimates are intentionally omitted (no team velocity data). Each task should be split into small reviewable PRs with tests and doc updates.

## P0 — Blockers for real usage (security, money, data integrity, CI)

### P0.1 Wire verification tooling and CI baseline

- Add `typecheck` (`tsc --noEmit`), `test`, and a CI workflow. Decide the smallest test runner that executes `src/` domain tests (e.g., Vitest or a `tsc` build into `RENTAL_TEST_BUILD` plus `node --test tests/*.test.cjs`).
- Make the existing 8 tests runnable and fix any failures honestly (do not delete coverage).
- Add lint/format check in CI; keep `oxfmt` as formatter.
- Add component tests for critical flows (listing wizard validation, rental command UI, dialog focus, auth guard) and an accessibility smoke check (axe or equivalent).
- **Done when:** clean install → typecheck/build/test all pass in CI; results recorded in `IMPLEMENTATION_STATUS.md`.

### P0.2 Establish backend foundation with AWS SAM

- Create SAM/ IaC stack(s) for dev/staging/prod: API Gateway HTTP API, Lambdas, DynamoDB table + GSIs, S3 private buckets, Cognito User Pool, CloudWatch log groups/alarms, IAM roles, EventBridge Scheduler, SNS.
- Define environment configuration and secret management (SSM/Secrets Manager); never put secrets in `VITE_*` or Amplify build env.
- Add an API client boundary in the frontend with typed adapters matching `API_CONTRACTS.md`; keep mocks behind flags for local demo.
- Add backend unit/integration test harness (local DynamoDB or ephemeral test stack).
- **Done when:** one vertical slice (catalog read) is served from API Gateway → Lambda → DynamoDB with auth, tests, and docs updated.

### P0.3 Replace mock authentication with Cognito and server-side authorization

- Implement Cognito sign-up/in/out, email verification, forgot/reset password, session persistence/refresh. Remove demo credentials/verification-code display from production builds; gate demo mode explicitly.
- Add `/me` profile endpoints and profile photo upload via S3 presign; enforce verified email and suspension server-side.
- Remove unsalted browser SHA-256 auth; remove `mockAccountAdministration` from production paths.
- Implement staff authentication with Cognito groups/custom claims (`operator`, `moderator`, `finance`, `auditor`); server enforces page and command permissions.
- Update `AuthPages.tsx`, `authService.ts` interface/adapter, `App.tsx` session handling; add auth negative tests.
- **Done when:** no production credentials or mock auth remain; unauthorized requests fail at API Gateway/Lambda and have tests.

### P0.4 Persist catalog, media, and listings; stop fabricating metadata

- Implement `/listings` search/list/detail/create/update/pause/delete/bulk/promote/analytics per `API_CONTRACTS.md` with DDB schema from `DATABASE.md`.
- Choose search approach: structured DDB queries initially or OpenSearch Serverless synced via DDB Streams; do not scan tables in requests.
- Replace data-URL uploads with S3 presigned uploads for listing/inspection/avatar media; validate MIME/size/dimensions server-side, strip EXIF, scan/quarantine as approved, return signed URLs.
- Remove or clearly mark simulated "metadata extraction" and AI assistant suggestions; require explicit user confirmation; never fill fake defaults (`Paperback`, title/author placeholders, fake distance/rating/popularity) as verified data. Make missing metadata nullable/unknown and ensure `bookFacts` shows `Not provided`.
- Migrate `localStorage` draft (`bookloop:list-wizard:v1`) to server draft or versioned device draft; decide whether to retain local-only drafts.
- Add tests for validation rules, ownership, listing lock with open rentals, image key ownership.
- **Done when:** listings survive reload and multi-user; `bookFromDraft` synthetic defaults are removed/replaced; uploads are private S3 objects.

### P0.5 Server-authoritative rental state machine with atomic booking locks

- Implement rental create/quote/read/commands server-side using existing 13 states and rules in `SKILLS.md`/`API_CONTRACTS.md`; all actor/role/status/date checks server-side.
- Implement transactional booking locks (per-date lock items + custody guard) in DynamoDB; map conflicts to `409 RESERVATION_CONFLICT`; release locks on reject/cancel/return/completion per contract; make `resolve` authorized reviewer-only with audit.
- Persist immutable rental events and quote snapshots; implement overdue job via EventBridge Scheduler; make extension/cancellation recompute server-side with locked rates.
- Replace client-generated handover code/QR with server-issued, hashed, short-lived secret and rate-limited verify; test wrong-code lockout/time windows.
- Replace frontend rental mock actions with API calls incrementally; keep sandbox labeling until financial integration is real.
- Add concurrency/integration tests: simultaneous accepts, overlapping extension, dispute hold, overdue custody, idempotent command replay.
- **Done when:** two concurrent clients cannot double-book; reload preserves rentals; tests prove role/state/conflict invariants.

### P0.6 Server-authoritative payments, ledger, refunds, subscriptions, payouts

- Choose payment provider supporting India (card/UPI/net banking) and payout/KYC requirements; integrate via backend adapter only.
- Remove client `pay.success`, client-computed amounts/discounts, and self-complete payout in production. Implement payment order + provider webhook verification + idempotency by provider event ID per `API_CONTRACTS.md`.
- Implement append-only double-entry ledger with deposit liability account; platform revenue = fees + lender commissions (net of authorized discounts) and **never deposits**; delivery pass-through; cancel/extension/retention/refund/settlement postings tested against worked example (₹70/14d → ₹273.50 total, ₹7 commission, ₹63 lender earnings, ₹10.50 platform revenue).
- Implement subscription activation/renewal/cancel/resume with real (or clearly sandbox) payment; block upgrade/renew invalid states; preserve both-plan coexistence and per-side rates.
- Implement payout allocation atomically: reserve unallocated settled funds once, provider payout/complete by finance/admin or webhook, release on failure, no double payout; history and statements.
- Decide/remove prototype 10% demo discount from production or make it an explicit promo policy with budget/caps; currently it reduces platform revenue in admin overview.
- Add financial invariant tests, webhook signature/replay tests, reconciliation job.
- **Done when:** money moves only through provider/server rules; no duplicate charges/refunds/payouts under retries; ledger reconciles.

### P0.7 Security hardening and privacy baseline

- Server-side schema validation on every endpoint, rate limiting/throttling (API Gateway/WAF + app attempt limits), CORS allowlist, security headers/CSP.
- S3 private buckets with least-privilege IAM, presigned URLs, evidence/chat access checks by participant/reviewer role; audit access to sensitive evidence.
- Review verification flow to remain privacy-preserving (document-free mock) until a consented, compliant real verification design is approved; never collect IDs/selfies casually.
- Self-host Inter/Playfair (check licenses) to remove third-party Google Fonts request; add privacy notice/cookie/consent if required.
- Define retention/deletion/export and DPDP compliance review; data subject requests runbook.
- Secret scanning/CI guard against `VITE_*` secret misuse; dependency audit after installing.
- **Done when:** security checklist passes review; no demo credentials/codes exposed in prod build; evidence access tests pass.

### P0.8 Remove/escalate prototype disclaimers and demo paths in production

- Ensure demo seeding, `demoOperator`, demo accounts, auto-replies, simulated payments, and sandbox copy are unavailable/clearly flagged in production builds.
- Resolve BookMate vs BookLoop naming before launch (see P1.1).

## P1 — Complete product operations and quality

### P1.1 Brand decision and naming consistency

- Decide public name (BookMate vs BookLoop). If renaming, update `index.html`, UI wordmark/tagline, demo emails/seed data, tests, docs, metadata, and assets in one coordinated change with redirects/account migration considered.

### P1.2 Reader dashboard, bookshelf, impact backend

- Persist reading entries/progress/goal/wishlist/reader activity; replace seeded `demoReader`; compute impact metrics server-side from completed rentals/reference prices; label avoided-cost estimates honestly.
- Add pagination and optimistic concurrency; test goal/year boundaries.
- Wire dashboard/notifications read state per user.

### P1.3 Trust projections, verification, reviews, disputes

- Compute versioned trust projection from server-validated rental events and mutual reviews (policy `bookloop-demo-v1` or approved successor) via stream/job; expose `TrustProfileService` endpoint; never accept client scores.
- Implement dispute backend (case creation, participant access, reviewer transitions, evidence S3 access, audit, SLA timers) and unify rental `dispute` hold with case lifecycle; implement explicit resolution outcome commands that move funds/rental state only via server rules and audit.
- Keep chat/post/listing report dedupe and moderator-only review; remove hardcoded `aanya` role checks.
- Implement verification request queue and decisions server-side (document-free check or approved provider workflow); record audit.
- Add tests for privacy rechecks, mutual review publication, conditional score thresholds, evidence limits, case state machine.

### P1.4 Realtime messaging and notifications backend

- Implement API Gateway WebSocket API + `$connect/$disconnect/send/read` Lambdas, connection registry, JWT auth at connect, membership/block/mute enforcement, rate limits, message persistence in DDB, clientMessageId dedupe.
- Replace mock timers/auto-replies with real peer delivery; implement presence/typing/read receipts honoring privacy preferences; offline notifications via SNS/SES/push per approved channel.
- Move reports and staff review backend; preserve no-message-copy report minimization unless policy requires evidence snapshot.
- Build typed notification events (no string parsing of notes); implement preferences, watch availability triggers, dedupe; EventBridge Scheduler for due/overdue reminders.
- Add WebSocket integration tests and failure/retry handling.

### P1.5 Community persistence, search, moderation

- Persist people/clubs/memberships/join requests/posts/comments/likes/saves/follows/challenges/reports in DDB; implement feed queries/ranking (for you/following/my clubs), private gating, search.
- Move image uploads to S3; add content moderation/reporting thresholds, rate limits, moderator roles/audit, soft-delete/restore semantics.
- Enforce or explicitly revise the book-request matching-copy rule server-side.
- Add community domain integration tests (private visibility, like/save idempotency, challenge log normalization, moderation restore behavior).
- Replace local-only feed with backend; add pagination/infinite scroll or cursor UI.

### P1.6 Concierge backend with Bedrock and grounded honesty

- Implement server-side Concierge endpoint using Bedrock (or start with deterministic rules service migrated server-side) with guardrails, PII minimization, rate limits, prompt-injection defenses, structured output/tool use, and fallback.
- Ground every recommendation/quote in live inventory and `calculateRental`; preserve no-invented-substitutes and no-undocumented-highlighting constraints; log only safe telemetry; history retention described to users.
- Decide streaming transport (SSE/chunked) and abort handling; add evaluations for hallucination/grounding, refusal/edge cases, and latency/cost monitoring.
- Keep listing rate suggestions based on observed comps (return null if none) and copy suggestions template-only from supplied facts; add confirmation UI so suggestions aren't silently published.

### P1.7 Admin workspace backend, RBAC, analytics, audit

- Build `/admin` read projections and command endpoint with Cognito staff auth, server-side role matrix matching `adminModel.ts` (operator all; moderator restricted pages/commands; finance read-only finance; auditor audit), atomic audit writes with reason, idempotency.
- Replace client-side session-only state and demo principal; ensure admin data loads from real ledger/rental/community records; hide sensitive fields (digests/codes never exposed).
- Add immutable audit export/retention and alerting for privileged actions; add missing admin features if required (payment refund operations, payout completion by finance, case resolution).
- Add authorization tests for every role/page/command combination.

### P1.8 Media and 3D experience improvements

- S3/CDN thumbnails/responsive images for listing/community/inspection; alt text review; lazy loading.
- Fix `BookModel` gaps if 3D is a product requirement: either use uploaded inspection textures with fallback, add reset/zoom/fullscreen parity, or clearly scope it as decorative preview; test WebGL fallback and reduced motion.
- Review `InspectionViewer` touch/keyboard/fullscreen behavior on mobile; ensure texture loading/errors/accessibility instructions.
- Add image upload progress/retry/cancel and server validation errors.

### P1.9 Design system consolidation and accessible UX pass

- Incrementally replace arbitrary hex values with semantic tokens (without visual drift), self-host fonts, document real component props/variants.
- Add explicit 404 route; test route focus/scroll behavior; ensure auth redirect `next` allowlist remains strict.
- Audit dialogs (focus trap/restore, body scroll lock, escape/backdrop), toasts/live regions, charts accessibility, color contrast, 300–400 px layouts, and keyboard-only flows. Fix issues found with tests/screens.
- Ensure demo/sandbox banners and legal/limitations copy remain accurate as backends are implemented.

### P1.10 Observability and operational readiness

- Structured JSON logs with request IDs/redaction; CloudWatch metrics/alarms/dashboards; X-Ray optional; DLQs and retry alarms for payments, webhooks, notifications, stream consumers.
- EventBridge Scheduler jobs with idempotency/backfill/runbooks: overdue marking, due reminders, membership expiry, payout reconciliation, abandoned upload cleanup, projection repair.
- Backups/PITR restore test; incident runbooks; alert thresholds; on-call ownership (to be defined by team).

### P1.11 Documentation and developer experience

- Wire docs updates into PR checklist; add ADRs for payment provider, search, accounting/ledger, auth roles, naming, and refund/payout async states.
- Make `.env.example` strategy explicit (currently ignored by `.env*`); document local backend setup and test commands.
- Add README quickstart for backend when it exists; keep proposed vs actual sections current.

## P2 — Growth, optimization, and future enhancements

### P2.1 Search and recommendations scale

- Introduce OpenSearch Serverless/other search when data/query complexity exceeds DDB GSIs; typo tolerance, synonyms, geo distance, ranking, promoted placements with clear labeling.
- Personalized recommendations (Reader Plus picks) with explainability and privacy; offline evaluation; avoid dark patterns.

### P2.2 Analytics and finance reporting

- Daily rollup tables/warehouse export; admin revenue/rental/community cohort dashboards; export CSV/PDF; reconciliation reports with payment provider; tax/GST compliance review for invoices and platform fees (requires accountant/legal input, not invented).
- Payout batching/automation and finance maker-checker approvals; dispute refund automation with audit.

### P2.3 Verification and OCR (optional, consent-first)

- Evaluate Textract for cover/ISBN scanning with explicit consent, retention limits, user confirmation, and confidence display; never auto-claim verified metadata.
- Evaluate a real identity verification provider only after privacy/legal review and a clear product need; keep alternatives for users without documents if introduced.

### P2.4 Delivery, handover, and logistics integrations

- Real delivery partner/rate integration; delivery fee server-quoted and passed through accurately; handover location QR/geolocation optional; pickup reminders; cancellation windows tied to actual scheduled handover.

### P2.5 Community and engagement enhancements

- Richer feed ranking/timelines, notifications, mentions, event RSVP/attendance (currently only schedule display), reading challenge progress integrations, club moderation tools, accessibility/localization.
- Abuse prevention: rate limits, spam detection, reporting escalation, appeals.

### P2.6 PWA, performance, multi-language

- Offline reading lists/bookshelf, installable PWA, push notifications, image/CDN performance budgets, code-splitting/lazy loading review (Three.js already lazy), Core Web Vitals monitoring.
- Internationalization (English/Indian languages) with font/typography expansion; currency/locale considerations if expanding beyond India.

### P2.7 Cost and reliability optimization

- DynamoDB capacity review, hot partition monitoring, TTL/archival, S3 lifecycle/storage class optimization, CloudWatch cost controls, Bedrock usage caps/caching, Scheduler consolidation, load/soak/chaos testing before scale.

### P2.8 Legal and policy readiness

- Terms of service, privacy policy, community guidelines, rental/damage/dispute policy, cancellation/refund policy, payout terms, grievance officer/contact per applicable Indian regulations; legal review of generated agreements/receipts (current text explicitly says not legal agreement/proof).

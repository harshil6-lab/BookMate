# figma-make-app

React + Vite + Tailwind CSS project running inside Figma Make. The product is documented as **BookMate**; the current UI still displays the older **BookLoop** name. Do not rename existing user-visible strings piecemeal.

This file is supplied as project instructions at the start of each task. Do not reread it before opening source.

## Read the docs before changing code

Start each task with the relevant repository docs, then inspect the source files you will touch:

- `README.md` — current status, actual stack, local development, demo credentials, and documentation map.
- `IMPLEMENTATION_STATUS.md` — what is implemented, simulated, or missing, with source evidence.
- `DESIGN.md` — implemented colors, typography, components, route/screen inventory, and accessibility gaps.
- `ARCHITECTURE.md` — implemented frontend boundaries plus the proposed (not yet built) AWS backend.
- `API_CONTRACTS.md` — proposed HTTP/WebSocket contracts for future backend work.
- `DATABASE.md` — proposed DynamoDB entities, keys, access patterns, and transactions.
- `TASKS.md` — prioritized P0/P1/P2 backlog.
- `SKILLS.md` — practical engineering playbook, money/rental rules, and verification guidance.

Docs and code are not the same thing: proposed contracts, schemas, and AWS resources do not exist yet. When docs and source disagree, report the discrepancy; update docs if docs are stale, or fix code only when it is within the requested scope.

## Development Server

A Vite development server is **already running** on `$PORT` (default 8443). You don't need to start it manually.

- Preview URL: The user can access the running app through the preview panel
- Hot reload: Changes to source files are reflected immediately

Outside the Figma Make platform, install dependencies with `pnpm install` and start with `pnpm dev`. The dev server binds `0.0.0.0`, uses `strictPort: true`, and reads `PORT` and `FIGMA_DEV_SERVER_HOST`.

## Project Structure

This is the canonical project structure. Start with task-relevant files below. Only follow imports or inspect other files when required, when a documented path is missing, or when the repository contradicts this guide.

- `src/main.tsx` - React entrypoint; imports `src/index.css` and mounts `src/App.tsx` into the `#root` element
- `src/App.tsx` - Primary application component and composition root for hash routing, session state, domain state, and action handlers
- `src/index.css` - Global CSS entrypoint, Tailwind CSS v4 import, `@theme` tokens, and `@layer base` rules
- `index.html` - Vite HTML shell containing the `#root` element and loading `src/main.tsx`
- `package.json` - Project dependencies and the Vite build, development, preview, and formatting scripts
- `vite.config.ts` - Vite configuration with React, Tailwind CSS v4, and Figma Make plugins plus the `@` alias for `src`
- `.mise.toml` - Toolchain versions for Node.js and pnpm
- `tests/` - CommonJS `node:test` domain tests requiring precompiled JS through `RENTAL_TEST_BUILD` (not yet wired to a package script)
- `.figma/make/` - Figma Make site metadata and deploy/dev helper scripts
- `public/` - Static images, favicon, and inspection textures

## Dependencies

- Runtime: React 19 and React DOM 19 (resolved 19.2.4)
- Styling: Tailwind CSS v4 (resolved 4.2.2) with the `@tailwindcss/vite` plugin
- Build tooling: Vite 8 (resolved 8.1.7), TypeScript 5.9 (resolved 5.9.3), and `@vitejs/plugin-react`
- UI/data libraries already in use: `lucide-react`, `recharts`, `three`
- Formatting: oxfmt
- Package manager: pnpm (`.mise.toml` pins Node 22 and pnpm 10.34.3; lockfile v9)

## Styling

This project uses **Tailwind CSS v4** through the `@tailwindcss/vite` plugin configured in `vite.config.ts`. `src/index.css` imports Tailwind with `@import 'tailwindcss';`. Use Tailwind utility classes directly in JSX and put global CSS or Tailwind v4 theme customization in `src/index.css`. This scaffold does not need a Tailwind config file or PostCSS config.

`src/main.tsx` imports `src/index.css`, so global font wiring belongs in `src/index.css`. Keep CSS `@import` statements first, then add any `@font-face` rules and font-family defaults there.

Tailwind emits utility classes in `@layer utilities`, and CSS outside any cascade layer overrides every layer regardless of specificity. Put global element styles, such as resets and defaults for `body`, headings, `button`, or `input`, inside `@layer base { ... }` so utility classes on those elements still apply. Tailwind's Preflight already applies `box-sizing: border-box`, removes default margins, and sets `font: inherit` on form controls, so do not repeat those rules.

## Code quality

- Use double quotes for strings containing apostrophes (`"We're here to help"`), or escape them in single-quoted strings. An unescaped apostrophe in a single-quoted string breaks the build.
- Ensure JSX tags are closed and braces are balanced.
- Export components as default exports where the surrounding file already uses default exports; shared UI primitives may remain named exports.
- Keep strict TypeScript clean; avoid `any` and reuse existing domain unions/types.

## Permanent working rules

### Scope, design, and code reuse

1. **Preserve the existing UI and design system** unless the task explicitly requests a redesign. Reuse tokens and patterns from `DESIGN.md` and `src/index.css`; do not introduce arbitrary colors, fonts, or one-off components when an existing primitive fits.
2. **Reuse existing components and helpers** from `src/ui.tsx`, `src/publicUi.tsx`, `src/index.css`, and domain modules. Extend a shared primitive instead of copying markup and behavior into a new screen.
3. **Keep business logic out of components.** Money, rental transitions, availability, subscription rules, trust calculations, and community permissions belong in pure domain modules (`money.ts`, `finance.ts`, `rentalLifecycle.ts`, `listingDetails.ts`, `trustModel.ts`, `communityState.ts`, etc.) and must not be duplicated in React components or new services.
4. **Keep changes small and reviewable.** Do not mix unrelated refactors, formatting sweeps, design changes, and feature work. Leave `.refact/` and other platform-managed files untouched.
5. **Do not add dependencies casually.** The project has a small deliberate dependency set. Check browser APIs, existing utilities, and current packages first; any new dependency should be justified in the task summary.

### Frontend/backend boundary and mock replacement

6. **Separate frontend from backend authority.** The current app is a frontend-only prototype; every service in `src/` is client-side or simulated. Future backend code must live outside the browser bundle with server-side authorization, validation, and persistence.
7. **Replace mocks incrementally behind existing interfaces** (`AuthService`, `CatalogService`, `TrustProfileService`, `AdminAuthorizationService`, `ConciergeService`/`BedrockConciergeTransport`, `GatewayTransport`). Never silently fall back to mock data in production when a real call fails; show an error/retry state.
8. **Do not spread raw `fetch` calls through UI components.** Add a typed adapter/client per domain matching `API_CONTRACTS.md`, and update contracts/types together when shapes change.
9. **Never trust client-supplied authority.** Server-side code must derive actor identity from a verified token and ignore client-supplied roles, fees, amounts, discounts, status writes, trust scores, `success` flags, or settlement values. Clients send commands, not final state.
10. **Do not claim simulated features are real.** Keep explicit demo/sandbox labels until a real implementation replaces them. Do not fabricate metadata, metrics, URLs, tests, benchmarks, or external service integrations; unknown data should stay unknown.

### Money, rentals, and data invariants

11. **Money is integer paise** (`Paise`), with deposits treated as refundable liabilities rather than revenue. Free rates are 5% borrower fee / 10% lender commission; Reader Plus (₹49/month) gives the account a 2% borrower fee; Lender Pro (₹99/month) gives the account a 5% lender commission; both plans coexist and apply independently to the borrower/lender side. The documented example is ₹70 rent / 14 days → ₹3.50 fee, ₹200 deposit, ₹273.50 total, ₹7 commission, ₹63 lender earnings, ₹10.50 platform revenue. Payments, refunds, payouts, and subscriptions must be backend-authorized and idempotent.
12. **The rental state machine is authoritative domain logic** (`REQUESTED` through return, completion, cancellation, overdue, and `DISPUTED`). Preserve transition validation, conflict/overlap prevention, date-window rules, and atomic reservation requirements described in `SKILLS.md`, `API_CONTRACTS.md`, and `DATABASE.md`. Never allow overlapping holding reservations for the same physical copy.
13. **Do not fabricate bibliographic or trust facts.** Preserve the Concierge/listing-assistant honesty constraints and keep evidence/photo handling privacy-conscious.

### Security and secrets

14. **Protect secrets and personal data.** Never place AWS keys, Bedrock credentials, payment secrets, tokens, or service-role credentials in client code or `VITE_*` variables (Vite inlines them into the bundle). Use `.env.example` placeholders only and keep real values in ignored local env files or AWS SSM/Secrets Manager. No real financial credentials or personal data in simulations/tests.
15. **Do not log secrets, verification codes, tokens, or raw evidence/personal data.** Keep `.env*` files out of commits; do not weaken `.gitignore`.

### Verification and documentation

16. **Run the checks that are actually available** (build, typecheck, tests, formatting on changed files) before finishing, and report the exact commands and results. If a check cannot run because dependencies are missing, scripts are unwired, or the environment blocks it, say so explicitly. Never claim a test or build passed without seeing it run; note that `tests/*.test.cjs` are currently unwired and require compiled JS via `RENTAL_TEST_BUILD`.
17. **Update the docs when behavior, contracts, schema, routes, design tokens, or implementation status change.** At minimum check `IMPLEMENTATION_STATUS.md`, `API_CONTRACTS.md`, `DATABASE.md`, `DESIGN.md`, and `TASKS.md` as applicable. Clearly label proposals as not implemented.
18. **Never commit, push, merge, rewrite history, or install new dependencies unless the user explicitly authorizes it.** Report limitations and open decisions instead of guessing.

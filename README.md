# BookMate

BookMate is a peer-to-peer marketplace for borrowing and lending physical books, with reader communities, reading challenges, messaging, trust and dispute workflows, memberships, and an AI Concierge concept.

> **Current status: frontend prototype only.** The repository contains a Figma Make–generated React application in which authentication, listings, rentals, payments, payouts, subscriptions, messaging, community, moderation, trust, administration, and Concierge are **client-side simulations**. Most changes reset on page reload, apart from an unpublished listing draft stored in `localStorage`. No backend, database, payment provider, Cognito user pool, or AWS resource is provisioned in this repository.

## Naming note

The product is referred to as **BookMate** in this documentation and in the repository commit history. The visible interface and seed/demo data currently use the brand name **BookLoop** (for example `index.html`, the header wordmark, and demo addresses such as `reader@bookloop.example`). No rename has been performed. See [DESIGN.md](./DESIGN.md#brand-and-naming) for the full list of differences.

## What exists today

- Public marketing landing page, marketplace search/filtering, book detail pages, and a 7-step listing wizard.
- Two 3D book experiences: a CSS 3D inspection viewer and a lazy-loaded Three.js quick-preview viewer.
- A complete client-side rental lifecycle with sandbox checkout, handover code, condition reports, extensions, refunds, settlements, reviews, and a dispute center.
- Reader dashboard, bookshelf, impact view, listings management, trust profile, notifications, and messaging (simulated realtime).
- Finance workspace covering billing, earnings, payouts, and memberships.
- Community hub with posts, clubs, reader profiles, challenges, book requests, bookmarks, search, and moderation.
- Client-side-administered Admin workspace with role checks, audit log, and session-only configuration.
- Rules-based AI Concierge simulation, with no external AI calls.
- Eight `node:test` files under `tests/` covering domain logic, but **no test script is defined**, the files require precompiled JavaScript through `RENTAL_TEST_BUILD`, and the tests were not executed during the documentation pass.

See [IMPLEMENTATION_STATUS.md](./IMPLEMENTATION_STATUS.md) for an evidence-based module-by-module audit.

## Actual stack

Versions below are resolved from `pnpm-lock.yaml` (importers section) at inspection time.

| Area | Technology | Resolved version |
| --- | --- | --- |
| UI runtime | React / React DOM | 19.2.4 |
| Language | TypeScript | 5.9.3 |
| Build/dev server | Vite | 8.1.7 |
| React plugin | `@vitejs/plugin-react` | 6.0.1 |
| Styling | Tailwind CSS via `@tailwindcss/vite` | 4.2.2 |
| Icons | `lucide-react` | 1.94.0 |
| Charts | `recharts` | 3.11.3 |
| 3D | `three` | 0.187.0 |
| Formatting | `oxfmt` | 0.76.0 |
| Package manager | pnpm (`.mise.toml` pins 10.34.3; lockfile v9) | local shell had 12.11.2 |
| Node.js | `.mise.toml` declares `22` | local shell had 22.23.2 |

`package.json` lists version ranges (for example `^19.0.0`, `^4.0.0`, `^5.7.0`). The package name is `figma-make-app`.

## Local development

Prerequisites: Node.js 22 and pnpm. `.mise.toml` can install the pinned toolchain.

```bash
pnpm install
pnpm dev
```

The Vite dev server defaults to port `8443` and binds `0.0.0.0` (see `vite.config.ts`). Override with `PORT` and `FIGMA_DEV_SERVER_HOST`. Inside Figma Make, a dev server is normally started by the platform.

Other scripts:

```bash
pnpm build      # production build to dist/
pnpm preview    # preview the production build, default port 8443
pnpm format     # oxfmt
```

There is currently **no** `test`, `lint`, or `typecheck` script. During the documentation-only pass, `node_modules/` was absent and dependencies were intentionally not installed, so build, typecheck, and tests were not run.

The `.figma/make/` scripts wrap Figma Make deployment:

- `dev` → `pnpm run dev`
- `deploy` → production build, then `figma make deploy --build-dir dist`
- `deploy-preview` → development-mode build with inline sourcemaps, then `figma make deploy-preview --build-dir dist`
- `format` / `install` / `langserver` → formatting, installation, and language-server helpers

`.env*` is gitignored in this repository; `.env.example` exists as a template and should be committed deliberately when the team chooses to do so (it is currently ignored by the existing pattern).

## Demo account

Authentication is a mock implemented in `src/authService.ts`:

- Email: `reader@bookloop.example`
- Password: `BookLoop123!`

Sign-up, verification codes, password-reset codes, and the session are simulated in memory. Verification/reset codes are displayed in the UI for demonstration. **Never reuse real credentials or real personal data in this prototype.**

## Repository layout

```text
.
├── src/                     React application source, domain models, and mock services
├── public/                  Static images, favicon, and inspection textures
├── tests/                   8 CommonJS node:test files for domain logic (not wired to a script)
├── .figma/make/             Figma Make build/deploy helpers and site metadata
├── index.html               Vite HTML shell
├── vite.config.ts           Vite + React + Tailwind + Figma Make plugin configuration
├── tsconfig.json            Strict TypeScript configuration, @/* → src/*
├── package.json             Scripts and dependency ranges
├── pnpm-lock.yaml           pnpm lockfile v9
├── .mise.toml               Node 22 / pnpm 10.34.3 toolchain
├── AGENTS.md                Project instructions for coding agents
├── CLAUDE.md                Points to AGENTS.md
└── *.md                     Engineering and design documentation (see below)
```

## Documentation map

| Document | Purpose |
| --- | --- |
| [AGENTS.md](./AGENTS.md) | Permanent working rules for contributors and coding agents |
| [SKILLS.md](./SKILLS.md) | Practical engineering playbook for this codebase and the proposed backend |
| [DESIGN.md](./DESIGN.md) | Implemented design system, screen/route inventory, accessibility, and design gaps |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Implemented frontend architecture plus proposed AWS backend architecture |
| [API_CONTRACTS.md](./API_CONTRACTS.md) | Proposed backend HTTP/WebSocket contracts aligned with current TypeScript models |
| [DATABASE.md](./DATABASE.md) | Proposed DynamoDB single-table design, access patterns, and concurrency rules |
| [IMPLEMENTATION_STATUS.md](./IMPLEMENTATION_STATUS.md) | Evidence-based audit of what is implemented, simulated, or missing |
| [TASKS.md](./TASKS.md) | Prioritized P0/P1/P2 implementation backlog |
| [.env.example](./.env.example) | Safe environment variable names and placeholders only |

All proposed contracts, schemas, AWS resources, and tasks are **not yet implemented** unless explicitly labeled otherwise.

## Product and pricing rules

The existing money model (`src/money.ts`, `src/finance.ts`) uses integer paise and implements:

| Plan | Price | Borrower fee | Lender commission |
| --- | --- | --- | --- |
| Free | ₹0 | 5% | 10% |
| Reader Plus | ₹49/month | 2% | 10% (unless the lender also has Lender Pro) |
| Lender Pro | ₹99/month | 5% (unless the borrower also has Reader Plus) | 5% |

Reader Plus and Lender Pro benefits coexist on one account: the borrower-side rate comes from the borrower's Reader Plus status, and the lender-side rate comes from the lender's Lender Pro status. Rates are locked into the quote when a rental request is created.

Worked example from the tests and UI: ₹5/day for 14 days = ₹70 rent; 5% borrower fee = ₹3.50; refundable deposit = ₹200; total = ₹273.50. Lender commission is 10% of rent = ₹7.00, lender earnings = ₹63.00, platform revenue = ₹10.50. **Deposits are refundable liabilities, not platform revenue.** See [SKILLS.md](./SKILLS.md#5-money-and-finance-rules) and [IMPLEMENTATION_STATUS.md](./IMPLEMENTATION_STATUS.md).

## Security and limitations

This repository must not be treated as production-ready:

- All authorization, payments, refunds, payouts, and administrative checks are client-side simulations.
- Mock passwords are hashed with unsalted SHA-256 in the browser; this is not suitable for production.
- Demo verification/reset codes and demo credentials are surfaced in the UI.
- Admin access is a client-side demo gate and is not a security boundary.
- Uploaded images and evidence are stored as data URLs in memory/localStorage, which has quota and privacy implications.
- There is no server-side validation, idempotency, rate limiting, malware scanning, or audit integrity.
- Google Fonts are loaded from an external URL in `src/index.css`.
- Several metadata defaults in `src/catalog.ts` are synthesized when a listing omits data; this must not be relied on as verified bibliographic metadata.

## Next step

See [TASKS.md](./TASKS.md). The highest-priority work is not a new screen: it is establishing a real backend boundary (authentication, persistent catalog/listings, server-authoritative rental state machine with atomic reservation locks, and idempotent payment/ledger handling) with a testable CI baseline. Do not begin that work without explicit approval; this repository pass was documentation-only.

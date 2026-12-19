# Implementation status

## Phase 3.6 persistent rental and sandbox finance

The local implementation persists rental requests, date holds, checkout, extensions, handover, returns, reviews, disputes, and billing in DynamoDB. The existing screens use Cognito-protected APIs. The pricing model reuses the existing integer-paise calculations. Rental mutations write durable idempotency receipts and audit entries, with listing availability changes included in the same transaction. Reader Plus and Lender Pro persist independently. Evidence uses the existing private S3 bucket. Rental, finance, and membership activity is sandbox-only.

| Verification | Result |
| --- | --- |
| `pnpm typecheck` and `pnpm build` | Passed. Vite reports large chunks |
| `pnpm test` and `pnpm test:auth` | 34 domain and 4 authentication client tests passed |
| `npm --prefix backend run typecheck` and `npm --prefix backend test` | Passed. 22 tests |
| `DYNAMODB_LOCAL_PORT=8017` with `npm --prefix backend run test:integration` | 8 tests passed with DynamoDB Local 3.3.2. The evidence integration uses a local test media adapter |
| `sam validate --lint --region ap-south-1 --template-file infrastructure/template.yaml` | Passed |
| `sam build --template-file infrastructure/template.yaml --build-dir .aws-sam/rentals-build` | Built health, marketplace and rental Lambdas |
| Direct invocation of SAM artifacts | Built health, profile read, sandbox membership activation, and rental list returned HTTP 200 using DynamoDB Local and fixture Cognito claims |

All 56 existing tests and 12 new tests passed. AWS CLI 2.44.3 is installed, but this Windows session could not find the `bookmate` profile. Caller identity, IAM Access Analyzer validation, live Cognito and S3 smoke tests, and deployment remain pending. Membership renewal is explicit, overdue state is materialized on demand, and existing browser-only rental fixtures are not migrated. Growing histories and validated-image cleanup remain follow-ups. See [deployment commands](README.md#deployment-after-approval).

## Phase 3.5 historical marketplace baseline

Phase 3.5 added persistent profiles, editions, physical-copy listings, wishlists, and private book images.

| Verification | Result |
| --- | --- |
| `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm build` | Passed. The production build still reports its bundle-size warning |
| `pnpm test` and `pnpm test:auth` | 34 domain tests and 4 auth client tests passed |
| `npm --prefix backend run typecheck` and `npm --prefix backend test` | Passed. 18 tests passed, including 8 existing and 10 new marketplace tests |
| `sam validate --lint --region ap-south-1 --template-file infrastructure/template.yaml` | Passed |
| `sam build --template-file infrastructure/template.yaml --build-dir .aws-sam/marketplace-build` | Passed for the health and marketplace Lambdas |
| DynamoDB Local 3.3.2 | Passed profile initialization and version checks, transactional publishing, ISBN and category indexes, cursor binding, wishlist visibility and active-rental deletion guards |
| Direct invocation of SAM artifacts | Built `GET /health`, `GET /me` and `POST /me/uploads` returned 200, 200, and 201 locally. The marketplace build uses CommonJS for its SDK dependencies |
| Edge with intercepted Cognito, API and upload responses | Passed marketplace browsing, lazy WebGL and mobile CSS 3D controls, uploading a cover, publishing through the wizard, and reloading listings and the wishlist |
| `npm --prefix backend run seed:marketplace` | Dry run passed. No records were written |

The AWS stack was not deployed in this phase. Live API Gateway, Cognito and S3 integration is pending deployment approval. See [database behavior and retention](DATABASE.md), the [API contract](API_CONTRACTS.md), and [deployment and frontend configuration](README.md).

## Cognito authentication historical baseline

The local implementation adds verified-email signup, recovery, sign-in, logout, token refresh, and restored sessions through Amplify Auth. The existing API gains JWT-protected `GET /me`. The frontend uses the Cognito subject as the account key and uses the role returned by the API to gate the administration sandbox.

| Verification | Result |
| --- | --- |
| `pnpm typecheck` and `pnpm build` | Passed. Vite reported bundle-size warnings |
| `pnpm test` | 34 existing domain tests passed, 0 failed, 0 skipped |
| `pnpm test:auth` | 4 authentication client tests passed, 0 failed, 0 skipped |
| `npm --prefix backend run typecheck` | Passed |
| `npm --prefix backend test` | 8 passed, 0 failed, 0 skipped, including the 4 existing health tests |
| `sam validate --lint --region ap-south-1 --template-file infrastructure/template.yaml` | Passed |
| `sam build --template-file infrastructure/template.yaml --build-dir .aws-sam/cognito-build` | Passed for both Lambda bundles |
| Local Edge smoke test with intercepted Cognito and API responses | Passed signup, resend, verification, reset, sign-in, refresh, reload, admin gating, and sign-out |

Live email delivery, Cognito sign-in, and the deployed API remain to be verified after deployment approval. The CloudFormation skill’s separate cfn-guard compliance layer was unavailable locally. Browser-local onboarding profiles and the marketplace demo services remain local. See the [README](README.md) for the four public configuration variables and deployment commands.

## Phase 3.1

The TypeScript `GET /health` Lambda and SAM infrastructure are implemented and verified locally. The repository started without the phase architecture, API, database, status, and task documents. The frontend domain suite now runs through the root `pnpm test` script with all existing assertions intact.

| Local command | Result |
| --- | --- |
| `pnpm install --frozen-lockfile --offline --store-dir V:/.pnpm-store` | Passed with pnpm 10.34.3 |
| `pnpm typecheck` | Passed |
| `pnpm test` | 34 passed, 0 failed, 0 skipped, 0 cancelled across eight existing files |
| `pnpm build` | Passed. Vite reported existing bundle-size warnings |
| `npm --prefix backend ci --offline --no-audit --no-fund` | Passed with the backend lockfile |
| `npm --prefix backend run typecheck` | Passed |
| `npm --prefix backend test` | 4 passed, 0 failed, 0 skipped, 0 cancelled |
| `sam validate --lint --template-file infrastructure/template.yaml` | Passed |
| `sam build --template-file infrastructure/template.yaml` | Passed using the locked esbuild on PATH |
| Direct invocation of `.aws-sam/build/HealthFunction/health.mjs` with HTTP API v2 events | Returned HTTP 200 and the expected JSON. Allowed the configured origin and omitted the CORS allow-origin header for an unconfigured origin |

The system Node version was 24.12.0. Verification used Node 22.24.0 from the workspace cache. AWS CLI 2.44.3 was installed outside PATH. SAM CLI 1.175.0 ran from the workspace cache through its Python entry point. Docker was unavailable, so Docker-backed SAM API emulation was skipped.

The `bookmate` AWS profile was missing. Configured region, STS identity, Bedrock model catalog and inference profiles, and account-level Bedrock permissions could not be verified. Deployment awaits approval and an authenticated `bookmate` profile. The [README](README.md) records local and deployment commands.

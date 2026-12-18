# Implementation status

## Cognito authentication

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

## Phase 3.1 historical baseline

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

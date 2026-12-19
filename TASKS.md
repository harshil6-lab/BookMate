# BookMate tasks

## Phase 3.1

- [x] Inspect the available project instructions and existing domain code.
- [x] Audit the local development tools and attempt AWS profile verification.
- [x] Add and test the TypeScript liveness handler and reusable HTTP utilities.
- [x] Define the HTTP API, Lambda, least-privilege role, and retained logs in SAM.
- [x] Run frontend typecheck, 34 domain tests, and production build.
- [x] Run backend typecheck, handler tests, SAM validation, and SAM build.
- [x] Add Cognito JWT authorization for the first protected route.
- [ ] Verify AWS region, caller identity, and Bedrock access after the profile is configured.

## After deployment approval

- [ ] Authenticate with the approved account and region, review the SAM change set, and smoke-test the deployed health route.
- [ ] Verify Cognito email delivery, session refresh, and administrator access after deployment.
- [ ] Smoke-test public browsing, onboarding, private uploads, listing CRUD and wishlist reload against the deployed Phase 3.5 stack.
- [ ] Smoke-test Phase 3.6 with two Cognito readers, an independent Admin, real S3 private uploads and the AWS-hosted rental routes.
- [ ] Add reference-aware cleanup for validated images.
- [ ] Scope WebSocket notifications and Bedrock integration to their own phases.

## Phase 3.5 local implementation

- [x] Add retained DynamoDB tables and private S3 media infrastructure.
- [x] Connect marketplace, profile, listing wizard, My Listings and wishlist to the new APIs.
- [x] Verify JPEG and PNG uploads and map front, back and spine photographs in the viewers.
- [x] Add an explicit dry-run seed and verify storage and authorization locally.

## Phase 3.6 local implementation

- [x] Persist rental lifecycle, holds, physical listing availability, and extensions atomically.
- [x] Add server-priced sandbox checkout, deposit handling, settlement, payout requests, invoices, idempotency and audit entries.
- [x] Apply independently expiring memberships and enforce lending benefits in the APIs.
- [x] Implement role-restricted, expiring handover OTPs and private photo evidence, return verification, mutual reviews and authorized disputes.
- [x] Connect the existing rental, listing, finance, trust and dispute screens to the persistent APIs.
- [ ] Validate modified IAM policies in the target AWS account after the approved profile is available.
- [ ] Paginate growing rental, account and dispute histories and add reference-aware media cleanup before production-scale use.

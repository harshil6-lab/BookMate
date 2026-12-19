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
- [ ] Persist rentals and reservation state through DynamoDB transactions.
- [ ] Add reference-aware cleanup for validated images.
- [ ] Scope WebSocket notifications and Bedrock integration to their own phases.

## Phase 3.5 local implementation

- [x] Add retained DynamoDB tables and private S3 media infrastructure.
- [x] Connect marketplace, profile, listing wizard, My Listings and wishlist to the new APIs.
- [x] Verify JPEG and PNG uploads and map front, back and spine photographs in the viewers.
- [x] Add an explicit dry-run seed and verify storage and authorization locally.

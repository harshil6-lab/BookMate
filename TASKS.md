# BookMate tasks

## Phase 3.1

- [x] Inspect the available project instructions and existing domain code.
- [x] Audit the local development tools and attempt AWS profile verification.
- [x] Add and test the TypeScript liveness handler and reusable HTTP utilities.
- [x] Define the HTTP API, Lambda, least-privilege role, and retained logs in SAM.
- [x] Run frontend typecheck, 34 domain tests, and production build.
- [x] Run backend typecheck, handler tests, SAM validation, and SAM build.
- [ ] Verify AWS region, caller identity, and Bedrock access after the profile is configured.

## Cognito authentication

- [x] Add a verified-email user pool, public SPA client, Reader and Admin groups, and JWT authorization.
- [x] Connect the existing auth screens with Amplify Auth and protect account and admin routes.
- [x] Add `GET /me`, authorization tests, and configuration documentation.
- [ ] After approval, review the change set in `ap-south-1` and verify deployed health, email delivery, session refresh, and admin access.
- [ ] Define DynamoDB access patterns and reuse the tested rental rules before implementing writes.
- [ ] Scope S3 photo uploads, WebSocket notifications, and Bedrock integration to their own application phases.

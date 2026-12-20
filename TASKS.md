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
- [ ] Verify the deployed WebSocket handshake, cross-device messages, S3 attachments, access logs, and the rental outbox with the approved AWS profile.
- [ ] Scope Bedrock integration to its own phase.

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

## Phase 3.7 local implementation

- [x] Add WebSocket ticket authorization, connection tracking, and presence.
- [x] Persist authorized direct and group chat, message history, unread counts, receipts, preferences, and reports.
- [x] Keep message attachments in the existing private S3 bucket.
- [x] Publish idempotent rental and finance notifications through a transactional outbox.
- [x] Connect the existing messaging and notifications UI with reconnect and optimistic delivery.
- [ ] Verify regional API Gateway logging, Access Analyzer policy checks, and end-to-end AWS delivery after approval.
- [ ] Add paginated inbox and notification indexes, operational outbox redrive, and scheduled availability alerts before expanding the rollout.

## Phase 3.8 local implementation

- [x] Add Cognito-authenticated Bedrock Converse routes, strict validation, atomic quotas and model metrics.
- [x] Connect Concierge, recommendation opt-in, cover and price assistance, condition comparison and advisory moderation to the existing screens.
- [x] Persist user-owned AI history, preferences and short-lived recommendation cache.
- [ ] Verify both configured inference profiles, model ARNs and invocation eligibility using the approved AWS account. Review the SAM change set after approval.


## Phase 3.9 local implementation

- [x] Persist community posts, comments, reactions, follows, bookmarks, and author, club and book discussion feeds.
- [x] Enforce club membership, staff roles, ownership transfer, and private group messaging.
- [x] Persist challenge progress, leaderboard privacy, club events, reminders and transactional notifications.
- [x] Add human moderation, advisory Bedrock analysis, appeals and immutable moderation audit history.
- [x] Verify concurrency, privacy, isolation, pagination and persistence with DynamoDB Local.
- [ ] After approval, confirm the AWS profile and Bedrock permissions, review the change set for replacements, and verify live Cognito, S3, notification and scheduler behavior.

## Phase 3.10 administration and automated operations

- [x] Connect the existing admin screens to Cognito-checked APIs with confirmed, audited mutations and date-filtered CSV exports.
- [x] Persist incremental activity metrics and sandbox financial facts with source replay deduplication and bounded historical processing.
- [x] Automate request and reservation expiry, overdue detection, reminders, membership expiry and recent notification recovery.
- [x] Add operational metrics and alarms and document account provisioning, review and recovery.
- [ ] After deployment approval, verify the operator account, CloudFormation replacement status, model and stream access, alarms, signup gate and scheduled end-to-end operations in AWS.


## Phase 4.0

- [x] Harden session binding, request validation, signed reads, WebSocket ticket rates and renewal integrity.
- [x] Split routes and heavy bundles, measure production artifacts, audit dependencies, add CI and stage an inactive OIDC example.
- [x] Run automated regression checks, SAM lint/build and local browser QA.
- [ ] After approval, verify deployed Cognito, Bedrock, API Gateway, CloudWatch alarms and regional spend with the `bookmate` profile.


## Phase 5.0

- [x] Define private S3 and CloudFront hosting, production configuration, controlled release and rollback.
- [x] Add offline hosting verification and an inactive manual OIDC publishing example.
- [ ] Obtain deployment approval and valid `bookmate` AWS access, review change sets, publish, and run live acceptance and operational checks.

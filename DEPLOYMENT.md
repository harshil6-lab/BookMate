# BookMate deployment and recovery

## Local verification

Use Node.js 22, pnpm 10.34.3, AWS SAM CLI 1.175.0, and Java or Docker for DynamoDB Local. The local integration suite uses a disposable emulator. Run the commands from the repository root.

```powershell
Set-Location -LiteralPath 'V:\AIML(sub)\track 3\BookMate'
pnpm --version # Expected 10.34.3
pnpm install --frozen-lockfile
npm --prefix backend ci
pnpm typecheck
pnpm test
pnpm test:auth
pnpm test:realtime
pnpm build
npm --prefix backend run typecheck
npm --prefix backend test
pnpm audit --audit-level low
npm --prefix backend audit --audit-level low
$env:DYNAMODB_LOCAL_PORT = '8017'
docker run --rm -d --name bookmate-ci-dynamodb -p 127.0.0.1:8017:8000 amazon/dynamodb-local:3.3.2 -jar DynamoDBLocal.jar -inMemory -sharedDb
npm --prefix backend run test:integration
docker stop bookmate-ci-dynamodb
$env:Path = "$(Join-Path $PWD 'backend/node_modules/.bin');$env:Path"
sam validate --lint --template-file infrastructure/template.yaml --region ap-south-1
sam build --template-file infrastructure/template.yaml --parallel
```

Wait for the emulator to accept TCP connections if the integration command is run immediately after launch. The CI workflow waits automatically.

## Existing stack update after approval

Use a `bookmate` profile authorized in Mumbai and ensure the account's API Gateway regional CloudWatch role is configured. If your profile uses IAM Identity Center, authenticate via `aws sso login --profile bookmate`. Verify access and the current stack. Preserve approved origins, stage, model IDs/ARNs and alarm configuration. The following update prompts for change set approval. Execute only after reviewing replacements, deletions and the retained data resources.

```powershell
Set-Location -LiteralPath 'V:\AIML(sub)\track 3\BookMate'
$profile = 'bookmate'
$region = 'ap-south-1'
$stack = 'bookmate-dev'
aws sts get-caller-identity --profile $profile --region $region
if ($LASTEXITCODE) { throw 'AWS identity verification failed.' }
aws apigateway get-account --profile $profile --region $region --query cloudwatchRoleArn --output text
$rawParameters = aws cloudformation describe-stacks --stack-name $stack --profile $profile --region $region --query 'Stacks[0].Parameters' --output json
if ($LASTEXITCODE -or -not $rawParameters) { throw 'Could not read stack parameters.' }
$overrides = @(($rawParameters -join "`n") | ConvertFrom-Json | ForEach-Object { "$($_.ParameterKey)=$($_.ParameterValue)" })
$env:Path = "$(Join-Path $PWD 'backend/node_modules/.bin');$env:Path"
sam validate --lint --template-file infrastructure/template.yaml --region $region
if ($LASTEXITCODE) { throw 'SAM validation failed.' }
sam build --template-file infrastructure/template.yaml --parallel
if ($LASTEXITCODE) { throw 'SAM build failed.' }
sam deploy --template-file .aws-sam/build/template.yaml --stack-name $stack --profile $profile --region $region --resolve-s3 --capabilities CAPABILITY_IAM --confirm-changeset --parameter-overrides @overrides
```

The Admin table can optionally enable paid point-in-time recovery using `EnableAdditionalPointInTimeRecovery=true` in the same override list, replacing a previous value if set. Confirm the approved retention and budget first. Existing table protection remains in place. Review whether the CloudWatch alarm topic is subscribed and confirm the monitoring owner's delivery. Configure the static host's security headers as described in [SECURITY.md](SECURITY.md). Build the frontend with the live stack's public outputs and verify Cognito email delivery, browser CORS, WebSocket access, private media links and model access with two test readers and an authorized administrator.

## Bedrock model preflight

Verify the configured text and vision inference profiles in the approved account and source region before changing model configuration. Read each profile's destination model ARNs and add the source-region foundation-model ARN when required. Keep `AiTextFoundationArns` and `AiVisionFoundationArns` scoped to the verified profiles. The source template defaults are APAC Nova Micro for text and APAC Nova Lite for vision. Availability and entitlement must be checked in the target account. [Bedrock inference profiles](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles.html) · [Model access](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html)

```powershell
$region = 'ap-south-1'
$textModel = 'apac.amazon.nova-micro-v1:0'
$visionModel = 'apac.amazon.nova-lite-v1:0'
foreach ($model in @($textModel, $visionModel)) {
    aws bedrock get-inference-profile --profile bookmate --region $region --inference-profile-identifier $model --query 'models[].modelArn' --output table
    if ($LASTEXITCODE) { throw "Inference profile unavailable in the approved account: $model" }
}
```

This lookup checks configuration without invoking a model. After acceptance approval, use the deployed Concierge and an authorized synthetic cover photo to verify the Lambda role can call both profiles. Review token usage and throttling in CloudWatch. A historical unmanaged table from the realtime stack retry stays outside deployment. Use the current stack's `RealtimeTableName` output for operations.

## Optional GitHub OIDC

`.github/workflows/deploy-oidc.yml.example` is an inactive example. Before enabling it, configure the protected `bookmate-production` environment, manual reviewers and the repository environment variables `BOOKMATE_STACK_NAME`, `BOOKMATE_CHANGE_SET_ROLE` and `BOOKMATE_ARTIFACT_BUCKET`. Restrict the role trust policy to audience `sts.amazonaws.com` and subject `repo:OWNER/REPO:environment:bookmate-production`. Grant only packaging and change-set inspection/creation for the specific bucket and stack. Human-approved execution uses a separate authorized identity. The example passes `--no-execute-changeset`. [GitHub OIDC for AWS](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws)

## Recovery

- Start with the affected alarm, time window, API route and request ID. Follow CloudWatch logs into the relevant Lambda and confirm whether the write committed before retrying. Retry finance requests with the original idempotency key.
- Check the outbox and SQS DLQ before a redrive. Confirm the consumer is healthy, inspect the failed event metadata, and replay at a rate it can sustain. Durable event receipts protect replay. Avoid logging event bodies.
- Check the scheduled Lambda's last successful execution and bounded cursor after handler failures. Restore execution, then allow it to resume from that cursor. Reconcile durable records before any manual adjustment.
- Restore DynamoDB point-in-time data into a new table, validate counts, invariants and ledger totals, then plan a controlled cutover with CloudFormation references. Keep the original table until the cutover and recovery are verified.
- If a release misbehaves, roll back the application artifact or submit a change set using the previous known-good template. Check for table, bucket, queue and Cognito replacements before execution.


## Phase 5.0 public frontend release

`bookmate-web` in `ap-south-1` serves the frontend at `https://<distribution-domain>.cloudfront.net`. The API remains the existing `bookmate-dev` hackathon demonstration environment. Payments and payouts are sandbox simulations. Use the public URL for the demo with that understanding.

### Plan, approve and publish

Use AWS CLI v2, SAM CLI, PowerShell, Node.js 22 and pinned pnpm. If the `bookmate` profile uses IAM Identity Center, run `aws sso login --profile bookmate`. Supply the 12-digit account ID approved for this release. Run each apply command only after reviewing its proposed change set. On Windows, if your local policy blocks repository scripts, `Set-ExecutionPolicy -Scope Process RemoteSigned` applies to the current shell.

```powershell
Set-Location -LiteralPath 'V:\AIML(sub)\track 3\BookMate'
pnpm --version # Expected 10.34.3
pnpm install --frozen-lockfile
$accountId = Read-Host 'Approved 12-digit AWS account ID'
$target = @{ Profile = 'bookmate'; Region = 'ap-south-1'; ExpectedAccountId = $accountId }
$deploy = '.\scripts\Deploy-BookMateWeb.ps1'

& $deploy -Action Validate
& $deploy -Action Identity @target
$hosting = & $deploy -Action PlanHosting @target
$hosting.Changes | ConvertTo-Json -Depth 10
# After reviewing the hosting change set
& $deploy -Action ApplyChangeSet -ChangeSetArn $hosting.ChangeSetArn @target

$cors = & $deploy -Action PlanBackendCors @target
if ($cors.ChangeSetArn) { $cors.Changes | ConvertTo-Json -Depth 10 }
# After reviewing the separate CORS change set, if it has changes
if ($cors.ChangeSetArn) {
    (& $deploy -Action InspectChangeSet -ChangeSetArn $cors.ChangeSetArn @target) | ConvertTo-Json -Depth 8
    & $deploy -Action ApplyChangeSet -ChangeSetArn $cors.ChangeSetArn -ApproveCorsPermissionChanges @target
}

& $deploy -Action GetConfig @target
& $deploy -Action Release @target
& $deploy -Action Verify @target
```

CloudFormation plans the frontend separately. The CORS planner compares the stack parameter with API Gateway's live origin list. It plans a repair even if the stack parameter already lists CloudFront. It retrieves the stack's original packaged SAM template, preserves its Lambda artifact references and submits a fresh template for CloudFormation to process. An OpenAPI description change forces the existing HTTP API definition to be reapplied. The plan preserves existing origins and retains all other deployed parameters with `UsePreviousValue`, including Bedrock models/ARNs, limits and alarms. The media bucket and WebSocket authorizer consume the same `AllowedOrigins` parameter.

Planning stages a template in the existing regional SAM artifact bucket under `bookmate-cors/`. If the stack uses a different private deployment bucket, pass `-BackendArtifactBucket <approved-bucket-name>` to `PlanBackendCors`. The planning identity needs read access to the original template and live HTTP API, plus verified-owner access to stage and read the template in the artifact bucket. Review only the expected API, Lambda and media configuration changes before applying. After the update, `Verify` checks HTTP API health, the authenticated-route CORS preflight and media upload CORS. The first S3 release should follow the bucket creation by at least 15 minutes for versioning propagation. [CloudFormation change sets](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-changesets-create.html) · [S3 versioning](https://docs.aws.amazon.com/AmazonS3/latest/userguide/manage-versioning-examples.html)

The release command rebuilds from five validated public stack outputs. Hosting mode excludes dotenv files and other `VITE_*` variables. It publishes hashed assets first with one-year immutable caching, mutable public files with a five-minute cache, and `index.html` last with `no-store`. The script waits for invalidation of `/` and `/index.html`, then tests HTTPS, HTTP redirect, CloudFront security headers, deep linking, asset cache metadata, direct anonymous S3 denial, health API and media preflight. Save the shell version ID and source/artifact for every release. Static synchronization leaves previous hashed objects intact so cached clients and the previous shell can use them.

For the `bookmate-dev` CORS plan, the approval switch accepts conditional replacement only for `AdminFunctionRunOperationsPermission` and `CommunityFunctionEventReminderSweepPermission`. Each must be an `AWS::Lambda::Permission` modification whose only affected property is the dynamic `SourceArn` from its matching EventBridge rule. The matching rule must show `Replacement: False`. If either permission qualifies, the script displays its ID and asks the operator to type `APPROVE CORS PERMISSIONS`. Review the inspection output first. For a plan with no conditional permission changes, use the ordinary apply command without the switch. All other replacements and removals remain blocked.

### If the apply command blocks a change set

Use read-only inspection against the ARN from the blocked hosting or backend plan. It reports each logical resource ID, action, replacement flag, policy action and affected property names. It omits property values.

```powershell
$changeSetArn = Read-Host 'ARN from the blocked plan'
(& $deploy -Action InspectChangeSet -ChangeSetArn $changeSetArn @target) | ConvertTo-Json -Depth 8
```

An existing, available CORS change set can be inspected and applied by ARN without creating another plan. If the inspection lists only the two qualifying permission changes as `BlocksApply: true`, use:

```powershell
& $deploy -Action ApplyChangeSet -ChangeSetArn $changeSetArn -ApproveCorsPermissionChanges @target
```

Investigate any other blocked row against the deployed template before creating a revised plan. CloudFormation's `Conditional` flag means a replacement is possible at execution time. [CloudFormation replacement evaluation](https://docs.aws.amazon.com/AWSCloudFormation/latest/APIReference/API_ResourceChange.html)

### Frontend recovery

Keep the known-good shell and asset versions. To roll back, use an operator with `s3:GetObjectVersion` on the frontend bucket (and `s3:ListBucketVersions` if enumerating releases). The command promotes the selected previous shell to a new current version, invalidates the shell and verifies it.

```powershell
$knownGood = Read-Host 'Known-good index.html version ID'
& $deploy -Action Rollback -IndexVersionId $knownGood @target
```

If that release changed stable public paths such as `images/` or the favicon, restore the matching object versions or the saved static assets too. Invalidate only those changed paths after restoration. Noncurrent S3 versions expire after 30 days. Keep older known-good build artifacts outside this rollback window. Current hashed objects are retained. Review storage before any separate garbage-collection operation. For a failed CloudFormation update, inspect stack events, use its rollback and follow the recovery guidance above for data resources.

### Optional GitHub publishing

`.github/workflows/deploy-web-oidc.yml.example` remains inactive. After approval, configure environment `bookmate-web-production` with required reviewers, prevent self-review and restrict deployments to the protected `main` branch. Add environment variables `BOOKMATE_AWS_ACCOUNT_ID` and `BOOKMATE_WEB_PUBLISH_ROLE` as configuration values. Configure GitHub OIDC trust using audience `sts.amazonaws.com` and exact subject `repo:OWNER/REPO:environment:bookmate-web-production`. Instantiate the [publisher permissions example](infrastructure/hosting-publisher-policy.json) with the real account, bucket and distribution. Run IAM Access Analyzer policy validation and resolve findings before attaching it. Account-side policy validation is pending. The publisher needs stack read, asset upload and shell invalidation permissions. Hosting and backend change-set execution use a separate operator identity. Once protections exist, rename the example to `.yml` and dispatch it manually. [GitHub OIDC for AWS](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws) · [IAM policy validation](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-policy-validation.html)

### Live acceptance and operations

- Confirm Cognito email signup, verification, password recovery and session refresh. With two test readers, publish a listing and photo, request a rental, simulate payment, hand over, return, refund and submit both reviews. Verify sandbox membership changes and live chat delivery both ways, including a reconnect.
- Verify AI Concierge with the approved Bedrock model and a stocked catalog. Check a private club request, invitation, moderation action, and protected Admin operation. Confirm an ordinary reader cannot use Admin routes. Repeat the core checks on mobile over CloudFront.
- Use the approved existing SNS topic from `OperationsAlarmTopicArn`. Subscribe the on-call email, confirm the subscription and validate delivery with the operations owner. Configure a monthly AWS Budget after approval with 50%, 80% and 100% actual notifications and 100% forecast. Use the agreed account and cost-allocation tag scope. [SNS email subscriptions](https://docs.aws.amazon.com/sns/latest/dg/sns-email-notifications.html) · [AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html)
- Check `describe-continuous-backups` for each durable DynamoDB table. The source template enables PITR for users, books, listings, wishlists, rentals, realtime and community. The Admin table is opt-in. AI TTL-backed artifacts have no configured PITR. Confirm the deployed values, price additional recovery coverage before enabling it, and rehearse a restore to a new table. [DynamoDB PITR](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/PointInTimeRecovery.html)
- Provision administrators only through an authorized operator. Confirm the verified Cognito username and approved identity, then use `aws cognito-idp admin-add-user-to-group --user-pool-id <pool-id> --username <verified-username> --group-name Admin --profile bookmate --region ap-south-1`. The user must reauthenticate to obtain updated claims.

### Incremental hosting cost

Budget illustration in USD before allowances, credits and tax. For 20 GB served to viewers in India, 200,000 HTTPS requests of which 50,000 invoke the route function, and 1 GB of S3 storage including versions, a conservative planning estimate is about **$5/month**. This uses $0.109/GB of CDN transfer, $0.012 per ten thousand HTTPS requests, $0.10 per million function invocations and approximately $0.03/GB-month S3 storage plus origin request costs. The same assumptions give roughly **$46/month** at 200 GB and 2 million viewer requests. Actual charges depend on viewer geography, applicable AWS free allowances, request mix, origin misses and retained objects. There is no custom-domain, DNS or extra paid monitoring resource in the template. Confirm Mumbai pricing, allowances and account usage before approval. Existing backend and AI costs are separate. Additional logging at 1 GB/month would add about $0.50 at the AWS example ingestion rate before region-specific rates, storage, queries and allowances. [CloudFront pricing](https://aws.amazon.com/cloudfront/pricing/) · [India transfer example](https://aws.amazon.com/blogs/networking-and-content-delivery/implementing-granular-cost-analysis-for-multi-tenant-cloudfront-distributions/) · [S3 pricing](https://aws.amazon.com/s3/pricing/) · [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/)

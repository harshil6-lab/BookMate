# BookMate

BookMate is a book rental marketplace with Cognito authentication, DynamoDB-backed marketplace and rental data, and private S3 photographs. Rental payments, refunds, settlements, payouts and memberships simulate financial activity. Messaging, community moderation and account verification retain their existing demo behavior.

## Local verification

Use Node.js 22.12 or newer within the Node 22 line, pnpm 10.34.3, npm, and AWS SAM CLI. Run from the BookMate repository root.

```powershell
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm test:auth
pnpm build
npm --prefix backend ci
npm --prefix backend run typecheck
npm --prefix backend test
sam validate --lint --region ap-south-1 --template-file infrastructure/template.yaml
$env:Path = "$(Join-Path (Get-Location) 'backend/node_modules/.bin');$env:Path"
sam build --template-file infrastructure/template.yaml
```

Run `pnpm dev` for the frontend on port 8443 by default. SAM's native esbuild build works without Docker. With Docker running, use `sam local start-api --template .aws-sam/build/template.yaml` and `Invoke-RestMethod http://127.0.0.1:3000/health` for a local HTTP smoke test.

### DynamoDB Local integration tests

Download and extract [DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.DownloadingAndRunning.html). Run Java from the extracted directory in a separate terminal.

```powershell
java "-Djava.library.path=./DynamoDBLocal_lib" -jar DynamoDBLocal.jar -inMemory -sharedDb -port 8017 -disableTelemetry
```

From the repository root, run the rental integration suite. The test client only uses loopback, creates uniquely named in-memory tables, and removes them when the suite ends.

```powershell
$env:DYNAMODB_LOCAL_PORT = '8017'
npm --prefix backend run test:integration
```

## Cognito frontend configuration

Copy `.env.example` to `.env.local`. Set the following public values from the updated stack outputs and restart Vite.

| Variable | CloudFormation output |
| --- | --- |
| `VITE_API_BASE_URL` | `ApiBaseUrl`, including `/dev` for the existing stack |
| `VITE_AWS_REGION` | `AwsRegion` |
| `VITE_COGNITO_USER_POOL_ID` | `CognitoUserPoolId` |
| `VITE_COGNITO_CLIENT_ID` | `CognitoClientId` |

Register with a reachable email address and verify the code before signing in. Amplify Auth uses tab-scoped session storage, which survives a page refresh. Profile fields persist in DynamoDB under the Cognito subject. Complete onboarding again if your previous profile existed only in this browser. The updated rental screens require the Phase 3.6 API. The frontend uses the same four public variables.

SAM supplies table and bucket configuration to Lambda. The `AllowedOrigins` parameter configures API Gateway and S3 CORS. Set it to the exact browser origins that will use the API and image bucket.

### Optional development inventory

Run `npm --prefix backend run seed:marketplace` to preview three sample titles without contacting AWS. After deployment, an authorized operator may set `USERS_TABLE`, `BOOKS_TABLE`, `LISTINGS_TABLE` and `WISHLISTS_TABLE` from the corresponding stack outputs, set `BOOKMATE_SEED_OWNER` to a verified reader’s Cognito subject, and select the approved AWS profile and region. Run `npm --prefix backend run seed:marketplace -- --apply` to add private sample drafts. Conditional writes skip existing records, and the script leaves the samples unpublished. Review the copy details and add an approximate public pickup location before publishing.

## Windows tools

If pnpm is absent and Node's Corepack is available, run `corepack pnpm@10.34.3 --version` and replace `pnpm` in the commands above with `corepack pnpm@10.34.3`. The following commands install missing Windows tools on an x64 machine. Reopen PowerShell after installation.

```powershell
winget install --exact --id OpenJS.NodeJS.22
msiexec.exe /i https://awscli.amazonaws.com/AWSCLIV2-User.msi
$samInstaller = Join-Path $env:TEMP 'AWS_SAM_CLI_64_PY3.msi'
Invoke-WebRequest 'https://github.com/aws/aws-sam-cli/releases/latest/download/AWS_SAM_CLI_64_PY3.msi' -OutFile $samInstaller
Start-Process msiexec.exe -Wait -ArgumentList '/i', ('"{0}"' -f $samInstaller)
```

If Corepack is unavailable, install the pinned pnpm with `npm install --global pnpm@10.34.3`.

For optional Docker-based API emulation, install Docker Desktop from an administrator PowerShell. The x64 installer below uses the WSL 2 backend. Review the system requirements and license before installing.

```powershell
wsl --install
$dockerInstaller = Join-Path $env:TEMP 'Docker Desktop Installer.exe'
Invoke-WebRequest 'https://desktop.docker.com/win/main/amd64/Docker%20Desktop%20Installer.exe' -OutFile $dockerInstaller
Start-Process -FilePath $dockerInstaller -Wait -ArgumentList 'install', '--backend=wsl-2'
```

[AWS CLI installation](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) · [SAM CLI installation](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) · [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/)

## AWS profile and configuration

Use your organization's approved temporary credentials. If it uses IAM Identity Center, configure `bookmate` with the organization-provided sign-in details and the approved workload region. Use the installed CLI's full path if PowerShell cannot find `aws`.

```powershell
aws configure sso --profile bookmate
aws sso login --profile bookmate
$region = aws configure get region --profile bookmate
if (-not $region) { throw 'Set the approved workload region on the bookmate profile.' }
aws sts get-caller-identity --profile bookmate --region $region
aws bedrock list-foundation-models --profile bookmate --region $region
aws bedrock list-inference-profiles --profile bookmate --region $region
```

To inspect a specific model's regional, entitlement, and authorization status, use `aws bedrock get-foundation-model-availability --model-id <model-id> --profile bookmate --region $region`. Discovery does not invoke a model. [IAM Identity Center CLI configuration](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html) · [Bedrock model access](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html)

| Setting | Default | Purpose |
| --- | --- | --- |
| SAM `StageName` | `dev` | API stage and resource name suffix |
| SAM `AllowedOrigins` | `http://localhost:8443,http://127.0.0.1:8443` | Exact browser origins for API Gateway CORS and Lambda's `ALLOWED_ORIGINS` |
| SAM `LogRetentionDays` | `7` | Retention for API access and Lambda logs |

`.env.example` shows the Lambda variable. SAM injects it from template parameters and does not automatically load dotenv files. Use canonical origins with scheme, host, and optional non-default port. Keep AWS credentials in the approved AWS credential provider.

## Rental and sandbox finance workflow

Use two separately verified readers to request and approve an available copy. The borrower completes sandbox checkout. The lender records the before-handover checklist and schedules pickup. On pickup day, the borrower can generate the QR and six-digit verification code. The lender records the return inspection. A deposit refund can be recorded after borrower confirmation or 24 hours, subject to an open dispute. Disputes are reviewed under **Admin → Disputes** by an authorized Cognito Admin who did not participate in the rental.

Reader Plus and Lender Pro activate, renew, and cancel independently. Cancellation keeps benefits through the paid term. Expiry takes effect on the recorded end date in India. Renewals are explicit sandbox actions. Billing and earnings use recorded activity and itemized sandbox invoices. A payout request reserves settled proceeds. An authorized Admin can record completion through the finance API. See the [rental and finance API contract](API_CONTRACTS.md#rental-and-sandbox-finance-routes).

## Deployment after approval

Confirm the target account and region. The deployment principal needs permissions for CloudFormation, artifact uploads to S3, the template resources, and passing the Lambda role. Initial SAM artifact setup can create or reuse its managed S3 bucket. Use one BookMate stack per stage in each account and region, since resource names include the stage.

Run from the repository root after approval. Set `$origins` to the exact frontend origins for that environment. Review the change set before accepting it.

```powershell
$region = 'ap-south-1'
$origins = 'http://localhost:8443,http://127.0.0.1:8443'
aws sts get-caller-identity --profile bookmate --region $region
if ($LASTEXITCODE) { throw 'AWS identity check failed.' }
npm --prefix backend ci
if ($LASTEXITCODE) { throw 'Backend dependency installation failed.' }
$env:Path = "$(Join-Path (Get-Location) 'backend/node_modules/.bin');$env:Path"
sam validate --lint --region $region --template-file infrastructure/template.yaml
if ($LASTEXITCODE) { throw 'SAM validation failed.' }
sam build --template-file infrastructure/template.yaml
if ($LASTEXITCODE) { throw 'SAM build failed.' }
sam deploy --template-file .aws-sam/build/template.yaml --stack-name bookmate-dev --profile bookmate --region $region --resolve-s3 --capabilities CAPABILITY_IAM --confirm-changeset --parameter-overrides "StageName=dev" "AllowedOrigins=$origins" "LogRetentionDays=7"
if ($LASTEXITCODE) { throw 'SAM deploy failed.' }
$healthUrl = aws cloudformation describe-stacks --stack-name bookmate-dev --profile bookmate --region $region --query "Stacks[0].Outputs[?OutputKey=='HealthUrl'].OutputValue | [0]" --output text
Invoke-RestMethod -Uri $healthUrl
aws cloudformation describe-stacks --stack-name bookmate-dev --profile bookmate --region $region --query "Stacks[0].Outputs" --output table
```

For Phase 3.6, check that the change set preserves the existing API, health Lambda, Cognito pool and client, marketplace tables, and S3 bucket. Expect the rental table, Lambda, function role, log group, protected routes and Lambda invoke permissions, plus a marketplace Lambda and role update. Review the two affected IAM policies and run IAM Access Analyzer validation under the approved profile. Cognito’s default email delivery is suitable for development and subject to service quotas. Use an authorized AWS operator to assign `Admin` to an already verified user. Public registration grants reader capabilities, including borrowing and lending. The optional `Reader` group is available for explicitly managed membership.

```powershell
$pool = aws cloudformation describe-stacks --stack-name bookmate-dev --region $region --profile bookmate --query "Stacks[0].Outputs[?OutputKey=='CognitoUserPoolId'].OutputValue | [0]" --output text
aws cognito-idp admin-add-user-to-group --user-pool-id $pool --username '<verified-user-email>' --group-name Admin --region $region --profile bookmate
```

Sign out and back in after changing group membership to receive a new access token. The Cognito pool is retained and has deletion protection. [Cognito group administration](https://docs.aws.amazon.com/cli/latest/reference/cognito-idp/admin-add-user-to-group.html) · [Amplify session management](https://docs.amplify.aws/javascript/frontend/auth/manage-user-sessions/)

See [architecture](ARCHITECTURE.md), [API contracts](API_CONTRACTS.md), [database scope](DATABASE.md), and [verification status](IMPLEMENTATION_STATUS.md).

# BookMate hackathon demo

- Website — [CloudFront](https://d1lgxn99okjsj5.cloudfront.net)
- AWS environment — `bookmate-dev` and `bookmate-web` in `ap-south-1`, using the `bookmate` profile.
- Cognito, API Gateway, Lambda, DynamoDB, private S3, WebSocket messaging and Bedrock are deployed integrations. A live feature earns a pass only after that feature is exercised against the deployed environment.
- Checkout, deposits, refunds, settlements, payouts and memberships simulate money movements. Use demo readers and licensed display materials. Ask nobody for a real card, bank account, or payment PIN.

## Prepare three accounts after approval

| Account | Setup | Expected access |
| --- | --- | --- |
| Borrower | Register with one organizer-controlled inbox, verify email, and complete a reader profile. | Reader, without the Admin group. |
| Lender | Register separately with another organizer-controlled inbox, verify email, and complete a reader profile. | Reader, without the Admin group. Owns the seeded copies and club. |
| Administrator | Register and verify a separate organizer-controlled inbox. An authorized operator assigns Admin to the verified user's Cognito username. | Reader and Admin. Keep this session separate from the rental. |

Use separate browser profiles. Store credentials in the team's password manager and enter them only in the sign-in page or masked seed prompt. Keep credentials, verification codes, handover codes, token exports and session recordings out of shared files. Use the standard Cognito sign-up flow for verification. Assign the group only after checking the account, region, pool, and exact verified username. [Cognito user management](https://docs.aws.amazon.com/cognito/latest/developerguide/managing-users.html)

```powershell
$account = Read-Host 'Approved 12-digit AWS account'
$config = & .\scripts\Deploy-BookMateWeb.ps1 -Action GetConfig -ExpectedAccountId $account
$adminUsername = Read-Host 'Verified demo administrator Cognito username'
# Run this write only after account creation and role assignment are approved.
aws cognito-idp admin-add-user-to-group --user-pool-id $config.VITE_COGNITO_USER_POOL_ID --username $adminUsername --group-name Admin --profile bookmate --region ap-south-1
```

Have the administrator sign in again after assignment. Inspect read-only group membership using `aws cognito-idp admin-list-groups-for-user` for each verified username. Use the same pool, profile and region as above. Provisioning and credential collection are separate from the public acceptance runner.

## Demo fixtures

Dry runs require no AWS access. They print three sample listings with rental prices of ₹12, ₹15, and ₹18 per day, refundable sandbox deposits, one reading club, a discussion and a reading challenge. Nothing is written.

```powershell
.\scripts\Invoke-BookMateDemoSeed.ps1
# Optional dry run with local photograph validation
.\scripts\Invoke-BookMateDemoSeed.ps1 -ImageDirectory 'C:\path\to\authorized-demo-photos'
```

Use organizer-taken or otherwise authorized JPEGs of the actual demo copies. Supply `blue-umbrella.jpg`, `jungle-book.jpg`, and `letters-from-a-stoic.jpg` at up to 2 MiB each. Keep faces, addresses and personal information out of photos. The backend validates and normalizes uploads before making the listing photo available. The script uses the lender's Cognito session and the same API and private presigned upload flow as the application. A reused lender and batch keep the same record IDs. Existing listings are left untouched and community creation replays use stable IDs. Incomplete uploads remain in private staging and expire under the existing S3 lifecycle rule.

After explicit publication approval, load the five public configuration values from the approved stack. Supply the verified lender's Cognito `sub`, visible to the authorized operator in the Cognito user record. Keep the batch unchanged for retries.

```powershell
$config = & .\scripts\Deploy-BookMateWeb.ps1 -Action GetConfig -ExpectedAccountId $account
foreach ($variable in $config.PSObject.Properties) {
    [Environment]::SetEnvironmentVariable($variable.Name, [string]$variable.Value, 'Process')
}
$subject = Read-Host 'Approved lender Cognito subject'
$email = Read-Host 'Approved demo lender email'
.\scripts\Invoke-BookMateDemoSeed.ps1 -Apply -ApprovePublish -Owner $subject -Email $email -Batch hackathon-v1 -ImageDirectory 'C:\path\to\authorized-demo-photos'
```

## Acceptance checklist

Run the read-only public checks first. The optional Chromium pass also records browser errors and checks horizontal overflow and page navigation at 390, 768 and 1,280 pixels. Point the environment variables at an existing Playwright Core installation and Edge or Chromium. The browser runner does not log in or send write requests.

```powershell
node .\scripts\check-demo.mjs
$env:BOOKMATE_PLAYWRIGHT_MODULE = 'C:\path\to\playwright-core\index.mjs'
$env:BOOKMATE_CHROMIUM_PATH = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node .\scripts\check-demo.mjs --browser
```

After explicit approval for live accounts and writes, record the environment, tester role, timestamp, outcome, and relevant request or reference ID for each row. Keep private data and codes out of screenshots.

| Flow | Steps and expected result |
| --- | --- |
| Registration and identity | Register the borrower in a fresh browser profile, receive and verify the email code, finish onboarding, sign out, and sign in again. Reload and confirm the reader session is restored. The reader cannot open Admin. |
| Listing and 3D | Lender posts a distinctly labeled acceptance listing with an authorized photo, category, price and deposit. Borrower finds it through marketplace search, opens inspection, rotates with the keyboard, and closes the dialog. Check the basic cover view with WebGL disabled. |
| Request and checkout | Borrower requests valid dates. Lender sees the same request, accepts it, and the app reserves the copy. Borrower checks out once and confirms there is one sandbox charge and one receipt. |
| Handover and messaging | Open the rental chat in both sessions. Send a unique message and confirm it reaches the other session without reload. Observe rental notifications, then reconnect one browser and verify the message remains. Schedule handover for the current India business day and enter the borrower’s short-lived code from the lender session. Both sessions show Active. |
| Return, refund and reviews | Borrower starts the return. Lender records the condition, borrower confirms, and lender records the sandbox refund and settlement. Each account submits one review. Check the completion state, separate deposit/refund entries and visibility of both reviews. |
| Bedrock and marketplace | Ask Concierge for a recommendation that matches at least one seeded title, then ask for an unstocked book. Inspect the advice and verify it against current inventory. Run cover analysis using an approved image in the listing wizard. Confirm any suggested metadata before saving. Check the recommendations page with a completed reader profile. |
| Community | Open the seeded club and post, join as borrower, reply and join the challenge. Verify persistence on reload. Create a private demo club only if that write is approved, confirm a non-member cannot see private posts, then accept a join request. |
| Admin and operations | Confirm the separate administrator can open the dashboard, filter analytics and see an audit event for an approved action on demo data. Check the most recent scheduled Lambda invocation/error metrics and existing CloudWatch log entries for `AdminFunction` and `CommunityFunction`. Use the physical function names from stack resources and a time window covering at least two 15-minute intervals. Avoid invoking the schedules manually or changing non-demo accounts. |
| Frontend and CORS | Run the public checker. Inspect navigation and the rental flow on desktop and mobile, including the console, the CORS preflight for authenticated routes, and media previews. A local branding fix needs an approved frontend release before it can appear on the deployed URL. |

## Five-minute walkthrough

| Time | Demonstrate |
| --- | --- |
| 0:00–0:40 | Show the marketplace, filter to a seeded title, and open its 3D inspection. State that the listing comes from the live demo catalogue. |
| 0:40–1:30 | Switch between ready borrower and lender sessions. Request and accept dates, then show the sandbox itemization at checkout. |
| 1:30–2:30 | Send a rental chat message and show the recipient notification. Show how handover starts the loan without displaying the one-time code on the shared screen. |
| 2:30–3:15 | Use a second, pre-rehearsed rental to show completed return, refundable deposit, settlement and mutual reviews. Identify this example as previously rehearsed. |
| 3:15–4:20 | Ask Concierge for a stocked title and open the suggested listing. Show the cover-analysis result and seeded club/challenge. |
| 4:20–5:00 | Switch to a separate Admin profile. Show analytics and one audited demo action, then close by identifying the sandbox financial flows. |

If a live service fails during the demonstration, show a previously verified result and identify it as earlier evidence. A local fixture can illustrate the flow with simulated AWS boundaries. Use its label on screen.


## Verified readiness

As of 20 December 2026 (India time), the hosted public HTTP checks passed, including security headers, cache metadata, API health, approved-origin CORS and denial of anonymous `/me`. Edge checked seven public or unauthenticated routes at 390, 768 and 1,280 pixels without console errors or overflow. The deployed title predates the BookMate branding update. The updated local build displays BookMate.

The full rental journey, messaging, membership, Concierge, community and Admin passed with local fixtures. Live Cognito, private S3 uploads, WebSocket delivery, Bedrock and scheduled operations still need the approved test accounts and write authorization. Keep those rows pending in the live checklist until the corresponding checks run. The [README](README.md) is the submission overview, and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md#phase-62-submission-verification) records the final local verification.

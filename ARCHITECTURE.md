# BookMate architecture

The React and Vite frontend uses Amplify Auth to sign in directly to a Cognito User Pool with SRP. The public app client has no secret. Cognito sends confirmation and reset codes by email and issues access, ID, and rotating refresh tokens. The SDK manages those tokens in tab-scoped storage. The authenticated API client sends the access token, refreshes it when needed, and retries an unauthorized identity read once.

The React frontend continues to use browser-local demo data for marketplace operations. The existing HTTP API routes public `GET /health` and JWT-protected `GET /me` to separate Node.js 22 Lambdas using payload format 2.0. Lambda checks the verified claims before deriving the stable subject and roles. Cognito administrative operations control membership in `Admin`. The browser opens the existing admin sandbox only when `/me` returns that role. Sandbox actions still affect local demo data.

API Gateway handles browser preflight with the same origin allowlist passed to Lambda. The public health route checks process liveness without connecting to downstream services. SAM gives API Gateway permission to invoke the function for this route. The Lambda role can write streams and events in the health log group. API access logs and Lambda logs default to seven days of retention. The HTTP API has a 10 requests per second steady-state limit and a burst limit of 20.

`backend/src/handlers` holds Lambda entry points. `config` reads deployment settings, `middleware` supplies CORS and authorization checks, and `utils` provides request validation, JSON responses, errors, and logging. The frontend keys reader state and browser-local onboarding profiles by Cognito subject. Marketplace data still relies on the existing demo domain services. Add service and repository modules as application routes require them.

## Future integration points

- **Protected application routes** can reuse the existing Cognito JWT authorizer and role middleware for real administrative operations. The health route remains public.
- **DynamoDB** repositories can persist rentals and use conditional writes for reservation conflicts and transitions. Reuse the tested pure calculations in `src/money.ts` and the relevant state transitions in `src/rentalLifecycle.ts` when rental routes are added. Keep the browser demo services out of the Lambda bundle.
- **S3** can store private listing images with short-lived presigned upload and read URLs.
- **WebSockets** can use a separate API and connection registry for authorized notifications.
- **Bedrock** can sit behind a concierge service and use verified regional model or inference profile IDs. Access checks precede any inference.

Use modular AWS SDK for JavaScript v3 clients inside the service or repository that needs them. Bundle explicitly versioned clients with those functions. The current health handler has no AWS service call and needs no installed SDK client. [AWS Lambda TypeScript handlers](https://docs.aws.amazon.com/lambda/latest/dg/typescript-handler.html) · [SAM esbuild integration](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-using-build-typescript.html) · [SAM HTTP API](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-resource-httpapi.html)

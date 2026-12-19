# BookMate architecture

The React and Vite frontend uses Amplify Auth to sign in directly to a Cognito User Pool with SRP. The public app client has no secret. Cognito sends confirmation and reset codes by email and issues access, ID, and rotating refresh tokens. The SDK manages those tokens in tab-scoped storage. The authenticated API client sends the access token, refreshes it when needed, and retries an unauthorized identity read once.

The existing HTTP API routes public health to its original Lambda and sends marketplace and identity requests to a Node.js 22 Lambda. Private routes use the existing Cognito JWT authorizer. Lambda derives the stable subject and roles from verified claims, and Cognito administrators control membership in `Admin`. The existing administration workspace still acts on browser-local demo data.

API Gateway handles browser preflight with the same origin allowlist passed to Lambda. The public health route checks process liveness without connecting to downstream services. SAM gives API Gateway permission to invoke the function for this route. The Lambda role can write streams and events in the health log group. API access logs and Lambda logs default to seven days of retention. The HTTP API has a 10 requests per second steady-state limit and a burst limit of 20.

`backend/src/marketplace` holds the route dispatcher, field validation, DynamoDB repository and S3 adapter. The repository persists profiles, editions, physical copies and wishlists. The image adapter issues an owner-scoped S3 POST policy, validates and re-encodes the upload, and signs reads only after a visibility check. The Lambda role covers the four tables, their required indexes, its CloudWatch group and the image staging and validated prefixes. The private bucket enforces HTTPS, uses SSE-S3, and blocks public access.

The frontend maps API records to the existing Book and Reader components. It keeps CSS book cards lightweight and loads Three.js only when the detailed model opens. It refreshes signed URLs while active. The listing wizard autosaves unfinished input on the device and can store a reviewed copy as a private cloud draft. Rentals, payments, messaging, community and moderation remain simulations.

## Future integration points

- **Protected application routes** can reuse the existing Cognito JWT authorizer and role middleware for real administrative operations. The health route remains public.
- **DynamoDB** repositories can persist rentals and use conditional writes for reservation conflicts and transitions. Reuse the tested pure calculations in `src/money.ts` and the relevant state transitions in `src/rentalLifecycle.ts` when rental routes are added. Keep the browser demo services out of the Lambda bundle.
- **Image cleanup** can reconcile validated objects with live profile and listing references before removing unreferenced media.
- **WebSockets** can use a separate API and connection registry for authorized notifications.
- **Bedrock** can sit behind a concierge service and use verified regional model or inference profile IDs. Access checks precede any inference.

Use modular AWS SDK for JavaScript v3 clients inside the service or repository that needs them. Bundle explicitly versioned clients with those functions. The current health handler has no AWS service call and needs no installed SDK client. [AWS Lambda TypeScript handlers](https://docs.aws.amazon.com/lambda/latest/dg/typescript-handler.html) · [SAM esbuild integration](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-using-build-typescript.html) · [SAM HTTP API](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-resource-httpapi.html)

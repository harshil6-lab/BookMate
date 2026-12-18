# BookMate API contract

## GET /health

The public liveness route takes no parameters or request body. Call it at `{ApiBaseUrl}/health`, where the SAM output includes the configured stage. It responds with HTTP 200 and the following JSON.

```json
{
  "application": "BookMate",
  "apiVersion": "1.0.0",
  "status": "ok"
}
```

Responses from Lambda use `Content-Type: application/json; charset=utf-8` and `Cache-Control: no-store`. API Gateway handles CORS for configured origins. Requests from other origins receive no permission to read the response across origins.

Handler errors return an `error` object with `code`, `message`, and the API Gateway `requestId` when available. Handler codes are `INVALID_REQUEST` (400), `NOT_FOUND` (404), and `INTERNAL_ERROR` (500). API Gateway can reject unmatched routes or throttle traffic before Lambda, using its own response format.

## GET /me

Send `Authorization: Bearer <Cognito access token>`. The HTTP API authorizer verifies the signature, issuer, audience or client ID, expiry, and required `aws.cognito.signin.user.admin` scope. This scope comes from Cognito’s self-service sign-in flow and does not grant BookMate administrator permissions. Lambda checks `token_use=access`, issuer, client ID, expiry, and subject before returning identity.

```json
{
  "sub": "cognito-user-subject",
  "roles": ["reader"]
}
```

The subject is the stable account key. Signed `Admin` group membership adds `admin` to the role array. The API derives roles from authorizer claims and ignores client-provided roles. Contact details are available to the SPA from Cognito’s ID token.

A missing, expired, or wrong token can produce HTTP 401. A token without the route scope can produce HTTP 403. The authorizer can respond before Lambda, using the API Gateway error format. Lambda errors use the existing `error` envelope, and its responses use `Cache-Control: no-store`. [HTTP API JWT authorizers](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html)

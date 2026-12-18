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

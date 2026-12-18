import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda'

type JsonResponse = Required<Pick<APIGatewayProxyStructuredResultV2, 'statusCode' | 'body'>> & {
  headers: Record<string, string>
}

export class HttpError extends Error {
  readonly statusCode: number
  readonly code: string

  constructor(statusCode: number, code: string, message: string) {
    super(message)
    this.statusCode = statusCode
    this.code = code
  }
}

export function validateRoute(event: APIGatewayProxyEventV2, method: string, path: string) {
  if (event?.version !== '2.0' || !event.requestContext?.http || !event.headers) {
    throw new HttpError(400, 'INVALID_REQUEST', 'Invalid HTTP API request.')
  }
  if (event.requestContext.http.method !== method || (event.rawPath !== path && event.routeKey !== `${method} ${path}`)) {
    throw new HttpError(404, 'NOT_FOUND', 'Route not found.')
  }
}

export function json(statusCode: number, body: object, headers: Record<string, string>): JsonResponse {
  return { statusCode, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }, body: JSON.stringify(body) }
}

export function errorResponse(error: unknown, requestId: string | undefined, headers: Record<string, string>) {
  const issue = error instanceof HttpError ? error : new HttpError(500, 'INTERNAL_ERROR', 'An unexpected error occurred.')
  return json(issue.statusCode, { error: { code: issue.code, message: issue.message, requestId } }, headers)
}

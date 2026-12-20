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

export function readJsonBody(event: APIGatewayProxyEventV2, maxBytes = 24_000): unknown {
  if (!event.body || event.isBase64Encoded) throw new HttpError(400, 'INVALID_REQUEST', 'Send a JSON object.')
  if (Buffer.byteLength(event.body) > maxBytes) throw new HttpError(413, 'BODY_LIMIT', 'The request exceeds the size limit.')
  const contentType = event.headers?.['content-type']?.split(';', 1)[0].trim().toLowerCase()
  if (contentType && contentType !== 'application/json') throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send application/json.')
  try { return JSON.parse(event.body) as unknown }
  catch { throw new HttpError(400, 'INVALID_REQUEST', 'Send valid JSON.') }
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
  return { statusCode, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', ...headers }, body: JSON.stringify(body) }
}

export function errorResponse(error: unknown, requestId: string | undefined, headers: Record<string, string>) {
  const issue = error instanceof HttpError ? error : new HttpError(500, 'INTERNAL_ERROR', 'An unexpected error occurred.')
  return json(issue.statusCode, { error: { code: issue.code, message: issue.message, requestId } }, headers)
}

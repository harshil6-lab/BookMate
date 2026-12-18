import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { APIGatewayProxyEventV2 } from 'aws-lambda'
import { createHealthHandler } from '../src/handlers/health.ts'

const frontend = 'https://reading.example'
const health = createHealthHandler({ ALLOWED_ORIGINS: `${frontend},http://localhost:8443` })

function request(origin?: string): APIGatewayProxyEventV2 {
  return {
    version: '2.0',
    routeKey: 'GET /health',
    rawPath: '/health',
    rawQueryString: '',
    headers: origin ? { origin } : {},
    requestContext: {
      accountId: '123456789012', apiId: 'api', domainName: 'example.test', domainPrefix: 'example',
      http: { method: 'GET', path: '/dev/health', protocol: 'HTTP/1.1', sourceIp: '127.0.0.1', userAgent: 'test' },
      requestId: 'request-1', routeKey: 'GET /health', stage: 'dev', time: '', timeEpoch: 0,
    },
    isBase64Encoded: false,
  }
}

test('GET /health returns application, API version, and liveness as JSON', async () => {
  const response = await health(request())
  assert.equal(response.statusCode, 200)
  assert.equal(response.headers['content-type'], 'application/json; charset=utf-8')
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.deepEqual(JSON.parse(response.body), { application: 'BookMate', apiVersion: '1.0.0', status: 'ok' })
})

test('CORS allows only exact configured frontend origins', async () => {
  for (const origin of [frontend, 'http://localhost:8443']) {
    const response = await health(request(origin))
    assert.equal(response.headers['access-control-allow-origin'], origin)
    assert.equal(response.headers.vary, 'Origin')
  }
  for (const origin of [undefined, 'null', '*', `${frontend}.other`, `${frontend}/`]) {
    assert.equal((await health(request(origin))).headers['access-control-allow-origin'], undefined)
  }
  assert.equal((await createHealthHandler({})(request(frontend))).headers['access-control-allow-origin'], undefined)
})

test('malformed requests and unmatched routes return structured errors', async () => {
  const invalid = await health({ ...request(frontend), version: '1.0' })
  assert.equal(invalid.statusCode, 400)
  assert.equal(invalid.headers['access-control-allow-origin'], frontend)
  assert.equal(JSON.parse(invalid.body).error.code, 'INVALID_REQUEST')
  const unmatched = await health({ ...request(), routeKey: 'GET /other', rawPath: '/other' })
  assert.equal(unmatched.statusCode, 404)
  assert.equal(JSON.parse(unmatched.body).error.code, 'NOT_FOUND')
  const wrongMethod = request()
  wrongMethod.requestContext.http.method = 'POST'
  assert.equal((await health(wrongMethod)).statusCode, 404)
})

test('invalid configuration fails closed and keeps config and headers out of logs', async t => {
  const logger = t.mock.method(console, 'error', () => {})
  const response = await createHealthHandler({ ALLOWED_ORIGINS: 'https://invalid.example/path' })(request(frontend))
  assert.equal(response.statusCode, 500)
  assert.equal(response.headers['access-control-allow-origin'], undefined)
  assert.deepEqual(JSON.parse(response.body), {
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.', requestId: 'request-1' },
  })
  assert.equal(logger.mock.callCount(), 1)
  assert.deepEqual(logger.mock.calls[0].arguments[0], {
    level: 'error', event: 'http_request', requestId: 'request-1', route: 'GET /health', statusCode: 500,
  })
})

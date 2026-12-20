import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { APIGatewayProxyEventV2 } from 'aws-lambda'
import { S3Client } from '@aws-sdk/client-s3'
import { corsHeaders } from '../src/middleware/cors.ts'
import { createMediaStore } from '../src/marketplace/images.ts'
import { json, readJsonBody } from '../src/utils/http.ts'

test('JSON request limits reject oversized and unsupported input while accepting existing clients', () => {
  const event = (body: string, type?: string) => ({ body, headers: type ? { 'content-type': type } : {}, isBase64Encoded: false }) as APIGatewayProxyEventV2
  assert.deepEqual(readJsonBody(event('{"example":true}', 'application/json; charset=UTF-8')), { example: true })
  assert.deepEqual(readJsonBody(event('{}')), {})
  assert.throws(() => readJsonBody(event(JSON.stringify('Ã©'.repeat(20000)))), { statusCode: 413 })
  assert.throws(() => readJsonBody(event('{}', 'text/plain')), { statusCode: 415 })
  assert.throws(() => readJsonBody({ ...event('{}'), isBase64Encoded: true }), { statusCode: 400 })
})

test('CORS grants only configured origins and JSON responses disable sniffing and framing', () => {
  const trusted = 'https://frontend.example.test'
  const allowed = new Set([trusted])
  const allowedHeaders = corsHeaders(trusted, allowed)
  const deniedHeaders = corsHeaders('https://another.example.test', allowed)
  assert.equal(allowedHeaders['access-control-allow-origin'], trusted)
  assert.equal(deniedHeaders['access-control-allow-origin'], undefined)
  const response = json(200, { active: true }, {})
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.equal(response.headers['x-content-type-options'], 'nosniff')
  assert.equal(response.headers['x-frame-options'], 'DENY')
})

test('private media is signed for a shorter interval with a no-store response override', async () => {
  const client = new S3Client({ region: 'ap-south-1', credentials: { accessKeyId: 'LOCALTEST', secretAccessKey: 'LOCALTEST' } })
  try {
    const media = createMediaStore('bookmate-fixture', client)
    const restricted = new URL(await media.read('images/rentals/rental/reader/before/sample.jpg'))
    const catalog = new URL(await media.read('images/reader/front/sample.jpg'))
    assert.equal(restricted.searchParams.get('X-Amz-Expires'), '300')
    assert.equal(restricted.searchParams.get('response-cache-control'), 'private, no-store')
    assert.equal(catalog.searchParams.get('X-Amz-Expires'), '600')
  } finally { client.destroy() }
})

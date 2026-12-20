import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { createMeHandler } from '../src/handlers/me.ts'
import { requirePrincipal, requireRole, selfServiceScope } from '../src/middleware/authorization.ts'

const config = { issuer: 'https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_example', clientId: 'spa-client' }
const me = createMeHandler({ COGNITO_ISSUER: config.issuer, COGNITO_CLIENT_ID: config.clientId })

function event(overrides: Record<string, string | string[]> = {}): APIGatewayProxyEventV2WithJWTAuthorizer {
  return {
    version: '2.0', routeKey: 'GET /me', rawPath: '/me', rawQueryString: '', headers: {},
    requestContext: {
      accountId: '123456789012', apiId: 'example', domainName: 'example.test', domainPrefix: 'example',
      http: { method: 'GET', path: '/dev/me', protocol: 'HTTP/1.1', sourceIp: '127.0.0.1', userAgent: 'test' },
      requestId: 'request-me', routeKey: 'GET /me', stage: 'dev', time: '', timeEpoch: 0,
      authorizer: { jwt: { scopes: [selfServiceScope], claims: {
        sub: 'stable-sub', token_use: 'access', iss: config.issuer, client_id: config.clientId,
        exp: String(Math.floor(Date.now() / 1000) + 60), ...overrides,
      } } },
    },
    isBase64Encoded: false,
  }
}

test('GET /me grants verified access tokens reader capabilities and ignores client roles', async () => {
  const request = event({ 'cognito:groups': ['Reader', 'Other'] })
  request.headers['x-role'] = 'Admin'
  request.body = '{"roles":["admin"]}'
  const response = await me(request)
  assert.equal(response.statusCode, 200)
  assert.deepEqual(JSON.parse(response.body), { sub: 'stable-sub', roles: ['reader'] })
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.deepEqual(JSON.parse((await me(event())).body).roles, ['reader'])
})

test('only exact Admin group membership grants administrator privileges', async () => {
  for (const claim of [['Reader', 'Admin'], '["Reader","Admin"]', '[Reader, Admin]', 'Admin']) {
    assert.deepEqual(JSON.parse((await me(event({ 'cognito:groups': claim }))).body).roles, ['reader', 'admin'])
  }
  const ordinary = requirePrincipal(event({ 'cognito:groups': '[reader,admin,SuperAdmin]' }), config)
  assert.throws(() => requireRole(ordinary, 'admin'), { statusCode: 403, code: 'FORBIDDEN' })
})

test('unauthenticated requests, ID tokens, expired claims and other issuers or clients fail closed', async () => {
  const missing = event()
  Reflect.deleteProperty(missing.requestContext, 'authorizer')
  for (const request of [missing, event({ token_use: 'id' }), event({ exp: '0' }), event({ sub: '' }),
    event({ iss: 'https://other.example' }), event({ client_id: 'wrong' })]) {
    assert.equal((await me(request)).statusCode, 401)
  }
})

test('an otherwise valid access token without the route scope receives 403', async () => {
  const request = event()
  request.requestContext.authorizer.jwt.scopes = []
  const response = await me(request)
  assert.equal(response.statusCode, 403)
  assert.equal(JSON.parse(response.body).error.code, 'FORBIDDEN')
})


test('authorization fails closed with an absent issuer or client and malformed group metadata', () => {
  const request = event({ 'cognito:groups': '[Reader, Admin, "Incomplete]' })
  assert.deepEqual(requirePrincipal(request, config).roles, ['reader'])
  assert.throws(() => requirePrincipal(request, { ...config, issuer: '' }), { statusCode: 401 })
  assert.throws(() => requirePrincipal(request, { ...config, clientId: '' }), { statusCode: 401 })
})

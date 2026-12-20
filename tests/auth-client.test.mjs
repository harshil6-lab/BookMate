import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAuthenticatedClient } from '../src/auth/apiClient.ts'
import { strongPassword, verifiedIdentity } from '../src/auth/identity.ts'

test('authenticated API keeps the stage path and retries an expired access token once', async () => {
  const requests = []
  const client = createAuthenticatedClient('https://api.example/dev', async refresh => refresh ? 'refreshed' : 'expired', async (url, options) => {
    requests.push([url.href, options.headers.get('Authorization'), options.redirect])
    return requests.length === 1 ? new Response('', { status: 401 }) : Response.json({ sub: 'reader' })
  })
  assert.deepEqual(await client('/me'), { sub: 'reader' })
  assert.deepEqual(requests, [
    ['https://api.example/dev/me', 'Bearer expired', 'error'],
    ['https://api.example/dev/me', 'Bearer refreshed', 'error'],
  ])
})

test('authenticated client rejects escaped routes, missing tokens and forbidden responses', async () => {
  const anonymous = createAuthenticatedClient('https://api.example/dev', async () => undefined, () => assert.fail('unexpected request'))
  await assert.rejects(anonymous('/../outside'), /Invalid API route/)
  await assert.rejects(anonymous('/me'), { status: 401 })
  const denied = createAuthenticatedClient('https://api.example/dev', async refresh => {
    assert.equal(refresh, false)
    return 'token'
  }, async () => new Response('', { status: 403 }))
  await assert.rejects(denied('/me'), { status: 403 })
})

test('account identities are matched by Cognito sub and roles come from the API only', () => {
  const claims = { sub: 'subject', email: 'reader@example.com', emailVerified: true, roles: ['admin'] }
  assert.deepEqual(verifiedIdentity({ sub: 'subject', roles: ['reader'] }, claims), {
    id: 'subject', email: 'reader@example.com', roles: ['reader'],
  })
  assert.throws(() => verifiedIdentity({ sub: 'other', roles: ['reader', 'admin'] }, claims), /identity/)
  assert.throws(() => verifiedIdentity({ sub: 'subject', roles: ['reader'] }, { ...claims, emailVerified: false }), /identity/)
})

test('signup and recovery password validation matches the deployed pool policy', () => {
  assert.equal(strongPassword('Reading@1234'), true)
  for (const value of ['Short1!', 'reading@1234', 'READING@1234', 'Reading!more', 'Reading12345']) {
    assert.equal(strongPassword(value), false)
  }
})


test('a cancelled request neither reads a session nor sends an API request', async () => {
  const controller = new AbortController()
  controller.abort()
  let lookups = 0
  let requests = 0
  const request = createAuthenticatedClient('https://api.example.test/dev', async () => { lookups++; return 'test-token' },
    async () => { requests++; return Response.json({}) })
  await assert.rejects(request('/me', { signal: controller.signal }), { name: 'AbortError' })
  assert.equal(lookups, 0)
  assert.equal(requests, 0)
})

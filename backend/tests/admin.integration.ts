import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import type { APIGatewayProxyEventV2WithJWTAuthorizer, DynamoDBStreamEvent } from 'aws-lambda'
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb'
import { marshall } from '@aws-sdk/util-dynamodb'
import { createAdminHandler, csvCell } from '../src/admin/http.ts'
import { createAnalytics, rentalFacts } from '../src/admin/analytics.ts'
import { createAdminStore, type Tables } from '../src/admin/store.ts'
import { createDelivery, recoverOutbox } from '../src/admin/operations.ts'
import { createRentalStore } from '../src/rentals/store.ts'
import { createRentalService } from '../src/rentals/service.ts'
import { createRealtimeStore } from '../src/realtime/store.ts'
import { createOutboxHandler } from '../src/realtime/outbox.ts'
import { restrictionKey, settingsKey, type AdminCommand } from '../src/domain/admin.ts'
import type { Rental } from '../src/domain/rentalLifecycle.ts'
import type { AccountRow } from '../src/rentals/records.ts'
import type { ListingRecord } from '../src/marketplace/model.ts'

const port = Number(process.env.DYNAMODB_LOCAL_PORT)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Set DYNAMODB_LOCAL_PORT to a running DynamoDB Local port.')
const raw = new DynamoDBClient({ endpoint: `http://127.0.0.1:${port}`, region: 'ap-south-1',
  credentials: { accessKeyId: 'LOCALTEST', secretAccessKey: 'LOCALTEST' } })
const client = DynamoDBDocumentClient.from(raw, { marshallOptions: { removeUndefinedValues: true } })
const id = randomUUID()
const tables: Tables = { admin: `admin-${id}`, engine: `engine-${id}`, community: `community-${id}`,
  realtime: `realtime-${id}`, users: `users-${id}`, listings: `listings-${id}`, ai: `ai-${id}` }
const created: string[] = []
before(async () => {
  for (const [source, name] of Object.entries(tables)) {
    const keys = ['users', 'listings'].includes(source) ? ['id'] : ['pk', 'sk']
    await raw.send(new CreateTableCommand({ TableName: name, BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: keys.map(AttributeName => ({ AttributeName, AttributeType: 'S' })),
      KeySchema: keys.map((AttributeName, index) => ({ AttributeName, KeyType: index ? 'RANGE' : 'HASH' })) }))
    created.push(name)
  }
})
after(async () => { try { await Promise.all(created.map(TableName => raw.send(new DeleteTableCommand({ TableName })))) } finally { raw.destroy() } })
const store = createAdminStore(tables, client)
const rentalStore = createRentalStore({ engine: tables.engine, users: tables.users, listings: tables.listings }, client)
const now = new Date('2026-12-20T03:00:00.000Z')
const rentals = createRentalService(rentalStore, () => now)
const issuer = 'https://cognito.example.test/readers'
const clientId = 'client-fixture'
const env = { COGNITO_ISSUER: issuer, COGNITO_CLIENT_ID: clientId, ALLOWED_ORIGINS: 'https://frontend.example.test' }
const api = createAdminHandler({
  store, rentals, clock: () => now, env,
  reviewPost: async () => ({ state: 'Hidden' }), reviewChat: async () => ({ reviewed: true }),
})
function request(route: string, subject: string, options: {
  admin?: boolean; token?: string; query?: Record<string, string>; params?: Record<string, string>; payload?: object
} = {}) {
  return api({ version: '2.0', routeKey: route, headers: {}, body: options.payload ? JSON.stringify(options.payload) : undefined,
    queryStringParameters: options.query, pathParameters: options.params, requestContext: { http: { method: route.split(' ')[0] }, requestId: randomUUID(),
      authorizer: { jwt: { claims: { sub: subject, token_use: options.token ?? 'access', iss: issuer, client_id: clientId,
        exp: Math.floor(Date.now() / 1000) + 300, 'cognito:groups': options.admin ? 'Admin' : 'Reader' },
        scopes: ['aws.cognito.signin.user.admin'] } } } } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer)
}
const run = (actor: string, command: AdminCommand | object, operationId = randomUUID(), confirmed = true) =>
  request('POST /admin/commands', actor, { admin: true, payload: { command, reason: 'Reviewed the sandbox record.', confirmed, operationId } })
const register = (id: string) => client.send(new PutCommand({ TableName: tables.users, Item: { id, version: 1, createdAt: now.toISOString(),
  profile: { name: 'Test reader', city: 'Pune', categories: [] }, privateField: 'SHOULD_NOT_EXPOSE' } }))

test('administrator authorization rejects reader and ID-token claims, forged role actions and missing confirmation', async () => {
  const actor = randomUUID()
  assert.equal((await request('GET /admin/records', actor, { query: { section: 'users' } })).statusCode, 403)
  assert.equal((await request('GET /admin/records', actor, { admin: true, token: 'id', query: { section: 'users' } })).statusCode, 401)
  assert.equal((await run(actor, { kind: 'user.promote', id: actor, role: 'Admin' })).statusCode, 400)
  assert.equal((await run(actor, { kind: 'config.update', id: 'rentalsOpen', enabled: false }, randomUUID(), false)).statusCode, 400)
  assert.equal((await run(actor, { kind: 'user.status', id: actor, suspended: true })).statusCode, 403)
})

test('restrictions persist and local actions record a single independent audit with correlation', async () => {
  const admin = randomUUID(), target = randomUUID(), key = randomUUID()
  await register(target)
  const command = { kind: 'user.status', id: target, suspended: true } as const
  assert.equal((await run(admin, command, key)).statusCode, 200)
  assert.equal((await run(admin, command, key)).statusCode, 200)
  assert.equal((await run(admin, { ...command, suspended: false }, key)).statusCode, 409)
  assert.equal((await store.records.get<{ restricted: boolean }>(restrictionKey(target)))?.restricted, true)
  const audits = (await store.query<{ id: string; actor: string; reason: string; correlation: string; outcome: string }>('admin', 'ADMIN-AUDIT', 'EVENT#')).items
  const matches = audits.filter(item => item.id === `${key}-Applied`)
  assert.equal(matches.length, 1)
  assert.equal(matches[0].actor, admin)
  assert.equal(matches[0].reason, 'Reviewed the sandbox record.')
  assert.match(matches[0].correlation, /^[a-f0-9-]{36}$/)
  const display = await request('GET /admin/records', admin, { admin: true, query: { section: 'users' } })
  assert.ok(!display.body.includes('SHOULD_NOT_EXPOSE'))
})

test('a concurrent immutable fact is counted once, and stream replay and backfill agree', async () => {
  const analytics = createAnalytics(store, () => now)
  const uniqueMetric = `fixture-${randomUUID()}`
  await Promise.all(Array.from({ length: 5 }, () => store.addFact(uniqueMetric, '2026-12-20', { [uniqueMetric]: 1 })))
  assert.equal((await analytics.overview('2026-12-20', '2026-12-20', 'day')).total[uniqueMetric], 1)
  const actor = randomUUID()
  await register(actor)
  const makeEvent = (data: object) => ({ Records: [{ eventSourceARN: `arn:aws:dynamodb:ap-south-1:123456789012:table/${tables.users}/stream/test`,
    eventName: 'MODIFY', dynamodb: { NewImage: marshall(data), SequenceNumber: '3' } }] }) as unknown as DynamoDBStreamEvent
  const stream = makeEvent({ id: actor, createdAt: now.toISOString(), profile: { name: 'Test reader' } })
  const previous = (await analytics.overview('2026-12-20', '2026-12-20', 'day')).total.newReaders ?? 0
  assert.deepEqual((await analytics.stream(stream)).batchItemFailures, [])
  assert.deepEqual((await analytics.stream(stream)).batchItemFailures, [])
  assert.equal((await analytics.overview('2026-12-20', '2026-12-20', 'day')).total.newReaders, previous + 1)
  await analytics.sweep(async () => {}, 10)
  const view = await analytics.overview('2026-12-20', '2026-12-20', 'day')
  assert.equal(view.complete, true)
  assert.ok(view.inventory?.readers && view.inventory.readers > 0)
  assert.equal((await store.records.get<{ day: string }>({ pk: `FACT#reader#${actor}`, sk: 'META' }))?.day, '2026-12-20')
})

test('period activity counts unique readers, calculates overlap with the preceding cohort and deduplicates each day', async () => {
  const analytic = createAnalytics(store, () => now)
  const shared = randomUUID(), prior = randomUUID(), current = randomUUID()
  const mark = (day: string, user: string) => store.addFact(`reader-day#${day}#${user}`, day, { activeReaderDays: 1 }, user)
  await mark('2026-12-12', shared); await mark('2026-12-12', prior)
  await mark('2026-12-13', current); await mark('2026-12-13', shared); await mark('2026-12-13', shared)
  const report = await analytic.overview('2026-12-13', '2026-12-13', 'day')
  assert.equal(report.activeReaders, 2)
  assert.equal(report.retention, 0.5)
  assert.equal(report.total.activeReaderDays, 2)
})

test('reconciliation sums money snapshots without treating deposits or payout transfers as revenue', () => {
  const at = now.toISOString()
  const rental = {
    id: 'rental', status: 'COMPLETED', borrower: 'one', lender: 'two', discount: 15,
    book: { category: 'Fiction', author: 'Test' },
    quote: { fee: 50, commission: 100, deposit: 2500 },
    payments: [{ kind: 'rental', success: true, at, ref: 'P1', amount: 3535,
      items: [{ label: 'Refundable security deposit', amount: 2500 }, { label: 'Borrower service fee (5%)', amount: 50 }, { label: 'Rental subtotal', amount: 1000 }] }],
    events: [{ status: 'REQUESTED', at, note: 'Requested' }, { status: 'COMPLETED', at, note: 'Completed' }], refund: 2400, settlement: 1000,
  } as unknown as Rental
  const facts = rentalFacts(rental)
  assert.equal(facts.find(entry => entry.values.gross)?.values.gross, 1000)
  assert.equal(facts.find(entry => entry.values.rentalRevenue)?.values.rentalRevenue, 135)
  assert.equal(facts.find(entry => entry.values.depositReleased)?.values.depositReleased, 2500)
  assert.equal(facts.find(entry => entry.values.depositRefunded)?.values.depositRefunded, 2400)
  assert.ok(!facts.find(entry => entry.values.depositCollected)?.values.rentalRevenue)
})

test('independent administrator payout completion serializes concurrent attempts', async () => {
  const owner = randomUUID(), actor = randomUUID(), ref = randomUUID()
  const state: AccountRow = { pk: `USER#${owner}`, sk: 'ACCOUNT', version: 1,
    account: { memberships: {}, charges: [], promoted: [], payouts: [{ id: ref, amount: 12300, requested: now.toISOString(), settlements: [] }] } }
  await client.send(new PutCommand({ TableName: tables.engine, Item: state }))
  const command = { kind: 'payout.complete', id: ref, owner } as const
  assert.equal((await run(owner, command)).statusCode, 403)
  const replies = await Promise.all([run(actor, command), run(actor, command)])
  assert.equal(replies.filter(item => item.statusCode === 200).length, 1)
  const account = (await rentalStore.account(owner))!
  assert.equal(account.account.payouts[0].amount, 12300)
  assert.equal(account.version, 2)
})

test('citizen requests and reports are isolated, while authorized settings persist', async () => {
  const actor = randomUUID(), other = randomUUID(), admin = randomUUID()
  await register(actor); await register(other)
  assert.equal((await request('POST /me/verification', actor, { payload: { subject: other } })).statusCode, 400)
  assert.equal((await request('POST /me/verification', actor, { payload: {} })).statusCode, 200)
  assert.equal(JSON.parse((await request('GET /me/verification', other)).body).verification, null)
  assert.equal((await run(actor, { kind: 'verification.review', id: actor, status: 'Approved' })).statusCode, 403)
  assert.equal((await run(admin, { kind: 'verification.review', id: actor, status: 'Approved' })).statusCode, 200)
  assert.equal(JSON.parse((await request('GET /me/verification', actor)).body).verification.status, 'Approved')
  assert.equal((await run(admin, { kind: 'config.update', id: 'rentalsOpen', enabled: false })).statusCode, 200)
  assert.equal((await store.records.get<{ settings: { rentalsOpen: boolean } }>(settingsKey))?.settings.rentalsOpen, false)
})

test('listing removal preserves reserved copies and is visible only as a moderated record', async () => {
  const owner = randomUUID(), reference = randomUUID(), admin = randomUUID()
  const listing = { id: reference, ownerId: owner, bookId: reference, version: 1, createdAt: now.toISOString(), updatedAt: now.toISOString(),
    activeRentals: 1, copy: { status: 'rented' }, book: { title: 'Book', category: 'Fiction', authors: ['Novelist'] },
    marketAvailability: 'published', marketCategory: 'Fiction', imageKeys: {} }
  await client.send(new PutCommand({ TableName: tables.listings, Item: listing }))
  assert.equal((await run(owner, { kind: 'listing.remove', id: reference })).statusCode, 403)
  assert.equal((await run(admin, { kind: 'listing.remove', id: reference })).statusCode, 200)
  const saved = (await store.get<ListingRecord & { marketAvailability?: string }>('listings', { id: reference }))!
  assert.equal(saved.moderated, true)
  assert.equal(saved.marketAvailability, undefined)
  assert.equal(saved.activeRentals, 1)
  assert.equal(saved.copy.status, 'rented')
})

test('CSV quoting disarms spreadsheet formulas and exports record a reason without disclosing personal fields', async () => {
  assert.equal(csvCell('  =1+1'), '"\'  =1+1"')
  assert.equal(csvCell('\t@SUM(1)'), '"\' @SUM(1)"')
  assert.equal(csvCell('"line", abc'), '"""line"", abc"')
  const actor = randomUUID()
  const args = { params: { kind: 'reconciliation' }, query: { from: '2026-12-20', to: '2026-12-20' } }
  assert.equal((await request('GET /admin/exports/{kind}', actor, args)).statusCode, 403)
  const response = await request('GET /admin/exports/{kind}', actor, { ...args, admin: true })
  assert.equal(response.statusCode, 200)
  assert.match(response.headers['content-type'], /^text\/csv/)
  assert.ok(!response.body.includes('SHOULD_NOT_EXPOSE'))
  const audit = (await store.query<{ actor: string; action: string; outcome: string }>('admin', 'ADMIN-AUDIT', 'EVENT#')).items
  assert.ok(audit.some(item => item.actor === actor && item.action === 'export.reconciliation' && item.outcome === 'Exported'))
})

test('a failed outbox record remains retryable and successful recovery records durable delivery', async () => {
  const records = createRealtimeStore(tables.admin, client)
  const acknowledge = createDelivery(tables.admin, records)
  const pk = `RENTAL#${randomUUID()}`
  const entry = { pk, sk: 'OUTBOX#1', notice: JSON.stringify({ id: pk, audience: ['fixture'], title: 'Sandbox reminder',
    category: 'Rentals', text: '', at: now.toISOString() }) }
  let failed = true
  let stored = 0
  const worker = createOutboxHandler({ notify: async () => { if (failed) throw new Error('Fixture failure'); stored++ } },
    { fanout: async () => {} }, acknowledge)
  await assert.rejects(recoverOutbox(store, worker, 'engine', entry, now), /could not|did not/)
  failed = false
  assert.equal(await recoverOutbox(store, worker, 'engine', entry, now), true)
  assert.equal(await recoverOutbox(store, worker, 'engine', entry, now), false)
  assert.equal(stored, 1)
})

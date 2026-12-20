import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'
import type { APIGatewayProxyEventV2WithJWTAuthorizer as Event } from 'aws-lambda'
import { ownedUpload, type MediaStore } from '../src/marketplace/images.ts'
import { createRentalHandler } from '../src/rentals/router.ts'
import type { ListingRecord } from '../src/marketplace/model.ts'
import type { Principal } from '../src/middleware/authorization.ts'
import { accountRates, emptyFinance } from '../src/domain/finance.ts'
import { conditionChecks, type Checklist } from '../src/domain/trustModel.ts'
import { visibleRental, createRentalService, type RentalCommand } from '../src/rentals/service.ts'
import { createRentalStore } from '../src/rentals/store.ts'
import { HttpError } from '../src/utils/http.ts'

const port = process.env.DYNAMODB_LOCAL_PORT
if (!port || !/^\d{1,5}$/.test(port) || Number(port) > 65535) throw new Error('Set DYNAMODB_LOCAL_PORT to a running DynamoDB Local port.')
const raw = new DynamoDBClient({ endpoint: `http://127.0.0.1:${port}`, region: 'ap-south-1', credentials: { accessKeyId: 'LOCALTEST', secretAccessKey: 'LOCALTEST' } })
const client = DynamoDBDocumentClient.from(raw, { marshallOptions: { removeUndefinedValues: true } })
const prefix = `rentals-test-${randomUUID()}`
const tables = { engine: `${prefix}-engine`, listings: `${prefix}-listings`, users: `${prefix}-users` }
const createdTables: string[] = []
before(async () => {
  for (const [table, keys] of [[tables.engine, ['pk', 'sk']], [tables.listings, ['id']], [tables.users, ['id']]] as const) {
    await raw.send(new CreateTableCommand({
      TableName: table, BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: keys.map(AttributeName => ({ AttributeName, AttributeType: 'S' })),
      KeySchema: keys.map((AttributeName, index) => ({ AttributeName, KeyType: index ? 'RANGE' : 'HASH' })),
    }))
    createdTables.push(table)
  }
})
after(async () => {
  try { await Promise.all(createdTables.map(TableName => raw.send(new DeleteTableCommand({ TableName })))) }
  finally { raw.destroy() }
})

const status = (expected: number) => (error: unknown) => error instanceof HttpError && error.statusCode === expected
const report = { checklist: Object.fromEntries(conditionChecks.map(key => [key, 'No issue seen'])) as Checklist, notes: 'All pages present and dry.', photos: [] }
async function fixture() {
  const id = randomUUID()
  const reader = (role: string): Principal => ({ sub: `${role}-${id}`, roles: role === 'admin' ? ['reader', 'admin'] : ['reader'] })
  const borrower = reader('borrower'), other = reader('other'), lender = reader('lender'), admin = reader('admin')
  const now = { date: new Date('2026-12-19T10:00:00Z') }
  const listing: ListingRecord = {
    id, ownerId: lender.sub, bookId: id, version: 1, createdAt: now.date.toISOString(), updatedAt: now.date.toISOString(),
    book: { title: 'BookMate Integration', authors: ['Book Author'], category: 'Fiction' }, imageKeys: {},
    copy: { status: 'available', pricePaise: 1800, depositPaise: 9200, lateFeePaise: 100, minDays: 1, maxDays: 20,
      blockedDates: [], city: 'Mumbai', pickup: 'Library' },
  }
  await Promise.all([
    client.send(new PutCommand({ TableName: tables.listings, Item: listing })),
    ...[borrower, other, lender].map(principal => client.send(new PutCommand({
      TableName: tables.users, Item: { id: principal.sub, profile: { name: principal.sub.split('-')[0] }, version: 1 },
    }))),
  ])
  const store = createRentalStore(tables, client)
  const service = createRentalService(store, () => now.date)
  const command = (principal: Principal, rentalId: string, input: RentalCommand, key = randomUUID() as string) =>
    service.command(principal, key, rentalId, input, async (items, slot) => items.map(item => ({ ...item, src: `images/rentals/${rentalId}/${principal.sub}/${slot}/photo.jpg` })))
  const intent = { listingId: id, start: '2026-12-19', end: '2026-12-22', method: 'Pickup' as const }
  const request = async (p = borrower, dates = intent) => (await service.create(p, randomUUID(), dates)).id
  async function paid() {
    const rentalId = await request()
    await command(lender, rentalId, { kind: 'accept' })
    await command(borrower, rentalId, { kind: 'checkout' })
    await command(borrower, rentalId, { kind: 'pay', method: 'UPI', success: true })
    return rentalId
  }
  async function scheduled() {
    const rentalId = await paid()
    await command(lender, rentalId, { kind: 'schedule', day: intent.start, time: '16:00', place: 'Library' })
    await command(lender, rentalId, { kind: 'condition.before', report: { ...report, photos: [{ src: 'test-upload', name: 'cover.jpg' }] } })
    await command(borrower, rentalId, { kind: 'issueOtp' })
    return rentalId
  }
  async function active() {
    const rentalId = await scheduled()
    const code = (await store.rental(rentalId))!.otp!.code
    await command(lender, rentalId, { kind: 'verify', code })
    return rentalId
  }
  async function returned() {
    const rentalId = await active()
    await command(borrower, rentalId, { kind: 'return' })
    await command(lender, rentalId, { kind: 'inspect', note: report.notes, report, damage: 0 })
    return rentalId
  }
  return { id, borrower, other, lender, admin, now, store, service, intent, request, command, paid, scheduled, active, returned }
}

test('the authenticated HTTP adapter binds evidence uploads to the rental, role, and phase', async () => {
  const f = await fixture()
  const id = await f.paid()
  const photoId = randomUUID()
  const env = { COGNITO_ISSUER: 'https://cognito.example.test/pool', COGNITO_CLIENT_ID: 'bookmate-spa' }
  const media: MediaStore = {
    authorize: async (owner, slot) => ({ key: `uploads/${owner}/${slot}/${photoId}.jpg`, url: 'https://media.example.test', fields: {}, expiresIn: 300 }),
    publish: async (owner, slot, key) => ownedUpload(owner, slot, key).key,
    read: async key => `https://media.example.test/${key}`,
  }
  const handler = createRentalHandler(f.service, media, env, () => f.now.date)
  const send = async (principal: Principal, routeKey: string, payload?: object, token = 'access') => {
    const [method, path] = routeKey.split(' ')
    const event: Event = {
      version: '2.0', routeKey, headers: { 'idempotency-key': randomUUID() }, rawPath: path, rawQueryString: '', isBase64Encoded: false,
      pathParameters: { id }, body: payload && JSON.stringify(payload),
      requestContext: {
        requestId: 'local-http', accountId: 'local-account', apiId: 'local-api', domainName: 'api.example.test', domainPrefix: 'api',
        stage: 'dev', routeKey, time: '', timeEpoch: 0,
        http: { method, path, sourceIp: '127.0.0.1', protocol: 'HTTP/1.1', userAgent: 'DynamoDB Local test' }, authorizer: { jwt: {
        scopes: ['aws.cognito.signin.user.admin'], claims: {
          iss: env.COGNITO_ISSUER, client_id: env.COGNITO_CLIENT_ID,
          sub: principal.sub, exp: Math.floor(Date.now() / 1000) + 120, token_use: token,
        },
      } } },
    }
    const response = await handler(event)
    return { status: response.statusCode, data: JSON.parse(response.body) }
  }
  const uploads = 'POST /rentals/{id}/uploads'
  const input = { slot: 'before', contentType: 'image/jpeg', size: 120 }
  assert.equal((await send(f.lender, uploads, input, 'id')).status, 401)
  assert.equal((await send(f.borrower, uploads, input)).status, 403)
  assert.equal((await send(f.lender, uploads, { ...input, slot: 'after' })).status, 409)
  const ticket = await send(f.lender, uploads, input)
  assert.equal(ticket.status, 200)
  const command = 'POST /rentals/{id}/commands'
  const snapshot = (src: string) => ({ kind: 'condition.before', report: { ...report, photos: [{ src, name: 'cover.jpg' }] } })
  assert.equal((await send(f.lender, command, snapshot(ticket.data.key.replace('/before/', '/after/')))).status, 403)
  assert.equal((await send(f.lender, command, snapshot(ticket.data.key))).status, 200)
  const read = await send(f.borrower, 'GET /rentals/{id}')
  assert.equal(read.status, 200)
  assert.match(read.data.rental.condition.before.photos[0].src, /^https:\/\/media\.example\.test\/images\/rentals\//)
  assert.equal((await send(f.other, 'GET /rentals/{id}')).status, 403)
})

test('concurrent accepts serialize on one copy and later reservations remain available', async () => {
  const f = await fixture()
  const [a, b] = await Promise.all([f.request(), f.request(f.other)])
  const attempts = await Promise.allSettled([a, b].map(id => f.command(f.lender, id, { kind: 'accept' })))
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1)
  const winner = attempts.findIndex(result => result.status === 'fulfilled') === 0 ? a : b
  const loser = winner === a ? b : a
  assert.equal((await f.store.rental(loser))!.rental.status, 'REQUESTED')
  assert.equal((await f.store.listing(f.id))!.activeRentals, 1)
  const future = await f.request(f.other, { ...f.intent, start: '2026-12-23', end: '2026-12-25' })
  await f.command(f.lender, future, { kind: 'accept' })
  assert.equal((await f.store.listing(f.id))!.activeRentals, 2)
  await f.command(f.lender, winner, { kind: 'cancel', reason: 'The first pickup was cancelled.' })
  assert.equal((await f.store.listing(f.id))!.copy.status, 'reserved')
  await f.command(f.lender, future, { kind: 'cancel', reason: 'The second pickup was cancelled.' })
  assert.equal((await f.store.listing(f.id))!.copy.status, 'available')
})

test('ownership, self-rental prevention and invalid transitions apply to persisted copies', async () => {
  const f = await fixture()
  await assert.rejects(f.request(f.lender), status(403))
  const id = await f.request()
  await assert.rejects(f.service.get(f.other, id), status(403))
  await assert.rejects(f.command(f.borrower, id, { kind: 'accept' }), status(403))
  await assert.rejects(f.command(f.other, id, { kind: 'cancel', reason: 'Not mine' }), status(403))
  await assert.rejects(f.command(f.borrower, id, { kind: 'pay', method: 'Card', success: true }), status(409))
  await f.command(f.lender, id, { kind: 'reject', reason: 'This copy needs a repair.' })
  assert.equal((await f.service.own(f.borrower)).rows[0].rental.status, 'REJECTED')
})

test('concurrent payment retries create one immutable invoice and ledger entry', async () => {
  const f = await fixture()
  const id = await f.request()
  await f.command(f.lender, id, { kind: 'accept' })
  await f.command(f.borrower, id, { kind: 'checkout' })
  const key = randomUUID()
  const pay = { kind: 'pay', method: 'Card', success: true } as const
  const [a, b] = await Promise.all([f.command(f.borrower, id, pay, key), f.command(f.borrower, id, pay, key)])
  assert.deepEqual(a, b)
  await assert.rejects(f.command(f.borrower, id, { ...pay, method: 'UPI' }, key), status(409))
  const { rental } = (await f.store.rental(id))!
  assert.equal(rental.payments.length, 1)
  assert.equal(rental.payments[0].amount, 14870)
  const invoice = await f.service.invoice(f.borrower, id, rental.payments[0].ref)
  assert.deepEqual(invoice.invoice, rental.payments[0])
  const { Items } = await client.send(new QueryCommand({
    TableName: tables.engine, KeyConditionExpression: 'pk = :id', ExpressionAttributeValues: { ':id': `RENTAL#${id}` },
  }))
  const charges = Items!.filter(item => item.action === 'pay')
  assert.equal(charges.length, 1)
  assert.equal(charges[0].changes.depositHeldPaise, 9200)
  assert.deepEqual(charges[0].changes.payments, rental.payments)
  const notices = Items!.filter(item => String(item.sk).startsWith('OUTBOX#')).map(item => JSON.parse(item.notice))
  assert.equal(notices.filter(notice => notice.title === 'Sandbox payment recorded').length, 1)
})

test('OTP is borrower-only, attempt-limited, expiring and single-use across processes', async () => {
  const f = await fixture()
  const id = await f.scheduled()
  const { otp } = (await f.store.rental(id))!
  assert.equal(visibleRental((await f.store.rental(id))!, f.lender, f.now.date).handoff?.code, '')
  assert.equal(visibleRental((await f.store.rental(id))!, f.borrower, f.now.date).handoff?.code, otp!.code)
  const wrong = otp!.code === '111111' ? '222222' : '111111'
  for (let i = 0; i < 5; i++) await assert.rejects(f.command(f.lender, id, { kind: 'verify', code: wrong }), status(422))
  await assert.rejects(f.command(f.lender, id, { kind: 'verify', code: otp!.code }), status(422))
  assert.equal((await f.store.rental(id))!.otp!.attempts, 5)
  f.now.date = new Date(f.now.date.getTime() + 16 * 60_000)
  assert.equal(visibleRental((await f.store.rental(id))!, f.borrower, f.now.date).handoff?.code, '')
  await assert.rejects(f.command(f.lender, id, { kind: 'verify', code: otp!.code }), status(422))
  await f.command(f.borrower, id, { kind: 'issueOtp' })
  const fresh = (await f.store.rental(id))!.otp!.code
  const key = randomUUID()
  await f.command(f.lender, id, { kind: 'verify', code: fresh }, key)
  await f.command(f.lender, id, { kind: 'verify', code: fresh }, key)
  await assert.rejects(f.command(f.lender, id, { kind: 'verify', code: fresh }), status(422))
  const state = (await f.store.rental(id))!
  assert.equal(state.otp, undefined)
  assert.equal(state.rental.status, 'ACTIVE')
  assert.equal(state.rental.handoff?.code, '')
  assert.match(state.rental.condition!.before!.photos[0].src, /^images\/rentals\//)
  assert.equal((await f.store.listing(f.id))!.copy.status, 'rented')
})

test('subscription prices, coexistence, renewal and expiry are enforced on the backend', async () => {
  const f = await fixture()
  await f.service.finance(f.borrower, randomUUID(), { kind: 'plan', plan: 'reader', action: 'upgrade' })
  await f.service.finance(f.borrower, randomUUID(), { kind: 'plan', plan: 'lender', action: 'upgrade' })
  await f.service.finance(f.lender, randomUUID(), { kind: 'plan', plan: 'lender', action: 'upgrade' })
  const quote = (await f.service.quote(f.borrower, f.intent)).quote
  assert.equal(quote.borrowerBps, 200)
  assert.equal(quote.lenderBps, 500)
  assert.equal(quote.total, 14708)
  const account = (await f.store.account(f.borrower.sub))!.account
  assert.deepEqual(account.charges.map(item => item.amount), [9900, 4900])
  assert.deepEqual(accountRates(account, account, '2026-12-19'), { borrowerBps: 200, lenderBps: 500 })
  await f.service.finance(f.borrower, randomUUID(), { kind: 'plan', plan: 'reader', action: 'cancel' })
  assert.equal((await f.store.account(f.borrower.sub))!.account.memberships.reader!.cancelling, true)
  f.now.date = new Date('2027-01-20T10:00:00Z')
  const expired = (await f.service.quote(f.borrower, { ...f.intent, start: '2027-01-20', end: '2027-01-22' })).quote
  assert.equal(expired.borrowerBps, 500)
  assert.equal(expired.lenderBps, 1000)
  await f.service.finance(f.borrower, randomUUID(), { kind: 'plan', plan: 'reader', action: 'renew' })
  assert.equal((await f.store.account(f.borrower.sub))!.account.charges[0].amount, 4900)
  await assert.rejects(f.service.finance(f.other, randomUUID(), { kind: 'promote', listingId: f.id }), status(403))
  assert.equal(emptyFinance.charges.length, 0)
})

test('extensions add a charge, persist the revised window, and past custody is marked overdue', async () => {
  const f = await fixture()
  const id = await f.active()
  await f.command(f.borrower, id, { kind: 'extend', end: '2026-12-24' })
  await f.command(f.lender, id, { kind: 'decideExtension', yes: true })
  const row = (await f.store.rental(id))!
  assert.equal(row.rental.quote.end, '2026-12-24')
  assert.equal(row.rental.payments[1].amount, 3780)
  assert.equal((await f.store.calendar(f.id))!.reservations[0].quote.end, '2026-12-24')
  f.now.date = new Date('2026-12-25T10:00:00Z')
  await f.service.own(f.lender)
  assert.equal((await f.store.rental(id))!.rental.status, 'OVERDUE')
  await assert.rejects(f.request(f.other, { ...f.intent, start: '2026-12-26', end: '2026-12-28' }), status(409))
})

test('disputed deposits stay on hold until independent admin resolution and refund cannot repeat', async () => {
  const f = await fixture()
  const id = await f.returned()
  await assert.rejects(f.command(f.lender, id, { kind: 'refund' }), status(409))
  assert.equal((await f.store.listing(f.id))!.copy.status, 'available')
  await f.command(f.borrower, id, { kind: 'fileCase', input: { rentalId: id, category: 'Deposit disagreement', description: 'I disagree with the condition check.', evidence: [] } })
  const caseId = (await f.service.disputes(f.admin))[0].cases[0].id
  const review = (p: Principal, status: 'Under review' | 'Resolved') => f.command(p, id, { kind: 'case', id: caseId, status, note: 'Reviewed the disclosed evidence.' })
  f.now.date = new Date(f.now.date.getTime() + 25 * 3600_000)
  await assert.rejects(f.command(f.lender, id, { kind: 'refund' }), status(409))
  await assert.rejects(review(f.borrower, 'Resolved'), status(403))
  await assert.rejects(f.service.disputes(f.borrower), status(403))
  await review(f.admin, 'Under review')
  await review(f.admin, 'Resolved')
  const refunds = await Promise.allSettled([1, 2].map(() => f.command(f.lender, id, { kind: 'refund' })))
  assert.equal(refunds.filter(result => result.status === 'fulfilled').length, 1)
  await f.command(f.lender, id, { kind: 'settle' })
  const rental = (await f.store.rental(id))!.rental
  assert.equal(rental.refund, 9200)
  assert.equal(rental.settlement, 4860)
  await f.command(f.borrower, id, { kind: 'review', rating: 5, text: 'Excellent lender.' })
  assert.deepEqual(visibleRental((await f.store.rental(id))!, f.lender, f.now.date).reviews, { lender: undefined })
  await f.command(f.lender, id, { kind: 'review', rating: 4, text: 'Returned with care.' })
  assert.equal(visibleRental((await f.store.rental(id))!, f.lender, f.now.date).reviews.borrower?.rating, 5)
  const payouts = await Promise.allSettled([1, 2].map(() => f.service.finance(f.lender, randomUUID(), { kind: 'payout' })))
  assert.equal(payouts.filter(result => result.status === 'fulfilled').length, 1)
  const payout = (await f.store.account(f.lender.sub))!.account.payouts[0]
  assert.equal(payout.amount, 4860)
  await assert.rejects(f.service.finance(f.lender, randomUUID(), { kind: 'completePayout', owner: f.lender.sub, id: payout.id }), status(403))
  await f.service.finance(f.admin, randomUUID(), { kind: 'completePayout', owner: f.lender.sub, id: payout.id })
  const result = await client.send(new GetCommand({ TableName: tables.engine, Key: { pk: `USER#${f.lender.sub}`, sk: 'ACCOUNT' } }))
  assert.ok(result.Item!.account.payouts[0].completed)
})


test('scheduled expiry releases an unpaid reservation atomically and is safe to replay', async () => {
  const f = await fixture()
  const id = await f.request()
  await f.command(f.lender, id, { kind: 'accept' })
  const when = new Date('2026-12-20T15:00:00Z')
  await Promise.all([f.service.automateRental(id, when, true), f.service.automateRental(id, when, true)])
  await f.service.automateRental(id, when, true)
  assert.equal((await f.store.rental(id))!.rental.status, 'CANCELLED')
  assert.equal((await f.store.listing(f.id))!.copy.status, 'available')
  assert.deepEqual((await f.store.calendar(f.id))?.reservations, [])
  const { Items } = await client.send(new QueryCommand({ TableName: tables.engine,
    KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)', ExpressionAttributeValues: { ':pk': `RENTAL#${id}`, ':prefix': 'OUTBOX#' } }))
  assert.equal(Items!.filter(item => JSON.parse(item.notice).title === 'Unpaid reservation expired').length, 1)
})

test('due-date reminders deduplicate, overdue still holds custody, and automated jobs skip disputes', async () => {
  const f = await fixture()
  const rentalId = await f.active()
  const due = new Date('2026-12-21T15:00:00Z')
  await Promise.all([f.service.automateRental(rentalId, due, true), f.service.automateRental(rentalId, due, true)])
  const key = { pk: `RENTAL#${rentalId}`, sk: 'OUTBOX#REMINDER#due-2026-12-22' }
  const reply = await client.send(new GetCommand({ TableName: tables.engine, Key: key }))
  assert.equal(JSON.parse(reply.Item!.notice).audience[0], f.borrower.sub)
  f.now.date = new Date('2026-12-24T10:00:00Z')
  await f.service.automateRental(rentalId, f.now.date, true)
  assert.equal((await f.store.rental(rentalId))!.rental.status, 'OVERDUE')
  assert.equal((await f.store.listing(f.id))!.copy.status, 'rented')
  await f.command(f.borrower, rentalId, { kind: 'fileCase', input: { rentalId, category: 'Deposit disagreement', description: 'Review this balance independently.', evidence: [] } })
  const prior = (await f.store.rental(rentalId))!
  await f.service.automateRental(rentalId, new Date('2026-12-30T10:00:00Z'), true)
  assert.equal((await f.store.rental(rentalId))!.version, prior.version)
  assert.equal((await f.store.rental(rentalId))!.rental.status, 'DISPUTED')
  assert.equal((await f.store.listing(f.id))!.copy.status, 'rented')
})

test('scheduled membership expiry is idempotent and never charges a cancelled plan', async () => {
  const f = await fixture()
  await f.service.finance(f.borrower, randomUUID(), { kind: 'plan', plan: 'reader', action: 'upgrade' })
  await f.service.finance(f.borrower, randomUUID(), { kind: 'plan', plan: 'lender', action: 'upgrade' })
  await f.service.finance(f.borrower, randomUUID(), { kind: 'plan', plan: 'reader', action: 'cancel' })
  f.now.date = new Date('2027-01-20T10:00:00Z')
  await Promise.all([f.service.automateMembership(f.borrower.sub, f.now.date, true), f.service.automateMembership(f.borrower.sub, f.now.date, true)])
  await f.service.automateMembership(f.borrower.sub, f.now.date, true)
  const expired = (await f.store.account(f.borrower.sub))!
  assert.equal(expired.account.charges.length, 2)
  assert.equal(expired.version, 4)
  assert.ok(expired.account.memberships.reader?.expiredAt)
  assert.ok(expired.account.memberships.lender?.expiredAt)
  await assert.rejects(f.service.finance(f.admin, randomUUID(), { kind: 'adminPlan', owner: f.borrower.sub, plan: 'reader', action: 'renew', reason: 'Recorded authorized sandbox consent.' }), status(409))
  const renew = () => f.service.finance(f.admin, randomUUID(), { kind: 'adminPlan', owner: f.borrower.sub, plan: 'lender', action: 'renew', reason: 'Recorded authorized sandbox consent.' })
  assert.equal((await Promise.allSettled([renew(), renew()])).filter(result => result.status === 'fulfilled').length, 1)
  assert.equal((await f.store.account(f.borrower.sub))?.account.charges.length, 3)
})


test('concurrent explicit renewals cannot record two charges for the same plan on one business day', async () => {
  const f = await fixture()
  for (const plan of ['reader', 'lender'] as const) {
    await f.service.finance(f.borrower, randomUUID(), { kind: 'plan', plan, action: 'upgrade' })
  }
  const renew = () => f.service.finance(f.borrower, randomUUID(), { kind: 'plan', plan: 'reader', action: 'renew' })
  const answers = await Promise.allSettled([renew(), renew()])
  assert.equal(answers.filter(answer => answer.status === 'fulfilled').length, 1)
  await f.service.finance(f.borrower, randomUUID(), { kind: 'plan', plan: 'lender', action: 'renew' })
  const account = (await f.store.account(f.borrower.sub))!.account
  assert.equal(account.charges.filter(charge => charge.plan === 'reader' && charge.kind === 'Renewal').length, 1)
  assert.equal(account.charges.filter(charge => charge.plan === 'lender' && charge.kind === 'Renewal').length, 1)
})

import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import type { DynamoDBStreamEvent } from 'aws-lambda'
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb'
import { ownedUpload, type MediaStore } from '../src/marketplace/images.ts'
import { createConnections } from '../src/realtime/connections.ts'
import { messageInput } from '../src/realtime/http.ts'
import type { RealtimeEvent } from '../src/realtime/model.ts'
import { createOutboxHandler, domainNotice } from '../src/realtime/outbox.ts'
import { createMessaging } from '../src/realtime/service.ts'
import { createConnectAuthorizer } from '../src/realtime/socket.ts'
import { createRealtimeStore } from '../src/realtime/store.ts'
import { HttpError } from '../src/utils/http.ts'

const port = process.env.DYNAMODB_LOCAL_PORT
if (!port || !/^\d{1,5}$/.test(port) || Number(port) > 65535) throw new Error('Set DYNAMODB_LOCAL_PORT to a running DynamoDB Local port.')
const raw = new DynamoDBClient({ endpoint: `http://127.0.0.1:${port}`, region: 'ap-south-1',
  credentials: { accessKeyId: 'LOCALTEST', secretAccessKey: 'LOCALTEST' } })
const client = DynamoDBDocumentClient.from(raw, { marshallOptions: { removeUndefinedValues: true } })
const prefix = `realtime-test-${randomUUID()}`
const engine = `${prefix}-engine`
const users = `${prefix}-users`
const tables: string[] = []
before(async () => {
  for (const [name, keys] of [[engine, ['pk', 'sk']], [users, ['id']]] as const) {
    await raw.send(new CreateTableCommand({ TableName: name, BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: keys.map(AttributeName => ({ AttributeName, AttributeType: 'S' })),
      KeySchema: keys.map((AttributeName, i) => ({ AttributeName, KeyType: i ? 'RANGE' : 'HASH' })),
    }))
    tables.push(name)
  }
})
after(async () => { try { await Promise.all(tables.map(TableName => raw.send(new DeleteTableCommand({ TableName })))) } finally { raw.destroy() } })

const status = (expected: number) => (error: unknown) => error instanceof HttpError && error.statusCode === expected
const browser = 'https://frontend.example.test'
const store = createRealtimeStore(engine, client)
const photo = randomUUID()
const media: MediaStore = {
  authorize: async (owner, slot) => ({ key: `uploads/${owner}/${slot}/${photo}.jpg`, url: 'https://media.example.test', fields: {}, expiresIn: 300 }),
  publish: async (owner, slot, key) => ownedUpload(owner, slot, key).key,
  read: async key => `https://media.example.test/${key}`,
}
async function fixture() {
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()]
  await Promise.all([a, b, c].map(user => client.send(new PutCommand({ TableName: users, Item: { id: user, profile: { name: user.slice(0, 8) } } }))))
  let now = 1_800_000_000
  const events: { connection: string; event: RealtimeEvent }[] = []
  const stale = new Set<string>()
  const connections = createConnections(store, async (connection, event) => {
    if (stale.has(connection)) throw Object.assign(new Error(), { name: 'GoneException' })
    events.push({ connection, event })
  }, () => now)
  const service = createMessaging(store, connections, media, { users, rentals: engine, listings: users }, () => new Date(now * 1000))
  return { a, b, c, events, stale, connections, service, now: () => now, advance: (seconds: number) => { now += seconds },
    async join(actor: string) {
      const id = randomUUID()
      const { ticket } = await connections.issue(actor, browser, now + 1800)
      await connections.consume(ticket, browser, id)
      await connections.connect(id, actor)
      return id
    },
    chat: () => service.create(a, { kind: 'reader', target: b }),
  }
}
const message = (text = 'Meet at the library.') => ({ id: randomUUID(), text })

test('invalid, expired and wrong-origin tickets fail; one concurrent connection consumes the ticket', async () => {
  const f = await fixture()
  const authorize = createConnectAuthorizer(f.connections, { ALLOWED_ORIGINS: browser })
  const invoke = (ticket: string, origin = browser) => authorize({ methodArn: 'arn:aws:execute-api:test:1:api/dev/$connect', headers: { Origin: origin },
    queryStringParameters: { ticket }, requestContext: { connectionId: randomUUID(), routeKey: '$connect' } })
  assert.equal((await invoke('invalid')).policyDocument.Statement[0].Effect, 'Deny')
  const { ticket } = await f.connections.issue(f.a, browser, f.now() + 120)
  assert.equal((await invoke(ticket, 'https://bad.example.test')).policyDocument.Statement[0].Effect, 'Deny')
  const copies = await Promise.all([invoke(ticket), invoke(ticket)])
  assert.equal(copies.filter(item => item.principalId === f.a).length, 1)
  const next = await f.connections.issue(f.a, browser, f.now() + 120)
  f.advance(46)
  assert.equal((await invoke(next.ticket)).policyDocument.Statement[0].Effect, 'Deny')
})

test('expired sessions and Gone responses remove stale connections', async () => {
  const f = await fixture()
  const connection = await f.join(f.b)
  assert.equal(await f.connections.principal(connection), f.b)
  f.stale.add(connection)
  await f.connections.fanout(f.b, { type: 'notification.created' })
  assert.deepEqual(await f.connections.live(f.b), [])
  await assert.rejects(f.connections.principal(connection), status(403))
  const session = await f.join(f.a)
  f.advance(1801)
  await assert.rejects(f.connections.principal(session), status(403))
})

test('conversation access, forged senders, and cross-conversation uploads are rejected', async () => {
  const f = await fixture()
  const chat = await f.chat()
  assert.throws(() => messageInput({ ...message(), sender: f.c }), status(400))
  await assert.rejects(f.service.messages(f.c, chat.id), status(403))
  await assert.rejects(f.service.send(f.c, chat.id, message()), status(403))
  await assert.rejects(f.service.acknowledge(f.c, chat.id, 1, true), status(403))
  await assert.rejects(f.service.create(f.c, { kind: 'rental', target: 'not-my-rental' }), status(403))
  const uploaded = await f.service.upload(f.a, chat.id, 'image/jpeg', 100)
  await assert.rejects(f.service.send(f.b, chat.id, { ...message(), image: { src: uploaded.key, name: 'book.jpg' } }), status(403))
  await f.service.send(f.a, chat.id, { ...message(), image: { src: uploaded.key, name: 'book.jpg' } })
  const listed = await f.service.messages(f.b, chat.id)
  assert.match(listed.items[0].image!.src, /^https:\/\/media\.example\.test\/images\/chat\//)
})

test('blocking stops private traffic and muting preserves unread counts without a notification', async () => {
  const f = await fixture()
  const chat = await f.chat()
  await f.service.mute(f.b, chat.id, true)
  await f.service.send(f.a, chat.id, message())
  assert.equal((await f.service.list(f.b)).threads[0].unread, 1)
  assert.deepEqual((await f.service.notices(f.b)).items, [])
  await f.service.block(f.b, f.a, true)
  await assert.rejects(f.service.send(f.a, chat.id, message()), status(403))
  assert.deepEqual((await f.service.messages(f.b, chat.id)).items, [])
  await f.service.block(f.b, f.a, false)
  assert.equal((await f.service.messages(f.b, chat.id)).items.length, 1)
})

test('offline sends persist and duplicate submissions increment unread once', async () => {
  const f = await fixture()
  const chat = await f.chat()
  const input = message()
  const [a, b] = await Promise.all([f.service.send(f.a, chat.id, input), f.service.send(f.a, chat.id, input)])
  assert.deepEqual(a, b)
  await assert.rejects(f.service.send(f.a, chat.id, { ...input, text: 'Changed' }), status(409))
  assert.equal(f.events.length, 0)
  assert.equal((await f.service.notices(f.b)).items.length, 1)
  assert.equal((await f.service.list(f.b)).threads[0].unread, 1)
  const summary = await f.service.messages(f.b, chat.id)
  assert.equal(summary.items[0].id, input.id)
  await f.service.send(f.a, chat.id, message('Second message'))
  const latest = await f.service.messages(f.b, chat.id, undefined, 1)
  assert.equal(latest.items[0].seq, 2)
  const earlier = await f.service.messages(f.b, chat.id, latest.cursor, 1)
  assert.equal(earlier.items[0].seq, 1)
})

test('delivery and read receipts persist and receipt privacy remains effective', async () => {
  const f = await fixture()
  const chat = await f.chat()
  const senderConnection = await f.join(f.a)
  await f.join(f.b)
  const sent = await f.service.send(f.a, chat.id, message())
  await f.service.acknowledge(f.b, chat.id, sent.seq, false)
  assert.equal((await f.service.messages(f.a, chat.id)).items[0].delivered, true)
  assert.equal((await f.service.list(f.b)).threads[0].unread, 1)
  await f.service.acknowledge(f.b, chat.id, sent.seq, true)
  assert.equal((await f.service.list(f.b)).threads[0].unread, 0)
  assert.ok((await f.service.messages(f.a, chat.id)).items[0].readBy.includes(f.b))
  assert.ok(f.events.some(item => item.connection === senderConnection && item.event.type === 'message.read'))
  await f.service.preferences(f.b, current => ({ ...current, hideReadReceipts: true }))
  assert.ok(!(await f.service.messages(f.a, chat.id)).items[0].readBy.includes(f.b))
})

test('private groups require an owner invitation plus acceptance, and leaving revokes access', async () => {
  const f = await fixture()
  const chat = await f.service.create(f.a, { kind: 'group', name: 'Monthly reads', id: randomUUID() })
  await f.service.send(f.a, chat.id, message('Before anyone joined'))
  await assert.rejects(f.service.membership(f.b, chat.id, 'accept'), status(403))
  await assert.rejects(f.service.membership(f.b, chat.id, 'invite', f.c), status(403))
  await f.service.membership(f.a, chat.id, 'invite', f.b)
  await assert.rejects(f.service.messages(f.b, chat.id), status(403))
  await f.service.membership(f.b, chat.id, 'accept')
  assert.equal((await f.service.messages(f.b, chat.id)).items.length, 0)
  await f.service.send(f.a, chat.id, message('After accepted invitation'))
  assert.equal((await f.service.messages(f.b, chat.id)).items.length, 1)
  await f.service.membership(f.b, chat.id, 'leave')
  await assert.rejects(f.service.messages(f.b, chat.id), status(403))
})

test('reader reports persist without private transcripts and independent review updates the reporter', async () => {
  const f = await fixture()
  const chat = await f.chat()
  const { id } = await f.service.report(f.a, chat.id, f.b, 'Repeated unsolicited contact')
  const report = (await f.service.reports()).reports.find(item => item.id === id)!
  assert.equal(report.reviewed, false)
  assert.equal('messages' in report, false)
  await assert.rejects(f.service.review(id, f.b), status(403))
  await f.service.review(id, f.c)
  assert.equal((await f.service.list(f.a)).reports[0].reviewed, true)
})

test('rental outbox replay does not duplicate notification records or undo read state', async () => {
  const f = await fixture()
  const outbox = createOutboxHandler(f.service, f.connections)
  const rental = { id: randomUUID(), book: { title: 'BookMate' }, borrower: f.a, lender: f.b } as Parameters<typeof domainNotice>[4]
  const update = domainNotice('accept', rental!.id, 3, '2026-12-19T10:00:00.000Z', rental)!
  const batch: DynamoDBStreamEvent = { Records: [{ eventName: 'INSERT', dynamodb: { SequenceNumber: '100',
    Keys: { sk: { S: 'OUTBOX#3' } }, NewImage: { notice: { S: JSON.stringify(update) } } } }] }
  assert.deepEqual(await outbox(batch), { batchItemFailures: [] })
  await f.service.markNotice(f.b, update.id, true)
  assert.deepEqual(await outbox(batch), { batchItemFailures: [] })
  assert.equal((await f.service.notices(f.a)).items.length, 1)
  assert.deepEqual((await f.service.notices(f.b)).read, [update.id])
  await assert.rejects(f.service.markNotice(f.c, update.id, true), status(404))
})


test('ticket issuance is bounded per reader and reopens in the next time bucket', async () => {
  const f = await fixture()
  await Promise.all(Array.from({ length: 6 }, () => f.connections.issue(f.a, browser, f.now() + 300)))
  for (let index = 0; index < 6; index++) await f.connections.issue(f.a, browser, f.now() + 300)
  await assert.rejects(f.connections.issue(f.a, browser, f.now() + 300), status(429))
  assert.equal((await f.connections.issue(f.b, browser, f.now() + 300)).expiresIn, 45)
  f.advance(60)
  assert.equal((await f.connections.issue(f.a, browser, f.now() + 300)).expiresIn, 45)
})

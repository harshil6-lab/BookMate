import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import type { APIGatewayProxyEventV2WithJWTAuthorizer, DynamoDBStreamEvent } from 'aws-lambda'
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb'
import { createActivities } from '../src/community/activities.ts'
import { createClubs } from '../src/community/clubs.ts'
import { digest, type Context, type CommunityOutbox } from '../src/community/core.ts'
import { createCommunityHandler } from '../src/community/http.ts'
import { createPosts } from '../src/community/posts.ts'
import { ownedUpload, type MediaStore } from '../src/marketplace/images.ts'
import { createConnections } from '../src/realtime/connections.ts'
import { createOutboxHandler } from '../src/realtime/outbox.ts'
import { createMessaging } from '../src/realtime/service.ts'
import { createRealtimeStore } from '../src/realtime/store.ts'
import { HttpError } from '../src/utils/http.ts'

const port = Number(process.env.DYNAMODB_LOCAL_PORT)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Set DYNAMODB_LOCAL_PORT to a running DynamoDB Local port.')
const raw = new DynamoDBClient({ endpoint: `http://127.0.0.1:${port}`, region: 'ap-south-1',
  credentials: { accessKeyId: 'LOCALTEST', secretAccessKey: 'LOCALTEST' } })
const client = DynamoDBDocumentClient.from(raw, { marshallOptions: { removeUndefinedValues: true } })
const tables: string[] = []
const users = `users-test-${randomUUID()}`
const communityTable = `community-test-${randomUUID()}`
const realtimeTable = `realtime-test-${randomUUID()}`
const store = createRealtimeStore(communityTable, client)
const realtime = createRealtimeStore(realtimeTable, client)
before(async () => {
  for (const name of [communityTable, realtimeTable]) {
    await raw.send(new CreateTableCommand({ TableName: name, BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }, { AttributeName: 'sk', AttributeType: 'S' }],
      KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }] }))
    tables.push(name)
  }
  await raw.send(new CreateTableCommand({ TableName: users, BillingMode: 'PAY_PER_REQUEST',
    AttributeDefinitions: [{ AttributeName: 'id', AttributeType: 'S' }], KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }] }))
  tables.push(users)
})
after(async () => { try { await Promise.all(tables.map(TableName => raw.send(new DeleteTableCommand({ TableName })))) } finally { raw.destroy() } })

const status = (code: number) => (error: unknown) => error instanceof HttpError && error.statusCode === code
const media: MediaStore = {
  authorize: async (owner, slot) => ({ key: `uploads/${owner}/${slot}/${randomUUID()}.jpg`, url: 'https://media.example.test', fields: {}, expiresIn: 300 }),
  publish: async (owner, slot, key) => ownedUpload(owner, slot, key).key,
  read: async key => `https://media.example.test/${key}`,
}
const issuer = 'https://cognito-idp.example.test/pool'
const audience = 'client'
function fixture() {
  const [host, reader, other, operator, club, post, goodBook, listing, secondCopy, badBook, hiddenListing] = Array.from({ length: 11 }, randomUUID)
  let now = Date.now()
  const clock = () => new Date(now)
  const books = new Map<string, { title: string; isbn: string }>([[goodBook, { title: 'Reading test', isbn: '9780000000001' }], [badBook, { title: 'Other title', isbn: '9780000000002' }]])
  const context: Context = {
    store, media, clock, market: {
      profile: async id => new Set<string>([host, reader, other, operator]).has(id) ? { id, profile: { name: id, city: 'Mumbai' } } as Awaited<ReturnType<Context['market']['profile']>> : undefined,
      listing: async id => {
        const bookId = id === listing || id === secondCopy ? goodBook : id === hiddenListing ? badBook : undefined
        return bookId ? { id, bookId, book: books.get(bookId), copy: { status: id === hiddenListing ? 'draft' : 'available' } } as Awaited<ReturnType<Context['market']['listing']>> : undefined
      },
      book: async id => books.get(id) as Awaited<ReturnType<Context['market']['book']>>,
    },
  }
  const clubs = createClubs(context)
  const posts = createPosts(context)
  const activities = createActivities(context)
  const group = () => clubs.create(host, club, { name: 'Test readers', text: 'Private description', private: true, campus: 'Mumbai', bookId: listing })
  const join = async (actor: string) => { await clubs.membership(actor, club, 'join'); await clubs.membership(host, club, 'approve', actor) }
  const create = (privateClub = false) => posts.create(host, post, { text: 'Reading thoughts', club: privateClub ? club : undefined, bookId: listing })
  const http = createCommunityHandler(context, async () => { throw new HttpError(503, 'AI_UNAVAILABLE', 'AI is unavailable.') }, {
    COGNITO_ISSUER: issuer, COGNITO_CLIENT_ID: audience, ALLOWED_ORIGINS: 'https://frontend.example.test',
  }).http
  const command = (actor: string, payload: object, roles?: string, tokenUse = 'access') => http({
    version: '2.0', routeKey: 'POST /community/commands', headers: {}, body: JSON.stringify(payload),
    requestContext: { http: { method: 'POST' }, authorizer: { jwt: { claims: { iss: issuer, client_id: audience,
      token_use: tokenUse, sub: actor, exp: Math.floor(Date.now() / 1000) + 900, 'cognito:groups': roles ?? 'Reader' }, scopes: ['aws.cognito.signin.user.admin'] } } },
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer)
  return { host, reader, other, operator, club, post, goodBook, listing, secondCopy, hiddenListing, context, clubs, posts, activities, group, join, create, command, clock,
    advance: (ms: number) => { now += ms } }
}

test('private club descriptions, feed, book index and direct posts are protected and revoked on removal', async () => {
  const f = fixture()
  await f.group()
  await f.create(true)
  assert.equal((await f.clubs.list(f.reader, f.club)).find(item => item.id === f.club)?.text, 'Private reading club')
  await assert.rejects(f.posts.feed(f.reader, { club: f.club }), status(403))
  await assert.rejects(f.posts.one(f.reader, f.post), status(404))
  assert.ok(!(await f.posts.feed(f.reader, { work: f.goodBook })).posts.some(item => item.id === f.post))
  await f.join(f.reader)
  assert.equal((await f.posts.one(f.reader, f.post)).id, f.post)
  await f.clubs.membership(f.host, f.club, 'remove', f.reader)
  await assert.rejects(f.posts.comments(f.reader, f.post), status(404))
})

test('concurrent membership requests deduplicate and only the host can transfer ownership or assign roles', async () => {
  const f = fixture()
  await f.group()
  await Promise.all([...Array(4)].map(() => f.clubs.membership(f.reader, f.club, 'join')))
  assert.deepEqual((await f.clubs.list(f.host, f.club)).find(item => item.id === f.club)?.pending, [f.reader])
  await assert.rejects(f.clubs.membership(f.other, f.club, 'approve', f.reader), status(403))
  await f.clubs.membership(f.host, f.club, 'approve', f.reader)
  await assert.rejects(f.clubs.membership(f.reader, f.club, 'role', f.reader, 'moderator'), status(403))
  await f.clubs.membership(f.host, f.club, 'transfer', f.reader)
  assert.equal((await f.clubs.list(f.host, f.club)).find(item => item.id === f.club)?.roles?.[f.reader], 'host')
  await assert.rejects(f.clubs.membership(f.host, f.club, 'transfer', f.host), status(403))
})

test('canonical counters remain consistent through duplicate and concurrent reactions, comments and deletes', async () => {
  const f = fixture()
  await f.create()
  await Promise.all([...Array(4)].map(() => f.posts.react(f.reader, f.post, true)).concat(f.posts.react(f.other, f.post, true)))
  assert.equal((await f.posts.one(f.host, f.post)).likeCount, 2)
  assert.equal((await f.posts.one(f.other, f.post)).likes.length, 1)
  await Promise.all([f.posts.react(f.reader, f.post, false), f.posts.react(f.reader, f.post, false)])
  assert.equal((await f.posts.one(f.other, f.post)).likeCount, 1)
  const id = randomUUID()
  await Promise.all([f.posts.comment(f.reader, f.post, { id, text: 'Question' }), f.posts.comment(f.reader, f.post, { id, text: 'Question' })])
  await f.posts.comment(f.other, f.post, { id: randomUUID(), text: 'Answer', parent: id })
  assert.equal((await f.posts.one(f.host, f.post)).commentCount, 2)
  await assert.rejects(f.posts.editComment(f.host, f.post, id, 'Forged'), status(403))
  await assert.rejects(f.posts.change(f.reader, f.post, 'delete'), status(403))
  await f.posts.editComment(f.reader, f.post, id)
  assert.equal((await f.posts.one(f.host, f.post)).commentCount, 1)
  await f.posts.change(f.host, f.post, 'delete')
  await assert.rejects(f.posts.one(f.other, f.post), status(404))
})

test('post uploads are bound to the author and listing attachments reject draft or forged listings', async () => {
  const f = fixture()
  const ticket = await f.posts.upload(f.host, 'image/jpeg', 100)
  await assert.rejects(f.posts.create(f.reader, f.post, { text: 'Forged', upload: ticket.key }), status(403))
  await assert.rejects(f.posts.create(f.host, f.post, { text: 'Draft listing', bookId: f.hiddenListing }), status(404))
  await f.posts.create(f.host, f.post, { text: 'Photo', upload: ticket.key })
  assert.match((await f.posts.one(f.reader, f.post)).image!, /images\/community\//)
  await f.posts.change(f.host, f.post, 'edit', { text: 'Removed image', upload: null })
  assert.equal((await f.posts.one(f.reader, f.post)).image, undefined)
})

test('challenge accepts one completion per edition, rejects forged progress and respects opt-in privacy', async () => {
  const f = fixture()
  const id = randomUUID()
  await f.activities.createChallenge(f.host, id, { title: 'Read this month', text: 'Reading goal', period: 'month', board: true, community: true, goal: 3, books: [f.listing] })
  await assert.rejects(f.activities.complete(f.reader, id, f.listing), status(403))
  await f.activities.enroll(f.reader, id)
  await assert.rejects(f.activities.complete(f.reader, id, f.hiddenListing), status(404))
  await Promise.all([f.activities.complete(f.reader, id, f.listing), f.activities.complete(f.reader, id, f.secondCopy)])
  const get = async (actor: string) => (await f.activities.listChallenges(actor, id)).find(item => item.id === id)!
  assert.deepEqual((await get(f.reader)).participants[f.reader], ['Reading test'])
  assert.deepEqual((await get(f.reader)).badges, ['First book'])
  assert.deepEqual((await get(f.host)).counts, [])
  await f.activities.changePrivacy(f.reader, true)
  assert.deepEqual((await get(f.host)).counts, [{ id: f.reader, count: 1 }])
  assert.equal((await get(f.host)).participants[f.reader], undefined)
})

test('RSVP capacity is atomic and public event projections hide joining details from outsiders', async () => {
  const f = fixture()
  await f.clubs.create(f.host, f.club, { name: 'Open readers', text: 'Reading together', private: false, campus: '' })
  await Promise.all([f.clubs.membership(f.reader, f.club, 'join'), f.clubs.membership(f.other, f.club, 'join')])
  const id = randomUUID()
  await f.activities.putEvent(f.host, { id, club: f.club, title: 'Book exchange', capacity: 1, place: 'https://example.test/join', mode: 'online', kind: 'exchange',
    startsAt: new Date(f.clock().getTime() + 120 * 60000).toISOString() })
  assert.equal((await f.activities.listEvents(f.operator, [f.club]))[0].place, '')
  await assert.rejects(f.activities.rsvp(f.operator, id, true), status(403))
  const results = await Promise.allSettled([f.activities.rsvp(f.reader, id, true), f.activities.rsvp(f.other, id, true)])
  assert.equal(results.filter(item => item.status === 'fulfilled').length, 1)
  const event = (await f.activities.listEvents(f.reader, [f.club]))[0]
  assert.equal(event.attending, 1)
  f.advance(65 * 60000)
  await f.activities.remind()
  await f.activities.remind()
  assert.equal((await f.activities.listEvents(f.host, [f.club]))[0].attending, 1)
  const reminder = await store.get<{ notice: string }>({ pk: `OUTBOX#event-reminder-${id}-${digest(event.startsAt).slice(0, 10)}`, sk: 'OUTBOX#COMMUNITY' })
  assert.equal(JSON.parse(reminder!.notice).audience.length, 1)
  await assert.rejects(f.activities.cancel(f.reader, id), status(403))
  await f.activities.cancel(f.host, id)
  assert.equal((await f.activities.listEvents(f.reader, [f.club]))[0].cancelled, true)
})

test('real notification worker and chat recheck membership before delivering or reading private data', async () => {
  const f = fixture()
  await f.group()
  await f.join(f.reader)
  await f.create(true)
  const connections = createConnections(realtime, async () => {})
  await Promise.all([f.host, f.reader, f.other].map(id => client.send(new PutCommand({ TableName: users, Item: { id, profile: { name: id } } }))))
  const messages = createMessaging(realtime, connections, media, { users, rentals: realtimeTable, listings: realtimeTable, community: communityTable })
  const chat = await messages.create(f.reader, { kind: 'club', target: f.club })
  const update: CommunityOutbox = { id: randomUUID(), audience: [f.reader, f.other], club: f.club, post: f.post, title: 'Private club post',
    text: 'Open the discussion', at: f.clock().toISOString(), href: `#/community/post/${f.post}` }
  const deliver = createOutboxHandler(messages, connections)
  const stream: DynamoDBStreamEvent = { Records: [{ eventName: 'INSERT', dynamodb: { Keys: { sk: { S: 'OUTBOX#COMMUNITY' } },
    NewImage: { notice: { S: JSON.stringify(update) } }, SequenceNumber: '1' } }] }
  assert.deepEqual((await deliver(stream)).batchItemFailures, [])
  await deliver(stream)
  assert.equal((await messages.notices(f.reader)).items.length, 1)
  assert.equal((await messages.notices(f.other)).items.length, 0)
  await f.clubs.membership(f.host, f.club, 'remove', f.reader)
  await assert.rejects(messages.messages(f.reader, chat.id), status(403))
  assert.equal((await messages.notices(f.reader)).items.length, 0)
})

test('moderation requires a trusted role, is advisory on AI failure and records human decisions and appeals', async () => {
  const f = fixture()
  await f.create()
  const { id } = await f.posts.report(f.reader, f.post, 'Off topic')
  assert.equal((await f.command(f.other, { kind: 'moderate', id, decision: 'Hidden', reason: 'Tester reason', role: 'Admin' })).statusCode, 400)
  assert.equal((await f.command(f.other, { kind: 'moderate', id, decision: 'Hidden', reason: 'Tester reason' })).statusCode, 403)
  assert.equal((await f.command(f.operator, { kind: 'moderate', id, decision: 'analysis', reason: 'Advisory' }, 'Admin')).statusCode, 503)
  assert.equal((await f.posts.cases(f.reader))[0].state, 'Open')
  await f.posts.moderate(f.operator, true, id, 'Hidden', 'Human decision')
  assert.equal((await f.posts.cases(f.host))[0].from, '')
  await assert.rejects(f.posts.one(f.other, f.post), status(404))
  await f.posts.moderate(f.host, false, id, 'appeal', 'Context')
  await f.posts.moderate(f.operator, true, id, 'Restored', 'Appeal accepted')
  assert.equal((await f.posts.cases(f.host))[0].appealResolution, 'Restored')
  assert.equal((await store.page({ pk: `REPORT#${id}`, sk: 'AUDIT#' })).items.length, 3)
  assert.equal((await f.posts.one(f.other, f.post)).id, f.post)
  assert.equal((await f.command(f.host, { kind: 'delete', id: f.post }, 'Reader', 'id')).statusCode, 401)
})

test('cursor pagination has no duplicates and durable bookmarks remain isolated between readers', async () => {
  const f = fixture()
  const ids = Array.from({ length: 19 }, randomUUID)
  for (const id of ids) { await f.posts.create(f.host, id, { text: 'Feed page' }); f.advance(1000) }
  const first = await f.posts.feed(f.reader, { author: f.host })
  const second = await createPosts(f.context).feed(f.reader, { author: f.host, cursor: first.cursor })
  assert.equal(first.posts.length, 15)
  assert.ok(first.cursor)
  assert.equal(new Set([...first.posts, ...second.posts].map(item => item.id)).size, 19)
  const publicFirst = await f.posts.feed(f.reader, { mode: 'latest' })
  const publicSecond = await f.posts.feed(f.reader, { mode: 'latest', cursor: publicFirst.cursor })
  assert.ok(publicFirst.cursor)
  assert.ok(!publicSecond.posts.some(post => publicFirst.posts.some(first => first.id === post.id)))
  await f.posts.save(f.reader, ids[0], true)
  assert.deepEqual((await createPosts(f.context).feed(f.reader, { mode: 'saved' })).posts.map(item => item.id), [ids[0]])
  assert.deepEqual((await f.posts.feed(f.other, { mode: 'saved' })).posts, [])
})

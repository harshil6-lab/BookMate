import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { APIGatewayProxyEventV2WithJWTAuthorizer as Event } from 'aws-lambda'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb'
import jpeg from 'jpeg-js'
import png from 'pngjs'
import { emptyFinance, type FinanceAccount } from '../src/domain/finance.ts'
import { createMediaStore, maxImageBytes, normalizeImage, ownedUpload, type MediaStore } from '../src/marketplace/images.ts'
import { published, type BookRecord, type ListingRecord, type ProfileRecord } from '../src/marketplace/model.ts'
import { createMarketplaceHandler } from '../src/marketplace/router.ts'
import { createStore, type MarketplaceStore } from '../src/marketplace/store.ts'
import { bookData, copyData, pageQuery } from '../src/marketplace/validation.ts'

const env = { COGNITO_ISSUER: 'https://example.test/pool', COGNITO_CLIENT_ID: 'test-client' }
const book = { title: 'The Local Library', authors: ['An Author'], category: 'Fiction' }
const copy = { status: 'available', pricePaise: 550, depositPaise: 2000, minDays: 1, maxDays: 14, city: 'Pune', pickup: 'Library' }
const profile = { name: 'Reader', city: 'Pune', interests: 'Fiction', categories: ['Fiction'] }
const newId = 'f46662ba-a5c0-47c6-9cbe-0e58c11e40bd'

function fixture(membership?: (id: string) => Promise<FinanceAccount | undefined>) {
  const people = new Map<string, ProfileRecord>()
  const listings = new Map<string, ListingRecord>()
  const wishes = new Map<string, Set<string>>()
  const books = new Map<string, BookRecord>()
  const store: MarketplaceStore = {
    ensureProfile: async id => {
      const current = people.get(id) ?? { id, profile: null, version: 1 }
      people.set(id, current)
      return current
    },
    profile: async id => people.get(id),
    saveProfile: async row => { people.set(row.id, row) },
    book: async id => books.get(id),
    books: async () => ({ items: [...books.values()] }),
    listing: async id => listings.get(id),
    listings: async (_, owner) => ({ items: [...listings.values()].filter(row => owner ? row.ownerId === owner : published(row.copy.status)) }),
    saveListing: async row => {
      listings.set(row.id, row)
      if (published(row.copy.status)) books.set(row.bookId, { id: row.bookId, ...row.book })
    },
    deleteListing: async id => { listings.delete(id) },
    wishlist: async owner => ({ items: [...(wishes.get(owner) ?? [])].flatMap(id => listings.get(id) ?? []) }),
    addWish: async (owner, id) => { wishes.set(owner, new Set([...(wishes.get(owner) ?? []), id])) },
    deleteWish: async (owner, id) => { wishes.get(owner)?.delete(id) },
  }
  const media: MediaStore = {
    authorize: async (owner, slot, type, size) => ({ key: `uploads/${owner}/${slot}/${newId}.jpg`, url: 'https://fixture.test/', fields: { type, size: String(size) }, expiresIn: 300 }),
    publish: async (owner, slot, key) => ownedUpload(owner, slot, key).key,
    read: async key => `https://fixture.test/${key}`,
  }
  const run = createMarketplaceHandler(store, media, env, membership)
  return {
    people, listings,
    async call(routeKey: string, owner: string | null = 'owner', payload?: unknown, params?: Event['pathParameters'], query?: Event['queryStringParameters']) {
      const [method, path] = routeKey.split(' ')
      const event: Event = {
        version: '2.0', routeKey, rawPath: path, rawQueryString: '', headers: {},
        body: payload === undefined ? undefined : JSON.stringify(payload), pathParameters: params, queryStringParameters: query,
        requestContext: {
          accountId: 'test', apiId: 'api', domainName: 'example.test', domainPrefix: 'example', requestId: 'request-test',
          http: { method, path, protocol: 'HTTP/1.1', sourceIp: '127.0.0.1', userAgent: 'test' },
          routeKey, stage: 'dev', time: '', timeEpoch: 0,
          authorizer: { jwt: { scopes: ['aws.cognito.signin.user.admin'], claims: {
            sub: owner ?? '', exp: Math.ceil(Date.now() / 1000) + 60, token_use: 'access', iss: env.COGNITO_ISSUER, client_id: env.COGNITO_CLIENT_ID,
          } } },
        },
        isBase64Encoded: false,
      }
      if (!owner) Reflect.deleteProperty(event.requestContext, 'authorizer')
      const result = await run(event)
      return { status: result.statusCode, body: JSON.parse(result.body) }
    },
  }
}

test('persistent profile initializes once and public projection omits account privileges', async () => {
  const f = fixture()
  assert.equal((await f.call('GET /me', null)).status, 401)
  const [one, two] = await Promise.all([f.call('GET /me'), f.call('GET /me')])
  assert.deepEqual(one.body, two.body)
  assert.equal(f.people.size, 1)
  const changed = await f.call('PATCH /me', 'owner', { version: 1, profile })
  assert.equal(changed.body.profileVersion, 2)
  assert.equal((await f.call('PATCH /me', 'owner', { version: 1, profile })).status, 409)
  assert.equal((await f.call('PATCH /me', 'owner', { version: 2, profile: { roles: ['admin'] } })).status, 400)
  const visible = await f.call('GET /users/{id}', null, undefined, { id: 'owner' })
  assert.equal(visible.body.name, profile.name)
  assert.equal('roles' in visible.body || 'email' in visible.body || 'profileVersion' in visible.body, false)
})

test('bulk listing and public promotion are backed by an unexpired Lender Pro membership', async () => {
  let account: FinanceAccount = { ...emptyFinance, promoted: [newId] }
  const f = fixture(async id => id === 'owner' ? account : undefined)
  const body = { items: [{ id: newId, book, copy }] }
  assert.equal((await f.call('POST /me/listings/bulk', null, body)).status, 401)
  assert.equal((await f.call('POST /me/listings/bulk', 'owner', body)).status, 403)
  account = { ...account, memberships: { lender: { end: '9999-12-31', cancelling: true } } }
  assert.equal((await f.call('POST /me/listings/bulk', 'owner', body)).status, 201)
  assert.equal((await f.call('POST /me/listings/bulk', 'owner', body)).status, 201)
  assert.equal(f.listings.size, 1)
  assert.equal((await f.call('GET /listings', null)).body.items[0].promoted, true)
  account = { ...account, memberships: { lender: { end: '2000-01-01', cancelling: true } } }
  assert.equal((await f.call('GET /listings', null)).body.items[0].promoted, false)
  assert.equal((await f.call('POST /me/listings/bulk', 'owner', body)).status, 403)
})

test('listing creation, draft visibility, publication and owner deletion', async () => {
  const f = fixture()
  const create = await f.call('POST /listings', 'owner', { book, copy: { ...copy, status: 'draft' } })
  assert.equal(create.status, 201)
  assert.equal((await f.call('GET /books', null)).body.items.length, 0)
  const id = create.body.id
  assert.equal((await f.call('GET /listings/{id}', null, undefined, { id })).status, 404)
  assert.equal((await f.call('GET /me/listings')).body.items.length, 1)
  const publish = await f.call('PATCH /listings/{id}', 'owner', { version: 1, copy: { status: 'available' } }, { id })
  assert.equal(publish.body.version, 2)
  assert.equal((await f.call('GET /books/{id}', null, undefined, { id: publish.body.bookId })).body.title, book.title)
  assert.equal((await f.call('GET /listings/{id}', null, undefined, { id })).status, 200)
  assert.equal((await f.call('DELETE /listings/{id}', 'owner', undefined, { id }, { version: '2' })).status, 200)
  assert.equal((await f.call('GET /listings/{id}', null, undefined, { id })).status, 404)
})

test('listing mutations reject unauthorized users, injected ownership, stale versions, and rentals', async () => {
  const f = fixture()
  assert.equal((await f.call('POST /listings', null, { book, copy })).status, 401)
  assert.equal((await f.call('POST /listings', 'owner', { book, copy, ownerId: 'other' })).status, 400)
  const id = (await f.call('POST /listings', 'owner', { book, copy })).body.id
  assert.equal((await f.call('PATCH /listings/{id}', 'other', { version: 1, copy: { pricePaise: 700 } }, { id })).status, 403)
  assert.equal((await f.call('DELETE /listings/{id}', 'other', undefined, { id }, { version: '1' })).status, 403)
  assert.equal((await f.call('PATCH /listings/{id}', 'owner', { version: 2, copy: {} }, { id })).status, 409)
  assert.equal((await f.call('PATCH /listings/{id}', 'owner', { version: 1, copy: { status: 'rented' } }, { id })).status, 400)
  f.listings.get(id)!.activeRentals = 1
  assert.equal((await f.call('DELETE /listings/{id}', 'owner', undefined, { id }, { version: '1' })).status, 409)
})

test('retries return the same copy while conflicting IDs cannot overwrite it', async () => {
  const f = fixture()
  const request = { id: newId, book, copy }
  const first = await f.call('POST /listings', 'owner', request)
  const retry = await f.call('POST /listings', 'owner', request)
  assert.equal(first.status, 201)
  assert.deepEqual(retry.body, first.body)
  assert.equal((await f.call('POST /listings', 'other', request)).status, 409)
  assert.equal((await f.call('POST /listings', 'owner', { ...request, copy: { ...copy, pricePaise: 900 } })).status, 409)
  assert.equal(f.listings.size, 1)
})

test('wishlists are authenticated, private, idempotent and can remove a saved listing', async () => {
  const f = fixture()
  const listingId = (await f.call('POST /listings', 'owner', { book, copy })).body.id
  assert.equal((await f.call('POST /me/wishlist', null, { listingId })).status, 401)
  await f.call('POST /me/wishlist', 'reader', { listingId })
  await f.call('POST /me/wishlist', 'reader', { listingId })
  assert.equal((await f.call('GET /me/wishlist', 'reader')).body.items.length, 1)
  assert.equal((await f.call('GET /me/wishlist', 'owner')).body.items.length, 0)
  await f.call('DELETE /me/wishlist/{listingId}', 'reader', undefined, { listingId })
  assert.equal((await f.call('GET /me/wishlist', 'reader')).body.items.length, 0)
})

test('image authorization bounds size and MIME and rejects cross-user or cross-slot references', async () => {
  const f = fixture()
  const request = { slot: 'front', size: 200, contentType: 'image/jpeg' }
  assert.equal((await f.call('POST /me/uploads', null, request)).status, 401)
  assert.equal((await f.call('POST /me/uploads', 'owner', { ...request, contentType: 'image/svg+xml' })).status, 400)
  assert.equal((await f.call('POST /me/uploads', 'owner', { ...request, size: maxImageBytes + 1 })).status, 400)
  const ticket = (await f.call('POST /me/uploads', 'owner', request)).body
  assert.equal(ticket.key, `uploads/owner/front/${newId}.jpg`)
  assert.equal((await f.call('POST /listings', 'other', { book, copy, uploads: { front: ticket.key } })).status, 403)
  assert.equal((await f.call('POST /listings', 'owner', { book, copy, uploads: { back: ticket.key } })).status, 403)
  const listing = await f.call('POST /listings', 'owner', { book, copy, uploads: { front: ticket.key } })
  assert.match(listing.body.photos.front, /\/images\/owner\/front\//)
  assert.equal('imageKeys' in listing.body, false)
})

test('S3 POST policy signs an exact key, MIME type, size and five-minute expiry', async () => {
  const { S3Client } = await import('@aws-sdk/client-s3')
  const client = new S3Client({ region: 'ap-south-1', credentials: { accessKeyId: 'test-key', secretAccessKey: 'test-secret' } })
  const ticket = await createMediaStore('bookmate-fixture', client).authorize('reader', 'spine', 'image/png', 1234)
  const policy = JSON.parse(Buffer.from(ticket.fields.Policy, 'base64').toString())
  assert.match(ticket.key, /^uploads\/reader\/spine\/[a-f0-9-]+\.png$/)
  assert.equal(ticket.expiresIn, 300)
  assert.ok(policy.conditions.some((value: unknown) => JSON.stringify(value) === JSON.stringify(['content-length-range', 1234, 1234])))
  assert.ok(policy.conditions.some((value: unknown) => JSON.stringify(value) === JSON.stringify(['eq', '$Content-Type', 'image/png'])))
  assert.ok(policy.conditions.some((value: unknown) => typeof value === 'object' && value !== null && 'key' in value && value.key === ticket.key))
})

test('image bytes are decoded and rewritten while fake or oversized files are refused', () => {
  const image = { width: 1, height: 1, data: Buffer.from([255, 0, 0, 255]) }
  const pixel = new png.PNG({ width: 1, height: 1 })
  image.data.copy(pixel.data)
  const pngBytes = png.PNG.sync.write(pixel)
  for (const [type, body] of [['image/jpeg', jpeg.encode(image).data], ['image/png', pngBytes]] as const) {
    assert.ok(normalizeImage(body, type).length > 10)
    assert.throws(() => normalizeImage(Buffer.from('this is not an image'), type), { statusCode: 400 })
    assert.throws(() => normalizeImage(new Uint8Array(maxImageBytes + 1), type), { statusCode: 400 })
  }
  assert.throws(() => normalizeImage(pngBytes, 'image/jpeg'), { statusCode: 400 })
  const interlaced = Buffer.from(pngBytes)
  interlaced[28] = 1
  assert.throws(() => normalizeImage(interlaced, 'image/png'), { statusCode: 400 })
})

test('DynamoDB pagination binds a cursor to its index partition and query', async t => {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'ap-south-1' }))
  const store = createStore({ users: 'users', books: 'books', listings: 'listings', wishlists: 'wishes' }, client)
  const key = { id: 'start', ownerId: 'owner', listingOrder: '2026#start' }
  const send = t.mock.method(client, 'send', async () => ({ Items: [], LastEvaluatedKey: key }))
  const first = await store.listings(pageQuery({ limit: '1' }, 'private'), 'owner')
  assert.ok(first.cursor)
  await store.listings(pageQuery({ cursor: first.cursor }, 'private'), 'owner')
  const command = send.mock.calls.at(-1)?.arguments[0]
  assert.ok(command instanceof QueryCommand)
  assert.deepEqual(command.input.ExclusiveStartKey, key)
  await assert.rejects(store.listings(pageQuery({ cursor: first.cursor }, 'private'), 'another'), { statusCode: 400 })
  await assert.rejects(store.listings(pageQuery({ cursor: first.cursor, order: 'oldest' }, 'private'), 'owner'), { statusCode: 400 })
  assert.throws(() => pageQuery({ limit: '500' }, 'books'), { statusCode: 400 })
})

test('money uses bounded integer paise and optional book facts stay absent', () => {
  assert.equal(copyData(copy).pricePaise, 550)
  for (const fields of [{ pricePaise: -1 }, { pricePaise: 1.2 }, { depositPaise: '2000' }, { minDays: 30 }, { lateFeePaise: Number.MAX_SAFE_INTEGER }]) {
    assert.throws(() => copyData({ ...copy, ...fields }), { statusCode: 400 })
  }
  const facts = bookData(book)
  for (const field of ['isbn', 'publisher', 'language', 'year', 'binding', 'dimensions'] as const) assert.equal(facts[field], undefined)
})

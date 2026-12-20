import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb'
import { createAiService } from '../src/ai/service.ts'
import type { MarketplaceStore } from '../src/marketplace/store.ts'
import { createAiStore } from '../src/ai/store.ts'
import { HttpError } from '../src/utils/http.ts'

const port = process.env.DYNAMODB_LOCAL_PORT
if (!port || !/^\d{1,5}$/.test(port) || Number(port) > 65535) throw new Error('Configure local DynamoDB port.')
const raw = new DynamoDBClient({ endpoint: `http://127.0.0.1:${port}`, region: 'ap-south-1',
  credentials: { accessKeyId: 'LOCALTEST', secretAccessKey: 'LOCALTEST' } })
const client = DynamoDBDocumentClient.from(raw, { marshallOptions: { removeUndefinedValues: true } })
const table = `ai-test-${randomUUID()}`
const store = createAiStore(table, table, client)
const now = new Date('2026-12-20T05:00:00Z')
let created = false
before(async () => {
  await raw.send(new CreateTableCommand({ TableName: table, BillingMode: 'PAY_PER_REQUEST',
    AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }, { AttributeName: 'sk', AttributeType: 'S' }],
    KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }],
  }))
  created = true
})
after(async () => { try { if (created) await raw.send(new DeleteTableCommand({ TableName: table })) } finally { raw.destroy() } })

test('atomic concurrent requests cannot exceed the daily AI quota', async () => {
  const result = await Promise.allSettled(Array.from({ length: 12 }, () => store.reserve('reader', now, 4, 'vision')))
  assert.equal(result.filter(row => row.status === 'fulfilled').length, 4)
  const rejected = result.filter(row => row.status === 'rejected')
  assert.ok(rejected.every(row => row.reason instanceof HttpError && row.reason.code === 'AI_DAILY_QUOTA'))
  await store.reserve('reader', now, 1, 'text')
  await store.reserve('other', now, 1, 'vision')
  await store.reserve('reader', new Date('2026-12-21T00:00:00Z'), 1, 'vision')
})

test('AI history isolation, deletion and stale-write protection hold across user keys', async () => {
  const turn = { id: 'turn-1', prompt: 'Books', filters: {}, summary: 'No matches', ids: [], at: now.toISOString() }
  await store.append('history-owner', 0, [turn], now)
  assert.deepEqual((await store.history('someone-else', now)).turns, [])
  assert.deepEqual((await store.history('history-owner', now)).turns, [turn])
  await store.clearHistory('history-owner')
  assert.deepEqual((await store.history('history-owner', now)).turns, [])
  await assert.rejects(store.append('history-owner', 1, [turn], now), error => error instanceof HttpError && error.statusCode === 409)
})

test('condition analysis checks rental participant ownership before reading any evidence', async () => {
  const id = randomUUID()
  const key = `images/rentals/${id}/lender/before/${randomUUID()}.jpg`
  await client.send(new PutCommand({ TableName: table, Item: { pk: `RENTAL#${id}`, sk: 'STATE',
    rental: { id, borrower: 'borrower', lender: 'lender', condition: { before: { photos: [{ src: key }] } } } } }))
  let reads = 0
  const service = createAiService(store, {} as MarketplaceStore, async task => {
    assert.equal(task, 'condition')
    return { findings: [{ phase: 'before', image: 1, type: 'spine_wear', visibility: 'visible' }] }
  }, async source => {
    reads++
    assert.equal(source.key, key)
    return { bytes: new Uint8Array([1]), format: 'jpeg' }
  }, { text: 12, vision: 4 }, () => now)
  await assert.rejects(service.condition('unrelated', id), error => error instanceof HttpError && error.statusCode === 403)
  assert.equal(reads, 0)
  const result = await service.condition('borrower', id)
  assert.equal(result.advisory, true)
  assert.equal(result.comparison, false)
  assert.equal(reads, 1)
})

test('a cache hit is scoped to the reader and signature, with expiry and preference deletion', async () => {
  const actor = 'cache-owner'
  await store.savePreferences(actor, { enabled: true, interests: ['nature'], authors: [], categories: [], bookshelf: [] })
  await store.cache(actor, 'current', { listing: 'available' }, now)
  assert.deepEqual(await store.cached(actor, 'current', now), { listing: 'available' })
  assert.equal(await store.cached(actor, 'different', now), undefined)
  assert.equal(await store.cached('another', 'current', now), undefined)
  assert.equal(await store.cached(actor, 'current', new Date(now.getTime() + 900_000)), undefined)
  await store.deletePreferences(actor)
  assert.equal(await store.preferences(actor), undefined)
  assert.equal(await store.cached(actor, 'current', now), undefined)
})

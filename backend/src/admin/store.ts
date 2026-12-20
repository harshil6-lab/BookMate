import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, QueryCommand, ScanCommand, TransactWriteCommand, type TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb'
import type { MetricSet } from '../domain/admin.ts'
import { createRealtimeStore, Stale } from '../realtime/store.ts'
import { HttpError } from '../utils/http.ts'

export type Source = 'users' | 'listings' | 'engine' | 'community' | 'realtime' | 'ai' | 'admin'
export type Tables = Record<Source, string>
export type Row = Record<string, unknown>
export type Transaction = NonNullable<TransactWriteCommandInput['TransactItems']>
export type Cursor = Record<string, string>
const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })
export const conflict = () => new HttpError(409, 'ADMIN_CONFLICT', 'This record changed. Refresh and try again.')
export const encode = (key?: Cursor) => key && Buffer.from(JSON.stringify(key)).toString('base64url')
export function decode(cursor: string | undefined, names: string[]): Cursor | undefined {
  if (!cursor) return
  try {
    if (cursor.length > 600 || !/^[A-Za-z0-9_-]+$/.test(cursor)) throw new Error()
    const result = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Cursor
    if (Object.keys(result).length !== names.length || names.some(name => typeof result[name] !== 'string' || !result[name].length || result[name].length > 250)) throw new Error()
    return result
  } catch { throw new HttpError(400, 'INVALID_CURSOR', 'Invalid page cursor.') }
}

export function createAdminStore(tables: Tables, db = client) {
  const records = createRealtimeStore(tables.admin, db)
  async function query<T>(source: Source, pk: string, prefix: string, cursor?: string, limit = 40) {
    const result = await db.send(new QueryCommand({ TableName: tables[source],
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :sk)', ExpressionAttributeValues: { ':pk': pk, ':sk': prefix },
      Limit: limit, ScanIndexForward: false, ConsistentRead: true, ExclusiveStartKey: cursor ? { pk, sk: cursor } : undefined }))
    return { items: (result.Items ?? []) as T[], cursor: result.LastEvaluatedKey?.sk as string | undefined }
  }
  async function scan<T>(source: Source, cursor?: Cursor, limit = 100) {
    const projection = source === 'engine' ? 'pk, sk, #v, rental, account, cases, notice, changes, #at' : undefined
    const result = await db.send(new ScanCommand({ TableName: tables[source], Limit: limit, ExclusiveStartKey: cursor,
      ...(projection ? { ProjectionExpression: projection, ExpressionAttributeNames: { '#v': 'version', '#at': 'at' } } : {}) }))
    return { items: (result.Items ?? []) as T[], cursor: result.LastEvaluatedKey as Cursor | undefined }
  }
  return {
    records, tables, scan, query,
    async get<T>(source: Source, key: Cursor) {
      return (await db.send(new GetCommand({ TableName: tables[source], Key: key, ConsistentRead: true }))).Item as T | undefined
    },
    commit: (items: Transaction) => records.transact(items).catch(error => { if (error instanceof Stale) throw conflict(); throw error }),
    async addFact(id: string, day: string, values: MetricSet, reader?: string) {
      const lane = [...id].reduce((value, ch) => (value + ch.charCodeAt(0)) % 4, 0)
      const entries = Object.entries(values).filter(([, value]) => value !== 0)
      if (!entries.length) return
      const names = Object.fromEntries(entries.map(([key], i) => [`#m${i}`, key]))
      const amounts = Object.fromEntries(entries.map(([, value], i) => [`:m${i}`, value]))
      const fact = { pk: `FACT#${id}`, sk: 'META' }
      if (await records.get(fact)) return
      const items: Transaction = [
        records.put({ ...fact, version: 1, day }),
        ...(reader ? [records.put({ pk: `ACTIVE#${lane}`, sk: `${day}#${reader}`, version: 1,
          ttl: Math.floor(Date.parse(day) / 1000) + (370 * 86400) })] : []),
        { Update: { TableName: tables.admin, Key: { pk: `DAILY#${lane}`, sk: day },
          UpdateExpression: 'ADD ' + entries.map((_, i) => `#m${i} :m${i}`).join(', '),
          ExpressionAttributeNames: names, ExpressionAttributeValues: amounts } },
      ]
      try { await db.send(new TransactWriteCommand({ TransactItems: items })) }
      catch (error) {
        if (await records.get(fact)) return
        throw error
      }
    },
    async active(from: string, to: string) {
      const pages = await Promise.all([0, 1, 2, 3].map(lane => db.send(new QueryCommand({ TableName: tables.admin,
        KeyConditionExpression: 'pk = :pk AND sk BETWEEN :from AND :to', ExpressionAttributeValues: { ':pk': `ACTIVE#${lane}`, ':from': `${from}#`, ':to': `${to}#~` },
        ExpressionAttributeNames: { '#sk': 'sk' }, ProjectionExpression: '#sk', Limit: 2000, ConsistentRead: true }))));
      if (pages.some(page => page.LastEvaluatedKey)) return undefined
      return new Set(pages.flatMap(page => (page.Items ?? []).map(item => String(item.sk).slice(11))))
    },
    async metrics(from: string, to: string) {
      const results = await Promise.all([0, 1, 2, 3].map(async lane => {
        const rows: (MetricSet & { sk: string })[] = []
        let cursor: Record<string, unknown> | undefined
        do {
          const result = await db.send(new QueryCommand({ TableName: tables.admin, KeyConditionExpression: 'pk = :pk AND sk BETWEEN :from AND :to',
            ExpressionAttributeValues: { ':pk': `DAILY#${lane}`, ':from': from, ':to': to }, ExclusiveStartKey: cursor, ConsistentRead: true }))
          rows.push(...(result.Items ?? []) as typeof rows)
          cursor = result.LastEvaluatedKey
        } while (cursor)
        return rows
      }))
      return results.flat()
    },
  }
}
export type AdminStore = ReturnType<typeof createAdminStore>

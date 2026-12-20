import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { HttpError } from '../utils/http.ts'
import type { RentalRow } from '../rentals/records.ts'
import type { Preferences, Turn } from './contracts.ts'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })
const key = (actor: string, sk: string) => ({ pk: `USER#${actor}`, sk })
const conditional = (error: unknown) => error instanceof Error && error.name === 'ConditionalCheckFailedException'
export type History = { version: number; turns: Turn[]; ttl?: number }
export type CachedReasons = Record<string, string>

export function createAiStore(table: string, rentalTable: string, client = db) {
  async function get<T>(Key: { pk: string; sk: string }, TableName = table) {
    return (await client.send(new GetCommand({ TableName, Key, ConsistentRead: true }))).Item as T | undefined
  }
  async function history(actor: string, now: Date) {
    const row = await get<History>(key(actor, 'HISTORY'))
    return row ? { ...row, turns: (row.ttl ?? 0) > now.getTime() / 1000 ? row.turns : [] } : { version: 0, turns: [] }
  }
  async function append(actor: string, expected: number, turns: Turn[], now: Date) {
    try {
      await client.send(new PutCommand({ TableName: table, Item: { ...key(actor, 'HISTORY'), version: expected + 1, turns,
        ttl: Math.floor(now.getTime() / 1000) + 30 * 86400 },
        ...(expected ? { ConditionExpression: '#v = :expected', ExpressionAttributeNames: { '#v': 'version' }, ExpressionAttributeValues: { ':expected': expected } }
          : { ConditionExpression: 'attribute_not_exists(pk)' }) }))
    } catch (error) { if (conditional(error)) throw new HttpError(409, 'AI_HISTORY_CHANGED', 'The conversation changed. Refresh and try again.'); throw error }
  }
  return {
    history, append,
    async clearHistory(actor: string) {
      await client.send(new UpdateCommand({ TableName: table, Key: key(actor, 'HISTORY'),
        UpdateExpression: 'SET turns = :empty, #ttl = :ttl ADD #v :one', ExpressionAttributeNames: { '#v': 'version', '#ttl': 'ttl' },
        ExpressionAttributeValues: { ':empty': [], ':one': 1, ':ttl': Math.floor(Date.now() / 1000) + 3600 } }))
    },
    async reserve(actor: string, now: Date, max: number, mode: 'text' | 'vision' | 'moderation') {
      const day = now.toISOString().slice(0, 10)
      try {
        await client.send(new UpdateCommand({ TableName: table, Key: key(actor, `USAGE#${day}#${mode}`),
          UpdateExpression: 'SET #ttl = :ttl ADD #count :one', ConditionExpression: 'attribute_not_exists(#count) OR #count < :max',
          ExpressionAttributeNames: { '#ttl': 'ttl', '#count': 'count' },
          ExpressionAttributeValues: { ':ttl': Math.floor(now.getTime() / 1000) + 172800, ':one': 1, ':max': max } }))
      } catch (error) {
        if (conditional(error)) throw new HttpError(429, 'AI_DAILY_QUOTA', 'Your daily AI allowance has been used. Try again after midnight UTC.')
        throw error
      }
    },
    async preferences(actor: string) { return (await get<{ data: Preferences }>(key(actor, 'PREFERENCES')))?.data },
    async savePreferences(actor: string, data: Preferences) {
      await client.send(new PutCommand({ TableName: table, Item: { ...key(actor, 'PREFERENCES'), data } }))
      await client.send(new DeleteCommand({ TableName: table, Key: key(actor, 'RECOMMENDATIONS') }))
    },
    async deletePreferences(actor: string) {
      for (const sk of ['PREFERENCES', 'RECOMMENDATIONS']) await client.send(new DeleteCommand({ TableName: table, Key: key(actor, sk) }))
    },
    async cached(actor: string, signature: string, now: Date) {
      const row = await get<{ signature: string; ttl: number; reasons: CachedReasons }>(key(actor, 'RECOMMENDATIONS'))
      return row?.signature === signature && row.ttl > now.getTime() / 1000 ? row.reasons : undefined
    },
    async cache(actor: string, signature: string, reasons: CachedReasons, now: Date) {
      await client.send(new PutCommand({ TableName: table, Item: { ...key(actor, 'RECOMMENDATIONS'), signature, reasons, ttl: Math.floor(now.getTime() / 1000) + 900 } }))
    },
    rental: (id: string) => get<RentalRow>({ pk: `RENTAL#${id}`, sk: 'STATE' }, rentalTable),
    calendar: (id: string) => get<import('../rentals/records.ts').CalendarRow>({ pk: `LISTING#${id}`, sk: 'CALENDAR' }, rentalTable),
    rates: (id: string) => get<import('../rentals/records.ts').AccountRow>({ pk: `USER#${id}`, sk: 'ACCOUNT' }, rentalTable),
    async rentalIds(actor: string) {
      const result = await client.send(new QueryCommand({ TableName: rentalTable, ConsistentRead: true, Limit: 16,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)', ExpressionAttributeValues: { ':pk': `USER#${actor}`, ':prefix': 'RENTAL#' } }))
      return (result.Items ?? []).map(item => (item.sk as string).slice(7))
    },
  }
}
export type AiStore = ReturnType<typeof createAiStore>

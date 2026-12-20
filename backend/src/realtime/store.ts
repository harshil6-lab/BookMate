import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb'

export type Key = { pk: string; sk: string }
export type Row = Key & { version: number }
export class Stale extends Error {}
const defaults = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })
export type Writes = NonNullable<TransactWriteCommandInput['TransactItems']>
export const userKey = (user: string, sk: string): Key => ({ pk: `USER#${user}`, sk })
export const threadKey = (id: string, sk = 'META'): Key => ({ pk: `CHAT#${id}`, sk })
export const seqKey = (seq: number) => 'MESSAGE#' + String(seq).padStart(16, '0')

export function createRealtimeStore(table: string, client = defaults) {
  const condition = (version: number) => version
    ? { ConditionExpression: '#v = :old', ExpressionAttributeNames: { '#v': 'version' }, ExpressionAttributeValues: { ':old': version } }
    : { ConditionExpression: 'attribute_not_exists(pk)' }
  async function transact(writes: Writes) {
    try { await client.send(new TransactWriteCommand({ TransactItems: writes })) }
    catch (error) {
      if (error instanceof Error && (error.name === 'TransactionConflictException' ||
        error.name === 'TransactionCanceledException' && 'CancellationReasons' in error && Array.isArray(error.CancellationReasons) &&
        error.CancellationReasons.some(reason => ['ConditionalCheckFailed', 'TransactionConflict'].includes(reason.Code)))) throw new Stale()
      throw error
    }
  }
  function put<T extends Row>(row: T) { return { Put: { TableName: table, Item: row, ...condition(row.version - 1) } } }
  function check(key: Key, version: number, from = table) { return { ConditionCheck: { TableName: from, Key: key, ...condition(version) } } }
  function remove(key: Key, version: number) { return { Delete: { TableName: table, Key: { pk: key.pk, sk: key.sk }, ...condition(version) } } }
  return {
    async get<T>(key: Record<string, string>, from = table) {
      return (await client.send(new GetCommand({ TableName: from, Key: key, ConsistentRead: true }))).Item as T | undefined
    },
    async page<T>(key: Key, { limit = 30, cursor, ascending = false }: { limit?: number; cursor?: string; ascending?: boolean } = {}) {
      const page = await client.send(new QueryCommand({
        TableName: table, KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
        ExpressionAttributeValues: { ':pk': key.pk, ':prefix': key.sk }, ConsistentRead: true, Limit: limit,
        ScanIndexForward: ascending, ExclusiveStartKey: cursor ? { pk: key.pk, sk: cursor } : undefined,
      }))
      return { items: (page.Items ?? []) as T[], cursor: page.LastEvaluatedKey?.sk as string | undefined }
    },
    async all<T>(key: Key) {
      const result: T[] = []
      let cursor: string | undefined
      do {
        const page = await client.send(new QueryCommand({ TableName: table, KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
          ExpressionAttributeValues: { ':pk': key.pk, ':prefix': key.sk }, ConsistentRead: true, ExclusiveStartKey: cursor ? { pk: key.pk, sk: cursor } : undefined }))
        result.push(...(page.Items ?? []) as T[])
        cursor = page.LastEvaluatedKey?.sk as string | undefined
      } while (cursor)
      return result
    },
    transact, put, check, remove,
    async insert<T extends Row>(row: T) {
      try { await client.send(new PutCommand({ TableName: table, Item: row, ...condition(0) })); return true }
      catch (error) { if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return false; throw error }
    },
    async drop(key: Key) { await client.send(new DeleteCommand({ TableName: table, Key: key })) },
  }
}
export type RealtimeStore = ReturnType<typeof createRealtimeStore>

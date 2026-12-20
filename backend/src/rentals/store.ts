import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import type { TransactWriteCommandInput, QueryCommandOutput } from '@aws-sdk/lib-dynamodb'
import type { FinanceAccount } from '../domain/finance.ts'
import type { ListingRecord, ProfileRecord } from '../marketplace/model.ts'
import { accountKey, calendarKey, rentalKey, type AccountRow, type CalendarRow, type Commit, type Key, type Receipt, type RentalRow, type Versioned } from './records.ts'

export class ConcurrentWrite extends Error {}
export type RentalStore = ReturnType<typeof createRentalStore>
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })
type Transaction = NonNullable<TransactWriteCommandInput['TransactItems']>

export function createRentalStore(tables: { engine: string; listings: string; users: string }, client = db) {
  async function get<T>(table: string, key: Record<string, string>) {
    return (await client.send(new GetCommand({ TableName: table, Key: key, ConsistentRead: true }))).Item as T | undefined
  }
  const condition = (expected: number) => expected ? {
    ConditionExpression: '#v = :v', ExpressionAttributeNames: { '#v': 'version' }, ExpressionAttributeValues: { ':v': expected },
  } : { ConditionExpression: 'attribute_not_exists(pk)' }
  const unique = (item: Key) => ({ Put: { TableName: tables.engine, Item: item, ConditionExpression: 'attribute_not_exists(pk)' } })
  return {
    rental: (id: string) => get<RentalRow>(tables.engine, rentalKey(id)),
    async benefits(id: string) {
      const result = await client.send(new GetCommand({
        TableName: tables.engine, Key: accountKey(id), ConsistentRead: true,
        ProjectionExpression: '#account.memberships, #account.promoted', ExpressionAttributeNames: { '#account': 'account' },
      }))
      return result.Item?.account as Pick<FinanceAccount, 'memberships' | 'promoted'> | undefined
    },
    account: (id: string) => get<AccountRow>(tables.engine, accountKey(id)),
    calendar: (id: string) => get<CalendarRow>(tables.engine, calendarKey(id)),
    receipt: (key: Key) => get<Receipt>(tables.engine, key),
    profile: async (id: string) => (await get<ProfileRecord>(tables.users, { id }))?.profile,
    listing: (id: string) => get<ListingRecord>(tables.listings, { id }),
    async index(partition: string) {
      const result: RentalRow[] = []
      let cursor: QueryCommandOutput['LastEvaluatedKey']
      do {
        const page = await client.send(new QueryCommand({
          TableName: tables.engine, KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
          ExpressionAttributeValues: { ':pk': partition, ':prefix': 'RENTAL#' },
          ConsistentRead: true, ExclusiveStartKey: cursor, Limit: 40,
        }))
        const rows = await Promise.all((page.Items ?? []).map(row => get<RentalRow>(tables.engine, rentalKey((row.sk as string).slice(7)))))
        result.push(...rows.filter((row): row is RentalRow => Boolean(row)))
        cursor = page.LastEvaluatedKey
      } while (cursor)
      return result
    },
    async reminder(row: Versioned, item: Key & { notice: string }) {
      try { await client.send(new TransactWriteCommand({ TransactItems: [
        { ConditionCheck: { TableName: tables.engine, Key: { pk: row.pk, sk: row.sk }, ...condition(row.version) } }, unique(item),
      ] })) } catch (error) {
        if (await get(tables.engine, { pk: item.pk, sk: item.sk })) return
        if (error instanceof Error && error.name === 'TransactionCanceledException') throw new ConcurrentWrite()
        throw error
      }
    },
    async commit(change: Commit) {
      const items: Transaction = [{ Put: { TableName: tables.engine, Item: change.state, ...condition(change.state.version - 1) } }]
      if (change.calendar) items.push({ Put: { TableName: tables.engine, Item: change.calendar, ...condition(change.calendar.version - 1) } })
      if (change.listing) {
        const { item, activeRentals, status } = change.listing
        items.push({ Update: {
          TableName: tables.listings, Key: { id: item.id }, ConditionExpression: '#version = :old AND ownerId = :owner',
          UpdateExpression: 'SET #copy.#status = :status, activeRentals = :count, #version = :new',
          ExpressionAttributeNames: { '#copy': 'copy', '#status': 'status', '#version': 'version' },
          ExpressionAttributeValues: { ':old': item.version, ':owner': item.ownerId, ':status': status, ':count': activeRentals, ':new': item.version + 1 },
        } })
      } else if (change.listingVersion) {
        const { id, version } = change.listingVersion
        items.push({ ConditionCheck: { TableName: tables.listings, Key: { id }, ...condition(version) } })
      }
      for (const membership of change.memberships ?? []) {
        items.push({ ConditionCheck: { TableName: tables.engine, Key: membership.key, ...condition(membership.version) } })
      }
      for (const item of change.pointers ?? []) items.push(unique(item))
      if (change.receipt) items.push(unique(change.receipt))
      if (change.audit) items.push(unique(change.audit))
      if (change.outbox) items.push(unique(change.outbox))
      try { await client.send(new TransactWriteCommand({ TransactItems: items })) }
      catch (error) {
        if (error instanceof Error && error.name === 'TransactionConflictException') throw new ConcurrentWrite()
        if (error instanceof Error && error.name === 'TransactionCanceledException' && 'CancellationReasons' in error
          && Array.isArray(error.CancellationReasons) && error.CancellationReasons.some(reason =>
            reason.Code === 'ConditionalCheckFailed' || reason.Code === 'TransactionConflict')) throw new ConcurrentWrite()
        throw error
      }
    },
  }
}

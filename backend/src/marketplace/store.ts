import { createHash } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { BatchGetCommand, DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, type QueryCommandInput } from '@aws-sdk/lib-dynamodb'
import { HttpError } from '../utils/http.ts'
import { visibleListing, type BookData, type BookRecord, type ListingRecord, type Page, type ProfileRecord, type Query } from './model.ts'
import { invalid } from './validation.ts'

export interface MarketplaceStore {
  profile(id: string): Promise<ProfileRecord | undefined>
  ensureProfile(id: string): Promise<ProfileRecord>
  saveProfile(profile: ProfileRecord, version: number): Promise<void>
  book(id: string): Promise<BookRecord | undefined>
  books(query: Query): Promise<Page<BookRecord>>
  listing(id: string): Promise<ListingRecord | undefined>
  listings(query: Query, owner?: string): Promise<Page<ListingRecord>>
  saveListing(item: ListingRecord, expected?: number): Promise<void>
  deleteListing(id: string, owner: string, version: number): Promise<void>
  wishlist(owner: string, query: Query): Promise<Page<ListingRecord>>
  addWish(owner: string, id: string): Promise<void>
  deleteWish(owner: string, id: string): Promise<void>
}

type Tables = { users: string; books: string; listings: string; wishlists: string }
type Keys = NonNullable<QueryCommandInput['ExclusiveStartKey']>
export const conflict = () => new HttpError(409, 'CONFLICT', 'The record changed or is locked. Refresh and try again.')
export const bookId = (book: BookData) => createHash('sha256').update(JSON.stringify(book)).digest('hex')
const isConditional = (error: unknown) => error instanceof Error && (error.name === 'ConditionalCheckFailedException' ||
  (error.name === 'TransactionCanceledException' && 'CancellationReasons' in error && Array.isArray(error.CancellationReasons)
    && error.CancellationReasons.some(reason => reason?.Code === 'ConditionalCheckFailed')))

function cursorFor(scope: string, key?: Keys) {
  return key && Buffer.from(JSON.stringify({ scope, key })).toString('base64url')
}
function startKey(cursor: string | undefined, scope: string, field: string, partition: string, keyNames: string[]) {
  if (!cursor) return undefined
  try {
    const decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    const key: Keys = decoded.key
    if (decoded.scope !== scope || !key || key[field] !== partition || Object.keys(key).length !== keyNames.length
      || keyNames.some(name => typeof key[name] !== 'string' || !key[name] || key[name].length > 250)) throw new Error()
    return key
  } catch { return invalid('Invalid pagination cursor for this query.') }
}

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })

export function createStore(tables: Tables, client = db): MarketplaceStore {
  async function get<T>(TableName: string, Key: Keys): Promise<T | undefined> {
    return (await client.send(new GetCommand({ TableName, Key, ConsistentRead: true }))).Item as T | undefined
  }
  async function readPage<T>(table: string, query: Query, field: string, partition: string, keys: string[], index?: string) {
    const scope = JSON.stringify([index ?? table, partition, query.order, query.status, query.city, query.priceMax])
    const result = await client.send(new QueryCommand({
      TableName: table, IndexName: index, ConsistentRead: index ? undefined : true,
      KeyConditionExpression: '#partition = :partition', ExpressionAttributeNames: { '#partition': field },
      ExpressionAttributeValues: { ':partition': partition }, ScanIndexForward: query.order === 'oldest',
      Limit: query.limit, ExclusiveStartKey: startKey(query.cursor, scope, field, partition, keys),
    }))
    return { items: (result.Items ?? []) as T[], cursor: cursorFor(scope, result.LastEvaluatedKey) }
  }
  async function currentListings(ids: string[]) {
    if (!ids.length) return []
    const rows = new Map<string, ListingRecord>()
    let keys = ids.map(id => ({ id }))
    for (let attempt = 0; keys.length && attempt < 4; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 25 * 2 ** attempt))
      const response = await client.send(new BatchGetCommand({ RequestItems: { [tables.listings]: { Keys: keys, ConsistentRead: true } } }))
      for (const value of response.Responses?.[tables.listings] ?? []) rows.set(value.id, value as ListingRecord)
      keys = (response.UnprocessedKeys?.[tables.listings]?.Keys ?? []) as typeof keys
    }
    if (keys.length) throw new HttpError(503, 'UNAVAILABLE', 'Listings are temporarily unavailable.')
    return ids.flatMap(id => rows.get(id) ?? [])
  }
  const ownership = 'ownerId = :owner AND #version = :version AND (#copy.#status IN (:draft, :available, :unavailable)) AND (attribute_not_exists(activeRentals) OR activeRentals = :zero)'
  const ownershipNames = { '#copy': 'copy', '#status': 'status', '#version': 'version' }
  const ownershipValues = (owner: string, expected: number) => ({ ':owner': owner, ':version': expected, ':draft': 'draft', ':available': 'available', ':unavailable': 'unavailable', ':zero': 0 })

  return {
    profile: id => get<ProfileRecord>(tables.users, { id }),
    async ensureProfile(id) {
      const existing = await get<ProfileRecord>(tables.users, { id })
      if (existing) return existing
      const item = { id, profile: null, version: 1, createdAt: new Date().toISOString() }
      try {
        await client.send(new PutCommand({ TableName: tables.users, Item: item, ConditionExpression: 'attribute_not_exists(id)' }))
        return item
      } catch (error) {
        if (!isConditional(error)) throw error
        const winner = await get<ProfileRecord>(tables.users, { id })
        if (!winner) throw conflict()
        return winner
      }
    },
    async saveProfile(item, expected) {
      try {
        await client.send(new PutCommand({ TableName: tables.users, Item: { ...item, version: expected + 1 },
          ConditionExpression: '#version = :expected', ExpressionAttributeNames: { '#version': 'version' }, ExpressionAttributeValues: { ':expected': expected } }))
      } catch (error) { if (isConditional(error)) throw conflict(); throw error }
    },
    async book(id) {
      const item = await get<{ metadata: BookData }>(tables.books, { id })
      return item && { ...item.metadata, id }
    },
    async books(query) {
      type Item = { id: string; metadata: BookData }
      const result = query.isbn
        ? await readPage<Item>(tables.books, query, 'isbn', query.isbn, ['id', 'isbn', 'bookOrder'], 'ByIsbn')
        : await readPage<Item>(tables.books, query, 'bookCatalog', 'public', ['id', 'bookCatalog', 'bookOrder'], 'BookCatalog')
      return { ...result, items: result.items.map(({ id, metadata }) => ({ ...metadata, id } satisfies BookRecord)) }
    },
    listing: id => get<ListingRecord>(tables.listings, { id }),
    async listings(query, owner) {
      const field = owner ? 'ownerId' : query.category ? 'marketCategory' : 'marketAvailability'
      const partition = owner ?? query.category ?? 'published'
      const index = owner ? 'ByOwner' : query.category ? 'ByCategory' : 'ByAvailability'
      const { items, cursor } = await readPage<{ id: string }>(tables.listings, query, field, partition, ['id', field, 'listingOrder'], index)
      const rows = await currentListings(items.map(item => item.id))
      return { cursor, items: rows.filter(row => owner ? row.ownerId === owner : visibleListing(row)
        && (!query.category || query.category === row.book.category)
        && (!query.status || query.status === 'published' || query.status === row.copy.status)
        && (!query.city || query.city.toLowerCase() === row.copy.city.toLowerCase())
        && (query.priceMax === undefined || row.copy.pricePaise <= query.priceMax)) }
    },
    async saveListing(item, expected) {
      const visible = visibleListing(item)
      const listing = { ...item, listingOrder: `${item.createdAt}#${item.id}`,
        marketAvailability: visible ? 'published' : undefined, marketCategory: visible ? item.book.category : undefined }
      const put = { TableName: tables.listings, Item: listing, ConditionExpression: expected === undefined ? 'attribute_not_exists(id)' : ownership,
        ...(expected === undefined ? {} : { ExpressionAttributeNames: ownershipNames, ExpressionAttributeValues: ownershipValues(item.ownerId, expected) }) }
      try {
        if (!visible) await client.send(new PutCommand(put))
        else {
          const { book, bookId: id } = item
          await client.send(new TransactWriteCommand({ TransactItems: [
            { Update: { TableName: tables.books, Key: { id },
              UpdateExpression: 'SET bookCatalog = if_not_exists(bookCatalog, :catalog), bookOrder = if_not_exists(bookOrder, :order), #metadata = if_not_exists(#metadata, :book)'
                + (book.isbn ? ', isbn = if_not_exists(isbn, :isbn)' : ''),
              ExpressionAttributeNames: { '#metadata': 'metadata' },
              ExpressionAttributeValues: { ':catalog': 'public', ':order': `${item.createdAt}#${id}`, ':book': book, ...(book.isbn ? { ':isbn': book.isbn } : {}) } } },
            { Put: put },
          ] }))
        }
      } catch (error) { if (isConditional(error)) throw conflict(); throw error }
    },
    async deleteListing(id, owner, expected) {
      try {
        await client.send(new DeleteCommand({ TableName: tables.listings, Key: { id }, ConditionExpression: ownership,
          ExpressionAttributeNames: ownershipNames, ExpressionAttributeValues: ownershipValues(owner, expected) }))
      } catch (error) { if (isConditional(error)) throw conflict(); throw error }
    },
    async wishlist(owner, query) {
      const { items, cursor } = await readPage<{ listingId: string }>(tables.wishlists, query, 'ownerId', owner, ['ownerId', 'listingId'])
      return { cursor, items: (await currentListings(items.map(item => item.listingId))).filter(visibleListing) }
    },
    async addWish(owner, id) {
      try {
        await client.send(new TransactWriteCommand({ TransactItems: [
          { ConditionCheck: { TableName: tables.listings, Key: { id }, ConditionExpression: 'marketAvailability = :public', ExpressionAttributeValues: { ':public': 'published' } } },
          { Put: { TableName: tables.wishlists, Item: { ownerId: owner, listingId: id } } },
        ] }))
      } catch (error) {
        if (isConditional(error)) throw new HttpError(404, 'NOT_FOUND', 'The published listing was not found.')
        throw error
      }
    },
    async deleteWish(owner, id) { await client.send(new DeleteCommand({ TableName: tables.wishlists, Key: { ownerId: owner, listingId: id } })) },
  }
}

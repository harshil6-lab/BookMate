import { createHash, randomUUID } from 'node:crypto'
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { hasPlan, type FinanceAccount } from '../domain/finance.ts'
import { businessDay } from '../domain/listingDetails.ts'
import { readConfig } from '../config/environment.ts'
import { requirePrincipal } from '../middleware/authorization.ts'
import { corsHeaders } from '../middleware/cors.ts'
import { errorResponse, HttpError, json } from '../utils/http.ts'
import { logRequest } from '../utils/logging.ts'
import { maxImageBytes, ownedUpload, uploadType, type MediaStore } from './images.ts'
import { published, type ImageSlot, type ListingRecord, type ListingView, type Page, type PhotoSlot, type ProfileRecord } from './model.ts'
import { bookId, conflict, type MarketplaceStore } from './store.ts'
import { bookData, copyData, fields, id, invalid, number, pageQuery, profileData, slot, text, uploads, version } from './validation.ts'

type Event = APIGatewayProxyEventV2WithJWTAuthorizer
type Benefits = Pick<FinanceAccount, 'memberships' | 'promoted'>
const notFound = () => new HttpError(404, 'NOT_FOUND', 'The requested record was not found.')
function body(event: Event) {
  if (!event.body || event.isBase64Encoded || Buffer.byteLength(event.body) > 24000) return invalid('Send a JSON object under 24 KB.')
  try { return JSON.parse(event.body) as unknown }
  catch { return invalid('The request contains invalid JSON.') }
}

export function createMarketplaceHandler(store: MarketplaceStore, media: MediaStore, env: NodeJS.ProcessEnv = process.env,
  membership: (id: string) => Promise<Benefits | undefined> = async () => undefined) {
  async function profileView(row: ProfileRecord) {
    return row.profile && { ...row.profile, id: row.id, photo: row.imageKey ? await media.read(row.imageKey) : undefined }
  }
  const view = async ({ imageKeys, activeRentals: _activeRentals, id, ownerId, bookId, book, copy, createdAt, updatedAt, version }: ListingRecord, ownerName?: string, finance?: Benefits): Promise<ListingView> => ({
    id, ownerId, bookId, book, copy, createdAt, updatedAt, version, ownerName,
    promoted: copy.status === 'available' && Boolean(finance && hasPlan(finance, 'lender', businessDay(new Date())) && finance.promoted.includes(id)),
    photos: Object.fromEntries(await Promise.all(Object.entries(imageKeys).map(async ([slot, key]) => [slot, await media.read(key)]))),
  })
  async function pageView(page: Page<ListingRecord>) {
    const names = new Map<string, Promise<string | undefined>>()
    const plans = new Map<string, Promise<Benefits | undefined>>()
    const account = (id: string) => {
      let result = plans.get(id)
      if (!result) { result = membership(id); plans.set(id, result) }
      return result
    }
    const ownerName = (id: string) => {
      let result = names.get(id)
      if (!result) { result = store.profile(id).then(row => row?.profile?.name); names.set(id, result) }
      return result
    }
    return { items: await Promise.all(page.items.map(async row => view(row, await ownerName(row.ownerId), await account(row.ownerId)))), cursor: page.cursor }
  }
  async function owned(id: string, owner: string, expected: number) {
    const item = await store.listing(id)
    if (!item) throw notFound()
    if (item.ownerId !== owner) throw new HttpError(403, 'FORBIDDEN', 'Only the listing owner can make this change.')
    if (item.version !== expected || item.activeRentals || item.copy.status === 'reserved' || item.copy.status === 'rented') throw conflict()
    return item
  }
  async function publishPhotos(owner: string, changes: Partial<Record<ImageSlot, string | null>>, current: ListingRecord['imageKeys'] = {}) {
    const imageKeys = { ...current }
    const entries = Object.entries(changes) as [PhotoSlot, string | null][]
    for (const [slot, key] of entries) if (key) ownedUpload(owner, slot, key)
    for (const [slot, key] of entries) {
      if (key) imageKeys[slot] = await media.publish(owner, slot, key)
      else delete imageKeys[slot]
    }
    return imageKeys
  }

  return async (event: Event) => {
    const route = event?.routeKey ?? 'unknown'
    const requestId = event?.requestContext?.requestId
    let headers: Record<string, string> = { vary: 'Origin' }
    try {
      if (event?.version !== '2.0' || !event.headers || !event.requestContext?.http
        || !route.startsWith(`${event.requestContext.http.method} `)) return invalid('Invalid HTTP API request.')
      headers = corsHeaders(event.headers.origin, readConfig(env).allowedOrigins)
      const result = await handle(event)
      logRequest(requestId, route, result.status)
      return json(result.status, result.value, headers)
    } catch (error) {
      const result = errorResponse(error, requestId, headers)
      logRequest(requestId, route, result.statusCode)
      return result
    }
  }

  async function handle(event: Event): Promise<{ status: number; value: object }> {
    const ok = (value: object, status = 200) => ({ status, value })
    const route = event.routeKey
    const params = event.pathParameters ?? {}
    const query = event.queryStringParameters ?? {}
    switch (route) {
      case 'GET /books': return ok(await store.books(pageQuery(query, 'books')))
      case 'GET /books/{id}': {
        const book = await store.book(id(params.id))
        if (!book) throw notFound()
        return ok(book)
      }
      case 'GET /listings': return ok(await pageView(await store.listings(pageQuery(query, 'market'))))
      case 'GET /listings/{id}': {
        const item = await store.listing(id(params.id))
        if (!item || !published(item.copy.status)) throw notFound()
        const [profile, finance] = await Promise.all([store.profile(item.ownerId), membership(item.ownerId)])
        return ok(await view(item, profile?.profile?.name, finance))
      }
      case 'GET /users/{id}': {
        const row = await store.profile(id(params.id))
        const profile = row && await profileView(row)
        if (!profile) throw notFound()
        return ok(profile)
      }
    }

    const issuer = env.COGNITO_ISSUER
    const clientId = env.COGNITO_CLIENT_ID
    if (!issuer || !clientId) throw new Error('Missing Cognito configuration')
    const principal = requirePrincipal(event, { issuer, clientId })
    const owner = id(principal.sub)
    switch (route) {
      case 'GET /me': {
        const row = await store.ensureProfile(owner)
        return ok({ ...principal, profile: await profileView(row), profileVersion: row.version })
      }
      case 'PATCH /me': {
        const input = fields(body(event), ['version', 'profile', 'upload'])
        const expected = version(input.version)
        const row = await store.ensureProfile(owner)
        if (row.version !== expected) throw conflict()
        const profile = profileData(input.profile, row.profile)
        const imageKey = input.upload === undefined ? row.imageKey : input.upload === null ? undefined
          : await media.publish(owner, 'avatar', text(input.upload, 'upload key', 180, true)!)
        const item = { ...row, profile, imageKey, version: expected + 1 }
        await store.saveProfile(item, expected)
        return ok({ ...principal, profile: await profileView(item), profileVersion: item.version })
      }
      case 'POST /me/uploads': {
        const input = fields(body(event), ['slot', 'contentType', 'size'])
        return ok(await media.authorize(owner, slot(input.slot), uploadType(input.contentType), number(input.size, 'image size', 1, maxImageBytes)), 201)
      }
      case 'GET /me/listings': return ok(await pageView(await store.listings(pageQuery(query, 'private'), owner)))
      case 'POST /listings': {
        const input = fields(body(event), ['id', 'book', 'copy', 'uploads'])
        return createCopy(input)
      }
      case 'POST /me/listings/bulk': {
        const finance = await membership(owner)
        if (!finance || !hasPlan(finance, 'lender', businessDay(new Date()))) throw new HttpError(403, 'FORBIDDEN', 'Lender Pro is required for bulk listing.')
        const { items } = fields(body(event), ['items'])
        if (!Array.isArray(items) || !items.length || items.length > 5) return invalid('Submit between one and five physical copies.')
        const drafts = items.map(value => fields(value, ['id', 'book', 'copy']))
        for (const draft of drafts) { id(draft.id); bookData(draft.book); copyData(draft.copy) }
        const copies: object[] = []
        for (const draft of drafts) copies.push((await createCopy(draft)).value)
        return ok({ items: copies }, 201)
      }
      case 'PATCH /listings/{id}': {
        const input = fields(body(event), ['version', 'book', 'copy', 'uploads'])
        const expected = version(input.version)
        const row = await owned(id(params.id), owner, expected)
        const book = input.book === undefined ? row.book : bookData(input.book, row.book)
        const copy = input.copy === undefined ? row.copy : copyData(input.copy, row.copy)
        const imageKeys = input.uploads === undefined ? row.imageKeys : await publishPhotos(owner, uploads(input.uploads), row.imageKeys)
        const item = { ...row, book, bookId: bookId(book), copy, imageKeys, updatedAt: new Date().toISOString(), version: expected + 1 }
        await store.saveListing(item, expected)
        return ok(await view(item, (await store.profile(owner))?.profile?.name))
      }
      case 'DELETE /listings/{id}': {
        const expected = version(query.version && /^\d+$/.test(query.version) ? Number(query.version) : undefined)
        const item = await owned(id(params.id), owner, expected)
        await store.deleteListing(item.id, owner, expected)
        return ok({ deleted: true })
      }
      case 'GET /me/wishlist': return ok(await pageView(await store.wishlist(owner, pageQuery(query, 'private'))))
      case 'POST /me/wishlist': {
        const input = fields(body(event), ['listingId'])
        await store.addWish(owner, id(input.listingId))
        return ok({ saved: true })
      }
      case 'DELETE /me/wishlist/{listingId}': {
        await store.deleteWish(owner, id(params.listingId))
        return ok({ deleted: true })
      }
      default: throw notFound()
    }

    async function createCopy(input: Record<string, unknown>) {
      const book = bookData(input.book)
      const copy = copyData(input.copy)
      const listingId = input.id === undefined ? randomUUID() : id(input.id)
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(listingId)) return invalid('New listing identifiers must be UUIDs.')
      const changes = input.uploads === undefined ? {} : uploads(input.uploads)
      const creationHash = createHash('sha256').update(JSON.stringify([book, copy, Object.entries(changes).sort()])).digest('hex')
      const submitted = async (existing?: ListingRecord) => {
        if (!existing) return undefined
        if (existing.ownerId !== owner || existing.creationHash !== creationHash) throw conflict()
        return ok(await view(existing, (await store.profile(owner))?.profile?.name))
      }
      const replay = await submitted(await store.listing(listingId))
      if (replay) return replay
      const imageKeys = await publishPhotos(owner, changes)
      const now = new Date().toISOString()
      const item: ListingRecord = { id: listingId, ownerId: owner, bookId: bookId(book), book, copy, imageKeys, creationHash, version: 1, createdAt: now, updatedAt: now }
      try { await store.saveListing(item) }
      catch (error) {
        if (error instanceof HttpError && error.statusCode === 409) {
          const replay = await submitted(await store.listing(listingId))
          if (replay) return replay
        }
        throw error
      }
      return ok(await view(item, (await store.profile(owner))?.profile?.name), 201)
    }
  }
}

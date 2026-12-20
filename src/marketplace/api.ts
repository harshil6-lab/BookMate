import type { BookData, BookRecord, CopyData, ListingView, Page, PhotoSlot } from '../../backend/src/marketplace/model'
import { asBook } from '../../backend/src/marketplace/asBook.ts'
import { requestForSubject } from '../auth/cognito'
import type { Book, ListingDraft } from '../catalog'
import { toPaise } from '../money'
import { prepareJpeg, uploadImage } from './upload'

const base = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '')
type Endpoint = `/${string}`
const write = (method: string, data: object) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })

async function publicRequest<T>(path: Endpoint, signal?: AbortSignal): Promise<T> {
  if (!base) throw new Error('The marketplace API is not configured.')
  const response = await fetch(`${base}${path}`, { signal, cache: 'no-store', credentials: 'omit', redirect: 'error' })
  if (!response.ok) throw new Error(response.status === 404 ? 'This listing is no longer published.' : 'The marketplace is unavailable. Try again.')
  return response.json() as Promise<T>
}

export function listingPayload(draft: ListingDraft, status: 'available' | 'draft' | 'unavailable' = 'available') {
  const meta = draft.metadata
  const stated = meta?.dimensions?.match(/^\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*cm\s*$/i)
  const book: BookData = {
    title: draft.title, authors: draft.author.split(/\s*;\s*/).filter(Boolean), category: draft.category,
    subtitle: meta?.subtitle, isbn: draft.isbn || meta?.isbn10, edition: draft.edition, publisher: meta?.publisher,
    language: draft.language, year: meta?.year ? Number(meta.year) : undefined, pages: meta?.pages ? Number(meta.pages) : undefined,
    binding: draft.binding || undefined, description: draft.note, dimensionsText: meta?.dimensions,
    dimensions: stated ? { heightCm: Number(stated[1]), widthCm: Number(stated[2]), depthCm: Number(stated[3]) } : undefined,
  }
  const copy: CopyData = {
    status, condition: draft.condition, highlighting: draft.physical?.highlighting, handwriting: draft.physical?.handwriting,
    coverDamage: draft.physical?.coverDamage, missingPages: draft.physical?.missingPages, defects: draft.physical?.other, conditionNotes: draft.physical?.notes,
    pricePaise: toPaise(draft.price), depositPaise: toPaise(draft.deposit ?? 0),
    originalValuePaise: meta?.originalValue === undefined ? undefined : toPaise(meta.originalValue),
    minDays: draft.minDays ?? 1, maxDays: draft.maxDays ?? 14, city: draft.city, institution: draft.university, pickup: draft.area ?? '',
    blockedDates: draft.terms?.blockedDates ?? [], lateFeePaise: toPaise(draft.terms?.lateFee ?? 0),
    extension: draft.terms?.extension, cancellation: draft.terms?.cancellation, handover: draft.terms?.handover,
    delivery: draft.terms?.delivery && { feePaise: toPaise(draft.terms.delivery.fee), area: draft.terms.delivery.area },
    thickness: draft.inspection?.thickness,
  }
  return { book, copy }
}

async function pages(path: Endpoint, load: (path: Endpoint) => Promise<Page<ListingView>>) {
  const rows = new Map<string, Book>()
  let cursor: string | undefined
  for (let i = 0; i < 12; i++) {
    const page = await load(`${path}?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
    for (const row of page.items) rows.set(row.id, asBook(row))
    cursor = page.cursor
    if (!cursor || rows.size >= 500) break
  }
  return { books: [...rows.values()], partial: Boolean(cursor) }
}

export function marketplaceFor(subject?: string) {
  const authenticatedRequest = requestForSubject(subject)
  const pendingUploads = new WeakMap<object, Partial<Record<PhotoSlot, { key: string; expiresAt: number }>>>()
  return {
  list: (signal?: AbortSignal) => pages('/listings', path => publicRequest(path, signal)),
  async get(id: string, signal?: AbortSignal) { return asBook(await publicRequest(`/listings/${encodeURIComponent(id)}`, signal)) },
  async findBooks(isbn?: string) { return (await publicRequest<Page<BookRecord>>(`/books?limit=50${isbn ? `&isbn=${encodeURIComponent(isbn)}` : ''}`)).items },
  mine: (signal?: AbortSignal) => pages('/me/listings', path => authenticatedRequest(path, { signal }) as Promise<Page<ListingView>>),
  wishlist: (signal?: AbortSignal) => pages('/me/wishlist', path => authenticatedRequest(path, { signal }) as Promise<Page<ListingView>>),
  saveWish: (id: string) => authenticatedRequest('/me/wishlist', write('POST', { listingId: id })),
  dropWish: (id: string) => authenticatedRequest(`/me/wishlist/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  async create(draft: ListingDraft, status: 'available' | 'draft' = 'available', photos: Partial<Record<PhotoSlot, { src: string }>> = {}) {
    const uploads: Partial<Record<PhotoSlot, string>> = {}
    let cached = pendingUploads.get(photos)
    if (!cached) { cached = {}; pendingUploads.set(photos, cached) }
    for (const [name, photo] of Object.entries(photos)) {
      if (!photo) continue
      const slot = name as PhotoSlot
      const ticket = cached[slot]
      if (ticket && ticket.expiresAt > Date.now()) uploads[slot] = ticket.key
      else {
        const key = await uploadImage(authenticatedRequest, slot, await prepareJpeg(photo.src))
        cached[slot] = { key, expiresAt: Date.now() + 20 * 60_000 }
        uploads[slot] = key
      }
    }
    return asBook(await authenticatedRequest('/listings', write('POST', { id: draft.id, ...listingPayload(draft, status), uploads })) as ListingView)
  },
  async bulkCreate(drafts: ListingDraft[]) {
    const payload = { items: drafts.map(draft => ({ id: draft.id, ...listingPayload(draft) })) }
    const { items } = await authenticatedRequest('/me/listings/bulk', write('POST', payload)) as { items: ListingView[] }
    return items.map(asBook)
  },
  async update(book: Book, target?: 'available' | 'draft' | 'unavailable') {
    // Form edits affect only these fields. Keep the original bibliographic and physical data on the server.
    const patch = target ? { copy: { status: target } } : {
      book: { title: book.title, authors: book.author.split(/\s*;\s*/).filter(Boolean), description: book.note },
      copy: { pricePaise: toPaise(book.price), depositPaise: toPaise(book.deposit), city: book.city, pickup: book.area,
        originalValuePaise: book.metadata?.originalValue === undefined ? null : toPaise(book.metadata.originalValue) },
    }
    return asBook(await authenticatedRequest(`/listings/${encodeURIComponent(book.id)}`, write('PATCH', { version: book.version, ...patch })) as ListingView)
  },
  delete: (book: Book) => authenticatedRequest(`/listings/${encodeURIComponent(book.id)}?version=${book.version}`, { method: 'DELETE' }),
  }
}

export const marketplace = marketplaceFor()

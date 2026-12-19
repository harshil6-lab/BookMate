import type { BookData, BookRecord, CopyData, ListingView, Page, PhotoSlot } from '../../backend/src/marketplace/model'
import { authenticatedRequest } from '../auth/cognito'
import type { Book, ListingDraft } from '../catalog'
import { toPaise } from '../money'
import { prepareJpeg, uploadImage } from './upload'

const base = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '')
const pendingUploads = new WeakMap<object, Partial<Record<PhotoSlot, { key: string; expiresAt: number }>>>()
const slotLabels = { front: 'Front cover', back: 'Back cover', spine: 'Spine', edges: 'Page edges', condition: 'Condition detail' } as const
type Endpoint = `/${string}`
const write = (method: string, data: object) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })

async function publicRequest<T>(path: Endpoint, signal?: AbortSignal): Promise<T> {
  if (!base) throw new Error('The marketplace API is not configured.')
  const response = await fetch(`${base}${path}`, { signal, cache: 'no-store', credentials: 'omit', redirect: 'error' })
  if (!response.ok) throw new Error(response.status === 404 ? 'This listing is no longer published.' : 'The marketplace is unavailable. Try again.')
  return response.json() as Promise<T>
}

export function asBook(item: ListingView): Book {
  const { book, copy, photos } = item
  return {
    id: item.id, workId: item.bookId, title: book.title, author: book.authors.join(', '), authors: book.authors, note: book.description ?? '',
    isbn: book.isbn?.length === 13 ? book.isbn : '', category: book.category, edition: book.edition ?? 'Not specified',
    language: book.language ?? 'Not specified', binding: book.binding ?? '', dimensions: book.dimensions,
    city: copy.city, university: copy.institution ?? '', area: copy.pickup, condition: copy.condition ?? 'Not specified',
    price: copy.pricePaise / 100, deposit: copy.depositPaise / 100, minDays: copy.minDays, maxDays: copy.maxDays,
    paused: copy.status === 'draft' || copy.status === 'unavailable', listingStatus: copy.status,
    availability: copy.status === 'reserved' || copy.status === 'rented' ? 'On loan' : 'Available',
    owner: { id: item.ownerId, name: item.ownerName ?? 'Reader' },
    cover: '#173f35', tint: '#e9e8d9', coverInk: '#fff8e7', design: 1, distance: Infinity, verified: false, rating: null,
    genre: '', subject: '', keywords: '', popularity: 0, daysAgo: Math.max(0, (Date.now() - Date.parse(item.createdAt)) / 86400000),
    version: item.version,
    metadata: {
      subtitle: book.subtitle, isbn10: book.isbn?.length === 10 ? book.isbn : undefined, publisher: book.publisher,
      year: book.year?.toString(), pages: book.pages?.toString(),
      dimensions: book.dimensions ? `${book.dimensions.heightCm} × ${book.dimensions.widthCm} × ${book.dimensions.depthCm} cm` : book.dimensionsText,
      originalValue: copy.originalValuePaise === undefined ? undefined : copy.originalValuePaise / 100,
    },
    physical: copy.conditionNotes || copy.defects || copy.highlighting || copy.handwriting || copy.coverDamage || copy.missingPages
      ? { highlighting: !!copy.highlighting, handwriting: !!copy.handwriting, coverDamage: !!copy.coverDamage,
          missingPages: !!copy.missingPages, other: copy.defects ?? '', notes: copy.conditionNotes ?? '' } : undefined,
    terms: { blockedDates: copy.blockedDates, lateFee: copy.lateFeePaise / 100, extension: copy.extension ?? '',
      cancellation: copy.cancellation ?? '', handover: copy.handover ?? '',
      delivery: copy.delivery && { fee: copy.delivery.feePaise / 100, area: copy.delivery.area } },
    inspection: { front: photos.front, back: photos.back, spine: photos.spine, edges: photos.edges, thickness: copy.thickness,
      photos: Object.keys(slotLabels).flatMap(key => {
        const slot = key as PhotoSlot
        return photos[slot] ? [{ src: photos[slot], label: slotLabels[slot] }] : []
      }) },
  }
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
  do {
    const page = await load(`${path}?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
    for (const row of page.items) rows.set(row.id, asBook(row))
    cursor = page.cursor
  } while (cursor && rows.size < 500)
  return { books: [...rows.values()], partial: Boolean(cursor) }
}

export const marketplace = {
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

import { marketInventory } from './marketInventory'
import type { InspectionMedia, LenderTerms, ListingMetadata, PhysicalReport } from './listingDetails'

export const categories = ['All books', 'Fiction', 'Non-fiction', 'Self-development', 'Literature', 'Academics', 'Programming', 'Competitive Exams', 'Business'] as const
export type Category = typeof categories[number]
export const cities = ['All cities', 'Bengaluru', 'Delhi', 'Mumbai', 'Pune', 'Chennai', 'Hyderabad']
export type Book = {
  id: string
  title: string
  author: string
  authors?: string[]
  category: Exclude<Category, 'All books'>
  city: string
  university: string
  price: number
  image?: string
  tint: string
  cover: string
  note: string
  workId: string
  isbn: string
  genre: string
  subject: string
  keywords: string
  edition: string
  language: string
  condition: string
  binding: 'Hardcover' | 'Paperback' | ''
  availability: 'Available' | 'On loan'
  paused?: boolean
  deposit: number
  minDays: number
  maxDays: number
  area: string
  distance: number
  rating: number | null
  popularity: number
  verified: boolean
  daysAgo: number
  coverInk: string
  design: number
  version?: number
  listingStatus?: 'draft' | 'available' | 'unavailable' | 'reserved' | 'rented'
  dimensions?: { widthCm: number; heightCm: number; depthCm: number }
  inspection?: InspectionMedia
  owner?: { name: string; photo?: string; id?: string }
  metadata?: ListingMetadata
  physical?: PhysicalReport
  terms?: LenderTerms
}

export type ListingDraft = Pick<Book, 'id' | 'title' | 'author' | 'category' | 'city' | 'university' | 'price' | 'tint' | 'cover' | 'note' | 'inspection' | 'owner' | 'metadata' | 'physical' | 'terms'> & Partial<Pick<Book, 'binding' | 'isbn' | 'edition' | 'language' | 'condition' | 'deposit' | 'minDays' | 'maxDays' | 'area'>>
export const sortOptions = [['relevance', 'Relevance'], ['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low'], ['popular', 'Popularity'], ['rating', 'Lender rating'], ['distance', 'Distance'], ['recent', 'Recently listed']] as const
export type MarketSort = typeof sortOptions[number][0]
export const defaultFilters = { category: 'All books' as Category, genre: '', subject: '', priceMin: '', priceMax: '', depositMin: '', depositMax: '', condition: '', language: '', edition: '', binding: '', city: '', university: '', days: '', availability: '', rating: '', verified: false, free: false }
export type MarketFilters = typeof defaultFilters
export type CatalogQuery = { text: string; filters: MarketFilters; sort: MarketSort; origin: string }

export const demoOwnedIds = ['algorithms', 'python', 'network', 'clean', 'griffiths'] as const
const inventory = marketInventory.map(book => (demoOwnedIds as readonly string[]).includes(book.id)
  ? { ...book, owner: { name: 'Aanya Sharma', id: 'demo-aanya' }, paused: book.id === 'griffiths' }
  : book)
const coords: Record<string, [number, number]> = { Bengaluru: [12.97, 77.59], Delhi: [28.61, 77.21], Mumbai: [19.08, 72.88], Pune: [18.52, 73.86], Chennai: [13.08, 80.27], Hyderabad: [17.38, 78.49] }
const lower = (value: string) => value.toLowerCase().normalize('NFKD').replace(/\p{Diacritic}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export function distanceFrom(book: Book, origin: string) {
  if (book.version !== undefined) return Infinity
  if (book.city === origin) return book.distance
  const from = coords[origin], to = coords[book.city]
  if (!from || !to) return Infinity
  const rad = Math.PI / 180
  const a = Math.sin((to[0] - from[0]) * rad / 2) ** 2 + Math.cos(from[0] * rad) * Math.cos(to[0] * rad) * Math.sin((to[1] - from[1]) * rad / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(a))
}

function relevance(book: Book, input: string) {
  const query = lower(input)
  if (!query) return 1
  const isbn = input.replace(/[-\s]/g, '')
  if (/^\d{7,}[\dXx]?$/.test(isbn)) return [book.isbn, book.metadata?.isbn10 ?? ''].some(value => value.toLowerCase().includes(isbn.toLowerCase())) ? 100 : 0
  const indexes = [book.title, book.author, book.subject, book.keywords, book.genre, book.category, book.university, book.city, book.area, book.note].map(lower)
  if (!query.split(' ').every(token => indexes.some(value => value.includes(token)))) return 0
  return 1 + Math.max(...indexes.map((field, index) => field === query ? 30 - index : field.includes(query) ? 15 - index : 0))
}

export function searchInventory(inventory: readonly Book[], { text, filters: f, sort, origin }: CatalogQuery) {
  const matches = inventory.map(book => ({ book, score: relevance(book, text) })).filter(({ book, score }) =>
    !book.paused && score > 0 && (f.category === 'All books' || book.category === f.category)
    && (!f.genre || book.genre === f.genre) && (!f.subject || book.subject === f.subject)
    && (!f.priceMin || book.price >= Number(f.priceMin)) && (!f.priceMax || book.price <= Number(f.priceMax))
    && (!f.depositMin || book.deposit >= Number(f.depositMin)) && (!f.depositMax || book.deposit <= Number(f.depositMax))
    && (!f.condition || book.condition === f.condition) && (!f.language || book.language === f.language)
    && (!f.edition || book.edition === f.edition) && (!f.binding || book.binding === f.binding)
    && (!f.city || book.city === f.city) && (!f.university || book.university === f.university)
    && (!f.days || (book.minDays <= Number(f.days) && book.maxDays >= Number(f.days)))
    && (!f.availability || book.availability === f.availability)
    && (!f.rating || (book.rating ?? 0) >= Number(f.rating)) && (!f.verified || book.verified)
    && (!f.free || book.price === 0))
  return matches.sort((a, b) => {
    switch (sort) {
      case 'price-asc': return a.book.price - b.book.price
      case 'price-desc': return b.book.price - a.book.price
      case 'popular': return b.book.popularity - a.book.popularity
      case 'rating': return (b.book.rating ?? 0) - (a.book.rating ?? 0)
      case 'distance': return (distanceFrom(a.book, origin) - distanceFrom(b.book, origin)) || (b.score - a.score)
      case 'recent': return a.book.daysAgo - b.book.daysAgo
      default: return b.score - a.score
    }
  }).map(({ book }) => book)
}

const search = (query: CatalogQuery) => searchInventory(inventory, query)

// Frontend adapter: an eventual marketplace API can implement the same query.
export interface CatalogService {
  list(): Book[]
  search(query: CatalogQuery): Book[]
  load(query: CatalogQuery, signal: AbortSignal): Promise<Book[]>
  suggest(text: string): { title: string; author: string }[]
  add(book: ListingDraft): Book
  update(book: Book): void
  remove(id: string): void
}
export function bookFromDraft(draft: ListingDraft): Book {
  const normalized = draft.isbn?.replace(/[-\s]/g, '')
  const work = inventory.find(book => normalized && book.isbn === normalized)
    ?? inventory.find(book => lower(book.title) === lower(draft.title) && lower(book.author) === lower(draft.author))
  return { ...draft, workId: work?.workId ?? draft.id, isbn: normalized ?? '', genre: work?.genre ?? '', subject: work?.subject ?? '', keywords: `${work?.keywords ?? ''} ${draft.note}`.trim(),
    edition: draft.edition || 'Not specified', language: draft.language || 'Not specified', condition: draft.condition || 'Not specified', binding: draft.binding ?? '',
    availability: 'Available', deposit: draft.deposit ?? 0, minDays: draft.minDays ?? 1, maxDays: draft.maxDays ?? 14, area: draft.area ?? '',
    distance: Infinity, rating: null, popularity: 0, verified: false, daysAgo: 0, coverInk: '#fff8e7', design: 1 }
}
export const catalog: CatalogService = {
  list: () => [...inventory],
  search,
  async load(query, signal) {
    await new Promise<void>((resolve, reject) => {
      signal.throwIfAborted()
      const cancel = () => { clearTimeout(timer); reject(signal.reason) }
      const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve() }, 180)
      signal.addEventListener('abort', cancel, { once: true })
    })
    return search(query)
  },
  suggest(text) {
    if (text.trim().length < 2) return []
    const ranked = search({ text, filters: defaultFilters, sort: 'relevance', origin: 'Bengaluru' })
    return [...new Map(ranked.map(book => [book.workId, { title: book.title, author: book.author }])).values()].slice(0, 5)
  },
  add(draft) {
    const book = bookFromDraft(draft)
    inventory.unshift(book)
    return book
  },
  update(book) {
    const index = inventory.findIndex(item => item.id === book.id)
    if (index >= 0) inventory[index] = book
  },
  remove(id) {
    const index = inventory.findIndex(book => book.id === id)
    if (index >= 0) inventory.splice(index, 1)
  },
}

export const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

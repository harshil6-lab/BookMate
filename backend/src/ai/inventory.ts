import { accountRates, emptyFinance } from '../domain/finance.ts'
import { addDays, businessDay, calculateRental } from '../domain/listingDetails.ts'
import { reservationConflict } from '../domain/rentalLifecycle.ts'
import { asBook } from '../marketplace/asBook.ts'
import { visibleListing, type ListingRecord, type Query } from '../marketplace/model.ts'
import type { MarketplaceStore } from '../marketplace/store.ts'
import type { Filters, Match, Preferences } from './contracts.ts'
import type { AiStore } from './store.ts'

const normalized = (value: string) => value.normalize('NFKD').toLowerCase().replace(/\p{Diacritic}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const includes = (actual: string, expected: string) => normalized(actual).includes(normalized(expected))
const tokens = (value: string) => normalized(value).split(' ').filter(term => term.length > 1 && !['a', 'an', 'the', 'books', 'book', 'about'].includes(term))
const plain = (item: ListingRecord) => `${item.book.title} ${item.book.authors.join(' ')} ${item.book.category} ${item.book.description ?? ''}`
const marks = (item: ListingRecord) => item.copy.highlighting === false &&
  (item.copy.handwriting === false || /unmarked|no (?:markings|highlighting)/i.test(item.copy.conditionNotes ?? ''))
const resembles = (item: ListingRecord, value: string) => value.split('|').some(part => {
  const terms = tokens(part)
  return terms.length > 0 && terms.every(term => includes(plain(item), term))
})
export async function inventory(market: Pick<MarketplaceStore, 'listings'>, category?: Query['category']) {
  const items: ListingRecord[] = []
  let cursor: string | undefined
  for (let i = 0; i < 4; i++) {
    const page = await market.listings({ limit: 40, order: 'newest', status: 'published', cursor, category })
    items.push(...page.items)
    cursor = page.cursor
    if (!cursor) break
  }
  return items
}
export function rank(rows: ListingRecord[], actor: string, filters: Filters, preferences?: Preferences, historyBooks: string[] = []) {
  return rows.filter(row => row.ownerId !== actor && visibleListing(row))
    .filter(row => (!filters.city || normalized(filters.city) === normalized(row.copy.city)) &&
      (!filters.category || row.book.category === filters.category) &&
      (!filters.author || includes(row.book.authors.join(' '), filters.author)) &&
      (!filters.language || normalized(row.book.language ?? '') === normalized(filters.language)) &&
      (!filters.level || includes(row.book.description ?? '', filters.level)) &&
      (!filters.query || resembles(row, filters.query)) && (!filters.lowMarks || marks(row)))
    .map(row => {
      const score = (preferences?.authors.some(author => includes(row.book.authors.join(' '), author)) ? 5 : 0)
        + (preferences?.categories.includes(row.book.category) ? 4 : 0)
        + (preferences?.interests.some(interest => resembles(row, interest)) ? 3 : 0)
        + (historyBooks.includes(row.bookId) || preferences?.bookshelf.includes(row.id) ? 2 : 0)
      return { row, score }
    })
    .sort((a, b) => filters.lowest ? a.row.copy.pricePaise - b.row.copy.pricePaise || a.row.id.localeCompare(b.row.id)
      : b.score - a.score || a.row.id.localeCompare(b.row.id))
    .map(({ row }) => row)
}
export async function matches(rows: ListingRecord[], store: Pick<AiStore, 'calendar' | 'rates'>, actor: string, filters: Filters, now: Date, limit = 6) {
  const today = businessDay(now)
  const start = filters.start ?? today
  if (start < today || start >= addDays(today, 60)) return []
  const borrower = (await store.rates(actor))?.account ?? emptyFinance
  const verified = await Promise.all(rows.slice(0, 24).map(async row => {
    const days = filters.days ?? Math.max(7, row.copy.minDays)
    const end = addDays(start, filters.days ?? Math.min(row.copy.maxDays, days))
    const book = { ...asBook({ ...row, photos: {} }), distance: 0, availability: 'Available' as const, owner: undefined }
    const [calendar, lender] = await Promise.all([store.calendar(row.id), store.rates(row.ownerId)])
    if (row.copy.status !== 'available' && !calendar) return undefined
    if (reservationConflict(calendar?.reservations ?? [], row.id, start, end, undefined, today)) return undefined
    const quote = calculateRental(book, today, start, end, 'Pickup', accountRates(borrower, lender?.account ?? emptyFinance, today)).quote
    if (!quote || (filters.budgetPaise !== undefined && (filters.perDay ? quote.daily : quote.rent + quote.fee) > filters.budgetPaise)) return undefined
    return { book, quote } satisfies Match
  }))
  return verified.filter((item): item is NonNullable<typeof item> => Boolean(item)).slice(0, limit)
}

export type PriceInput = { title?: string; author?: string; isbn?: string; category: string; city: string; condition?: string; days: number; listingId?: string }
export function comparablePrices(rows: ListingRecord[], input: PriceInput) {
  const candidates = rows.filter(row => row.id !== input.listingId && row.copy.status === 'available' &&
    Number.isSafeInteger(row.copy.pricePaise) && row.copy.pricePaise >= 0 &&
    row.copy.minDays <= input.days && input.days <= row.copy.maxDays)
    .map(row => ({ row, local: normalized(row.copy.city) === normalized(input.city),
      exact: !!(input.isbn && row.book.isbn === input.isbn || input.title && normalized(row.book.title) === normalized(input.title) && (!input.author || includes(row.book.authors.join(' '), input.author))),
      condition: !!input.condition && normalized(row.copy.condition ?? '') === normalized(input.condition),
      category: row.book.category === input.category }))
    .filter(item => item.exact || item.category && item.local)
    .sort((a, b) => (Number(b.exact) * 8 + Number(b.local) * 4 + Number(b.condition) * 2) -
      (Number(a.exact) * 8 + Number(a.local) * 4 + Number(a.condition) * 2) || a.row.id.localeCompare(b.row.id)).slice(0, 10)
  if (candidates.length < 2) return undefined
  const rates = candidates.map(item => item.row.copy.pricePaise).sort((a, b) => a - b)
  return { count: rates.length, lowPaise: rates[Math.floor((rates.length - 1) * .25)], highPaise: rates[Math.ceil((rates.length - 1) * .75)],
    local: candidates.filter(item => item.local).length, sameCondition: candidates.filter(item => item.condition).length, sameEdition: candidates.filter(item => item.exact).length }
}

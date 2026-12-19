import type { Book } from './book.ts'
import { rentalAmounts, toPaise, type RentalAmounts, type RentalRates } from './money.ts'

export type InspectionPhoto = { src: string; label: string }
export type InspectionMedia = { front?: string; back?: string; spine?: string; edges?: string; photos?: InspectionPhoto[]; thickness?: number }
export type ListingMetadata = { subtitle?: string; isbn10?: string; publisher?: string; year?: string; pages?: string; dimensions?: string; originalValue?: number }
export type PhysicalReport = { highlighting: boolean; handwriting: boolean; coverDamage: boolean; missingPages: boolean; other: string; notes: string }
export type LenderTerms = { blockedDates: string[]; lateFee: number; extension: string; cancellation: string; handover: string; delivery?: { fee: number; area: string } }
export type RentalQuote = RentalAmounts & { start: string; end: string; days: number; method: 'Pickup' | 'Delivery' }
export const listingPath = (book: Book) => `/books/${encodeURIComponent(book.id)}`
export const unavailable = 'Not provided'
export const sampleLender = { name: 'Ananya Rao', trust: '98 / 100', rentals: '42', response: 'Usually within 2 hours', listingIds: ['money', 'algorithms', 'campbell'] }
const sampleMedia: InspectionMedia = {
  front: '/images/texture-front.webp', back: '/images/texture-back.webp',
  photos: ['Front cover', 'Back cover', 'Corner wear', 'Interior pages'].map((label, index) => ({ label, src: `/images/inspection-${index}.webp` })),
}
export const isSample = (book: Book) => book.version === undefined && book.id === 'money'
export const getMedia = (book: Book) => book.inspection ?? (isSample(book) ? sampleMedia : undefined)
export const lenderName = (book: Book) => book.owner?.name ?? (sampleLender.listingIds.includes(book.id) ? sampleLender.name : unavailable)

export function bookFacts(book: Book): [string, string][] {
  const sample = book.version === undefined && book.isbn === '9780857197689'
  const meta = book.metadata
  return [
    ['ISBN-10', meta?.isbn10 || (sample && !meta ? '0857197681' : unavailable)], ['ISBN-13', book.isbn || unavailable],
    ['Publisher', meta?.publisher || (sample && !meta ? 'Harriman House' : unavailable)], ['Publication year', meta?.year || (sample && !meta ? '2020' : unavailable)],
    ['Edition', book.edition === 'Not specified' ? unavailable : book.edition], ['Language', book.language === 'Not specified' ? unavailable : book.language],
    ['Genre', book.genre || unavailable], ['Academic subject', book.subject || unavailable],
    ['Pages', meta?.pages || (sample && !meta ? '256' : unavailable)], ['Binding', book.binding || unavailable], ['Physical dimensions', meta?.dimensions || unavailable],
    ['Intended audience', sample ? 'General readers interested in personal finance' : unavailable], ['Original book value', meta?.originalValue === undefined ? unavailable : `₹${meta.originalValue.toLocaleString('en-IN')}`],
  ]
}

export const businessDay = (now: Date) => new Date(now.getTime() + 19_800_000).toISOString().slice(0, 10)

export function dateKey(date: Date) {
  const part = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}`
}
export function addDays(key: string, days: number) {
  const date = new Date(`${key}T12:00:00`)
  date.setDate(date.getDate() + days)
  return dateKey(date)
}
export const dateText = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const dayDiff = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000
export function availabilityFor(book: Book, today: string) {
  const last = addDays(today, 60)
  const blocked = (key: string) => !key || key < today || key > last || book.paused || book.availability === 'On loan'
    || Boolean(book.terms?.blockedDates.includes(key))
    || (isSample(book) && ((key >= addDays(today, 9) && key <= addDays(today, 11)) || key === addDays(today, 24)))
  return { last, blocked }
}
export function calculateRental(book: Book, today: string, start: string, end: string, method: RentalQuote['method'], rates?: RentalRates) {
  const { last, blocked } = availabilityFor(book, today)
  if (!start || !end) return { error: 'Choose a pickup date and a return date.' }
  if (start < today || end > last || end <= start) return { error: 'Choose a return date after pickup and within the calendar.' }
  const days = dayDiff(start, end)
  if (!Number.isInteger(days) || days < book.minDays || days > book.maxDays) return { error: `Choose a rental of ${book.minDays}–${book.maxDays} days.` }
  for (let i = 0; i <= days; i++) if (blocked(addDays(start, i))) return { error: 'This range includes an unavailable date. Choose another range.' }
  const delivery = method === 'Delivery' ? (book.terms?.delivery?.fee ?? (isSample(book) ? 35 : 0)) : 0
  return { quote: { ...rentalAmounts(toPaise(book.price), days, toPaise(book.deposit), toPaise(delivery), rates), start, end, days, method } }
}

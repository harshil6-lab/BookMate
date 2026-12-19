import type { Book } from './catalog'
import { addDays, dateKey } from './listingDetails'
import { isClosed, labels, paidAmount, type Rental, type Role } from './rentalLifecycle'
import { toPaise } from './money'

export const rentalTabs = ['All', 'Active', 'Upcoming', 'Completed', 'Cancelled', 'Overdue'] as const
export function rentalTab(r: Rental) {
  switch (r.status) {
    case 'COMPLETED': return 'Completed'
    case 'CANCELLED': case 'REJECTED': return 'Cancelled'
    case 'OVERDUE': return 'Overdue'
    case 'ACTIVE': case 'RETURN_REQUESTED': case 'RETURNED': case 'DISPUTED': return 'Active'
    default: return 'Upcoming'
  }
}
export const inCustody = (r: Rental) => ['ACTIVE', 'RETURN_REQUESTED', 'OVERDUE'].includes(r.status)
  || (r.status === 'DISPUTED' && ['ACTIVE', 'RETURN_REQUESTED', 'OVERDUE'].includes(r.dispute?.previous ?? ''))
export const listingTabs = ['Published', 'Rented', 'Reserved', 'Unavailable', 'Draft'] as const
export function listingTab(book: Book, rentals: Rental[]) {
  if (book.listingStatus === 'draft') return 'Draft'
  if (book.listingStatus === 'reserved') return 'Reserved'
  if (book.listingStatus === 'rented') return 'Rented'
  const related = rentals.filter(r => r.book.id === book.id)
  if (related.some(inCustody)) return 'Rented'
  if (related.some(r => ['ACCEPTED', 'AWAITING_PAYMENT', 'PAID', 'READY_FOR_HANDOVER'].includes(r.status)
    || (r.status === 'DISPUTED' && r.dispute?.previous !== 'RETURNED'))) return 'Reserved'
  if (book.paused || book.availability === 'On loan') return 'Unavailable'
  return 'Published'
}
export const listingHasOpenRental = (id: string, rentals: Rental[]) => rentals.some(r => r.book.id === id && !isClosed(r))
export const readingStatuses = ['Currently reading', 'Completed books', 'Want to read', 'Owned books'] as const
export type ReadingStatus = typeof readingStatuses[number]
export type ReadingEntry = { id: string; bookId?: string; title: string; author: string; status: ReadingStatus; progress: number; finished?: string }
export type ReaderEvent = { id: string; title: string; text: string; at: string; href: string }
export type ReaderData = { saved: string[]; reading: ReadingEntry[]; goal: number; read: string[]; activity: ReaderEvent[] }
export const emptyReader: ReaderData = { saved: [], reading: [], goal: 0, read: [], activity: [] }
export const demoReader: ReaderData = {
  ...emptyReader, goal: 8, saved: ['money', 'small'],
  reading: [
    { id: 'reading-midnight', bookId: 'midnight', title: 'The Midnight Library', author: 'Matt Haig', status: 'Currently reading', progress: 62 },
    { id: 'reading-lean', bookId: 'lean', title: 'The Lean Startup', author: 'Eric Ries', status: 'Completed books', progress: 100, finished: dateKey(new Date()) },
    { id: 'reading-malgudi', bookId: 'malgudi', title: 'Malgudi Days', author: 'R. K. Narayan', status: 'Want to read', progress: 0 },
  ],
}
export const roleFor = (r: Rental, email: string): Role => r.lender === email ? 'lender' : 'borrower'
export const rentalUrl = (r: Rental, email: string) => `#/account/rentals?id=${encodeURIComponent(r.id)}&view=${roleFor(r, email)}`
export const daysBetween = (start: string, end: string) => Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000)

export function readerSummary(rentals: Rental[], email: string, today: string) {
  const mine = rentals.filter(r => r.borrower === email || r.lender === email)
  const borrowing = mine.filter(r => r.borrower === email)
  const lending = mine.filter(r => r.lender === email)
  const upcoming = borrowing.filter(r => inCustody(r) && r.quote.end >= today).sort((a, b) => a.quote.end.localeCompare(b.quote.end))
  const settlements = lending.filter(r => r.status === 'COMPLETED' && r.settlement !== undefined)
  const completed = mine.filter(r => r.status === 'COMPLETED')
  const savings = borrowing.filter(r => r.status === 'COMPLETED' && (r.book.metadata?.originalValue ?? 0) > 0)
  return {
    mine, borrowing, lending, upcoming, settlements, completed, savings,
    active: borrowing.filter(r => inCustody(r) && r.status !== 'OVERDUE'), lent: lending.filter(inCustody), pending: mine.filter(r => r.status === 'REQUESTED'),
    earnings: settlements.reduce((sum, r) => sum + (r.settlement ?? 0), 0),
    circulated: new Set(completed.map(r => r.book.id)).size,
    avoided: savings.reduce((sum, r) => sum + Math.max(0, toPaise(r.book.metadata!.originalValue!) - (paidAmount(r) - (r.refund ?? 0))), 0),
  }
}
export type ReaderSummary = ReturnType<typeof readerSummary>
export const completionDate = (r: Rental) => r.events.find(e => e.status === 'COMPLETED')?.at
export function monthBins(today: string, count: number) {
  const anchor = new Date(`${today}T12:00:00`)
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(anchor.getFullYear(), anchor.getMonth() - count + i + 1, 1, 12)
    return { key: dateKey(date).slice(0, 7), label: date.toLocaleDateString('en-IN', { month: 'short' }) }
  })
}
export function readerFeed(mine: Rental[], email: string, activity: ReaderEvent[], today: string) {
  const asEvent = (r: Rental, event: Rental['events'][number], i: number): ReaderEvent => ({ id: `${r.id}:${i}`, title: r.book.title, text: `${labels[event.status]} · ${event.note}`, at: event.at, href: rentalUrl(r, email) })
  const timeline = [...activity, ...mine.flatMap(r => r.events.map((event, i) => asEvent(r, event, i)))].sort((a, b) => b.at.localeCompare(a.at))
  const notices = mine.flatMap(r => {
    const index = r.events.length - 1
    const last = r.events[index]
    if (!last) return []
    const items = [asEvent(r, last, index)]
    if (r.borrower === email && inCustody(r) && r.quote.end >= today && r.quote.end <= addDays(today, 7)) {
      const left = daysBetween(today, r.quote.end)
      items.unshift({ id: `${r.id}:due:${r.quote.end}:${today}`, title: r.book.title, text: left === 0 ? 'Return due today' : `Return due in ${left} ${left === 1 ? 'day' : 'days'}`, at: `${today}T00:00:00`, href: rentalUrl(r, email) })
    }
    return items
  }).sort((a, b) => b.at.localeCompare(a.at))
  return { timeline, notices }
}

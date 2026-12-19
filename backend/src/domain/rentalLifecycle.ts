import type { Book } from './book.ts'
import { addDays, availabilityFor, calculateRental, dateKey, dateText, isSample, type RentalQuote } from './listingDetails.ts'
import { chargeItems, demoDiscount, depositRefund, lenderSettlement, money, percent, rentalAmounts, sumPaise, toPaise, type MoneyLine, type Paise, type RentalRates } from './money.ts'
import { recordCondition, type ConditionInput, type ConditionPhase, type ConditionReport, type Evidence } from './trustModel.ts'

export const statuses = ['REQUESTED', 'ACCEPTED', 'REJECTED', 'AWAITING_PAYMENT', 'PAID', 'READY_FOR_HANDOVER', 'ACTIVE', 'RETURN_REQUESTED', 'RETURNED', 'COMPLETED', 'CANCELLED', 'OVERDUE', 'DISPUTED'] as const
export type RentalStatus = typeof statuses[number]
export type Role = 'borrower' | 'lender'
export type Method = 'UPI' | 'Card' | 'Net banking'
export const labels: Record<RentalStatus, string> = { REQUESTED: 'Requested', ACCEPTED: 'Accepted', REJECTED: 'Rejected', AWAITING_PAYMENT: 'Awaiting payment', PAID: 'Paid', READY_FOR_HANDOVER: 'Ready for handover', ACTIVE: 'Active', RETURN_REQUESTED: 'Return requested', RETURNED: 'Returned', COMPLETED: 'Completed', CANCELLED: 'Cancelled', OVERDUE: 'Overdue', DISPUTED: 'Disputed' }
type Event = { status: RentalStatus; note: string; at: string }
type Review = { rating: number; text: string }
export type RentalPayment = { ref: string; method: Method; amount: Paise; success: boolean; at: string; kind: 'rental' | 'extension'; items: MoneyLine[] }
export type Rental = {
  id: string; borrower: string; lender: string | null; borrowerName: string; lenderName: string; book: Book; quote: RentalQuote; status: RentalStatus; events: Event[];
  scenario?: string; discount: Paise; payments: RentalPayment[];
  handoff?: { day: string; time: string; place: string; code: string };
  handoffVerifiedAt?: string
  returnReviewUntil?: string
  condition?: Partial<Record<ConditionPhase, ConditionReport>>
  extension?: { end: string; additional: Paise }; returnedOn?: string;
  verification?: { note: string; damage: Paise; late: Paise }; refund?: Paise; settlement?: Paise; cancellationRefund?: Paise;
  dispute?: { previous: RentalStatus; reason: string; role: Role; closed?: boolean };
  reviews: Partial<Record<Role, Review>>
}
export type Command =
  | { kind: 'accept' | 'checkout' | 'refund' | 'settle' | 'return' | 'resolve' }
  | { kind: 'reject' | 'cancel' | 'dispute'; reason: string }
  | { kind: 'pay'; method: Method; success: boolean }
  | { kind: 'discount'; apply: boolean }
  | { kind: 'schedule'; day: string; time: string; place: string }
  | { kind: 'verify'; code: string }
  | { kind: 'extend'; end: string }
  | { kind: 'decideExtension'; yes: boolean }
 | { kind: 'condition.before'; report: ConditionInput }
 | { kind: 'inspect'; note: string; damage: Paise; report?: ConditionInput }
  | { kind: 'review'; rating: number; text: string }

const closed: RentalStatus[] = ['REJECTED', 'COMPLETED', 'CANCELLED']
const beforeHandoff: RentalStatus[] = ['REQUESTED', 'ACCEPTED', 'AWAITING_PAYMENT', 'PAID', 'READY_FOR_HANDOVER']
const holding: RentalStatus[] = ['ACCEPTED', 'AWAITING_PAYMENT', 'PAID', 'READY_FOR_HANDOVER', 'ACTIVE', 'OVERDUE', 'RETURN_REQUESTED', 'DISPUTED']
const physical: RentalStatus[] = ['ACTIVE', 'OVERDUE', 'RETURN_REQUESTED']
export const isClosed = (r: Rental) => closed.includes(r.status)
export const canCancel = (r: Rental) => beforeHandoff.includes(r.status)
export const canDispute = (r: Rental) => !['REQUESTED', 'REJECTED', 'CANCELLED', 'DISPUTED', 'COMPLETED'].includes(r.status)
export const paidAmount = (r: Rental) => sumPaise(r.payments.filter(p => p.success), p => p.amount)
export const amountDue = (r: Rental) => r.quote.total - r.discount
export const cancellationTerms = (r: Rental) => r.book.terms?.cancellation?.includes('24 hours')
  ? 'Free up to 24 hours before scheduled handover (or the start of the pickup date if unscheduled); within 24 hours, only the deposit is refunded if the borrower cancels. Lender cancellations are fully refunded'
  : 'Free cancellation before handover'
export const cancellationRefund = (r: Rental, role: Role, now = new Date()) => {
  if (role === 'lender' || !cancellationTerms(r).includes('24 hours')) return paidAmount(r)
  const time = r.handoff ? new Date(`${r.handoff.day}T${r.handoff.time}`).getTime() : new Date(`${r.quote.start}T00:00`).getTime()
  return Number.isFinite(time) && time - now.getTime() < 86_400_000 ? Math.min(r.quote.deposit, paidAmount(r)) : paidAmount(r)
}
const recordEvent = (r: Rental, status: RentalStatus, note: string, now: Date): Rental => ({ ...r, status, events: [...r.events, { status, note, at: now.toISOString() }] })
const fail = (message: string): never => { throw new Error(message) }
const due = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000
const invalidDate = (v: string) => !/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v
const shortened = (text: string) => text.trim().slice(0, 600)
export type Reservation = Pick<Rental, 'id' | 'borrower' | 'status' | 'dispute'> & { book: Pick<Book, 'id'>; quote: Pick<RentalQuote, 'start' | 'end'> }
export const hasCopy = (r: Reservation) => physical.includes(r.status) || (r.status === 'DISPUTED' && Boolean(r.dispute && physical.includes(r.dispute.previous)))
const extendedQuote = (q: RentalQuote, end: string, days: number): RentalQuote => ({
  ...q, ...rentalAmounts(q.daily, days, q.deposit, q.delivery, q), end, days,
})
export function extensionCharge(r: Rental, end: string) {
  const days = due(r.quote.start, end)
  if (invalidDate(end) || end <= r.quote.end || days > r.book.maxDays) return undefined
  const quote = extendedQuote(r.quote, end, days)
  return quote.total - (r.discount ? demoDiscount(quote.rent) : 0) - amountDue(r)
}
export function reservationConflict(all: Reservation[], bookId: string, start: string, end: string, except = '', today = dateKey(new Date())) {
  return all.some(r => r.id !== except && r.book.id === bookId && holding.includes(r.status)
    && (r.status !== 'DISPUTED' || r.dispute?.previous !== 'RETURNED')
    && ((start <= r.quote.end && end >= r.quote.start) || (hasCopy(r) && r.quote.end < today)))
}
export function decorateOverdue(all: Rental[], today: string, now = new Date()) {
  let changed = false
  const next = all.map(r => {
    if (r.status !== 'ACTIVE' || r.quote.end >= today) return r
    changed = true
    return recordEvent({ ...r, extension: undefined }, 'OVERDUE', 'The scheduled return date has passed.', now)
  })
  return changed ? next : all
}
export function createRental(all: Reservation[], book: Book, quote: RentalQuote, borrower: string, borrowerName: string, lender: string | null, lenderName: string, today: string, rates?: RentalRates, now = new Date()): Rental {
  if (borrower === lender) return fail('You cannot borrow your own listing.')
  if (invalidDate(quote.start) || invalidDate(quote.end)) return fail('Choose valid rental dates.')
  if (quote.method === 'Delivery' && !book.terms?.delivery && !isSample(book)) return fail('Delivery is not offered for this copy.')
  const verified = calculateRental(book, today, quote.start, quote.end, quote.method, rates).quote
  if (!verified) return fail('Those dates are no longer available. Choose a new range.')
  if (reservationConflict(all, book.id, quote.start, quote.end, undefined, today) || all.some(r => r.book.id === book.id && r.borrower === borrower && r.status === 'REQUESTED' && r.quote.start <= quote.end && r.quote.end >= quote.start)) return fail('This copy already has a reservation or your pending request for these dates.')
  return recordEvent({ id: `bl-${crypto.randomUUID()}`, book, quote: verified, borrower, borrowerName, lender, lenderName, status: 'REQUESTED', events: [], discount: 0, payments: [], reviews: {} }, 'REQUESTED', 'Borrower submitted the rental request.', now)
}
export function transition(r: Rental, cmd: Command, role: Role, all: Reservation[], today: string, now = new Date(), validEvidence?: (photos: readonly Evidence[]) => boolean): Rental {
  const event = (rental: Rental, status: RentalStatus, note: string) => recordEvent(rental, status, note, now)
  const require = (actor: Role | null, available: RentalStatus[]) => {
    if ((actor && role !== actor) || !available.includes(r.status)) fail('This action is not available in the current rental state.')
  }
  const checkRange = (start: string, end: string) => {
    if (reservationConflict(all, r.book.id, start, end, r.id, today)) fail('Another reservation holds this physical copy for those dates.')
  }
  switch (cmd.kind) {
    case 'accept':
      require('lender', ['REQUESTED']); checkRange(r.quote.start, r.quote.end)
      if (!calculateRental(r.book, today, r.quote.start, r.quote.end, r.quote.method).quote) fail('The requested dates are no longer bookable.')
      return event(r, 'ACCEPTED', 'Lender approved the request and reserved this copy.')
    case 'reject':
      require('lender', ['REQUESTED'])
      if (!shortened(cmd.reason)) fail('Enter a reason for declining the request.')
      return event(r, 'REJECTED', `Lender declined: ${shortened(cmd.reason)}`)
    case 'checkout':
      require('borrower', ['ACCEPTED'])
      return event(r, 'AWAITING_PAYMENT', 'Borrower opened sandbox checkout.')
    case 'discount':
      require('borrower', ['AWAITING_PAYMENT'])
      return event({ ...r, discount: cmd.apply ? demoDiscount(r.quote.rent) : 0 }, 'AWAITING_PAYMENT', cmd.apply ? 'Demo discount applied.' : 'Demo discount removed.')
    case 'pay': {
      require('borrower', ['AWAITING_PAYMENT']); checkRange(r.quote.start, r.quote.end)
      if (r.quote.start < today) fail('The pickup date has passed. Cancel and request new dates.')
      const ref = `SIM-${crypto.randomUUID().toUpperCase()}`
      return event({ ...r, payments: [...r.payments, { ref, method: cmd.method, amount: cmd.success ? amountDue(r) : 0, success: cmd.success, kind: 'rental', at: now.toISOString(), items: chargeItems(r.quote, r.discount) }] }, cmd.success ? 'PAID' : 'AWAITING_PAYMENT', cmd.success ? `${cmd.method} sandbox payment approved.` : `${cmd.method} sandbox payment declined. No funds charged; checkout can be retried.`)
    }
    case 'schedule': {
      require('lender', ['PAID', 'READY_FOR_HANDOVER'])
      if (invalidDate(cmd.day) || cmd.day < today || cmd.day < r.quote.start || cmd.day >= r.quote.end || !/^([01]\d|2[0-3]):[0-5]\d$/.test(cmd.time) || !shortened(cmd.place)) fail('Choose a time and place on a date within the rental period, before the return date.')
      const code = `${100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000}`
      return event({ ...r, handoff: { day: cmd.day, time: cmd.time, place: shortened(cmd.place), code } }, 'READY_FOR_HANDOVER', 'Lender scheduled handover and generated a one-time handover code.')
    }
    case 'condition.before':
      require('lender', ['PAID', 'READY_FOR_HANDOVER'])
      if (r.condition?.before) fail('The before-handover report is already recorded.')
      return event({ ...r, condition: { ...r.condition, before: recordCondition(cmd.report, now.toISOString(), validEvidence) } }, r.status, 'Lender recorded the before-handover condition checklist.')
    case 'verify':
      require('lender', ['READY_FOR_HANDOVER'])
      if (!r.handoff || cmd.code.trim() !== r.handoff.code) fail('That code does not match the borrower’s one-time code.')
      if (today < r.handoff!.day || today >= r.quote.end) fail('Verification must happen on or after the scheduled pickup day and before the return date.')
      checkRange(r.quote.start, r.quote.end)
      if (all.some(other => other.id !== r.id && other.book.id === r.book.id && hasCopy(other))) fail('Another borrower still has this physical copy.')
      return event({ ...r, handoffVerifiedAt: now.toISOString(), handoff: { ...r.handoff!, code: '' } }, 'ACTIVE', 'Lender verified the one-time handover code and handed over the book.')
    case 'extend': {
      require('borrower', ['ACTIVE'])
      if (r.book.terms?.extension === 'Extensions not offered' || r.extension) fail('This rental cannot accept another extension request right now.')
      const extra = extensionCharge(r, cmd.end) ?? fail(`Choose a later return date within the ${r.book.maxDays}-day maximum.`)
      if (r.quote.end < today) fail('Request extensions before the rental becomes overdue.')
      for (let day = addDays(r.quote.end, 1); day <= cmd.end; day = addDays(day, 1)) if (availabilityFor(r.book, today).blocked(day)) fail('The extension includes an unavailable date.')
      checkRange(r.quote.start, cmd.end)
      return event({ ...r, extension: { end: cmd.end, additional: extra } }, 'ACTIVE', `Borrower requested an extension to ${dateText(cmd.end)} and authorized a ${money(extra)} sandbox charge if approved.`)
    }
    case 'decideExtension': {
      require('lender', ['ACTIVE'])
      const pending = r.extension ?? fail('No pending extension to review.')
      if (!cmd.yes) return event({ ...r, extension: undefined }, 'ACTIVE', 'Lender declined the extension. Original return date remains in effect.')
      checkRange(r.quote.start, pending.end)
      for (let day = addDays(r.quote.end, 1); day <= pending.end; day = addDays(day, 1)) if (availabilityFor(r.book, today).blocked(day)) fail('The extension includes an unavailable date.')
      const quote = extendedQuote(r.quote, pending.end, due(r.quote.start, pending.end))
      const discount = r.discount ? demoDiscount(quote.rent) : 0
      const items = [{ label: 'Additional rental', amount: quote.rent - r.quote.rent }, { label: `Additional borrower fee (${percent(quote.borrowerBps)})`, amount: quote.fee - r.quote.fee },
        ...(discount > r.discount ? [{ label: 'Additional sandbox discount', amount: r.discount - discount }] : [])]
      const method = [...r.payments].reverse().find(payment => payment.success)?.method ?? 'UPI'
      return event({ ...r, extension: undefined, discount, quote,
        payments: [...r.payments, { ref: `EXT-${crypto.randomUUID()}`, method, success: true, amount: pending.additional, kind: 'extension', at: now.toISOString(), items }] }, 'ACTIVE', 'Lender approved the extension. Sandbox payment and return date were updated.')
    }
    case 'return':
      require('borrower', ['ACTIVE', 'OVERDUE'])
      return event({ ...r, extension: undefined }, 'RETURN_REQUESTED', 'Borrower initiated the return. Lender will confirm receipt and condition.')
    case 'inspect': {
      require('lender', ['RETURN_REQUESTED'])
      if (!shortened(cmd.note) || !Number.isInteger(cmd.damage) || cmd.damage < 0 || cmd.damage > r.quote.deposit) fail('Add condition notes and enter a deduction no higher than the deposit.')
      const late = Math.max(0, due(r.quote.end, today)) * (r.book.terms ? toPaise(r.book.terms.lateFee) : r.quote.daily)
      const condition = cmd.report ? { ...r.condition, after: recordCondition({ ...cmd.report, notes: cmd.note }, now.toISOString(), validEvidence) } : r.condition
      return event({ ...r, condition, returnedOn: today, verification: { note: shortened(cmd.note), damage: cmd.damage, late } }, 'RETURNED', 'Lender confirmed the book was received and recorded its condition.')
    }
    case 'refund': {
      require('lender', ['RETURNED'])
      if (!r.verification || r.refund !== undefined) fail('The deposit refund is not pending.')
      const refund = depositRefund(r.quote.deposit, r.verification!.damage, r.verification!.late)
      return event({ ...r, refund }, 'RETURNED', `${money(refund)} deposit refund recorded in the sandbox.`)
    }
    case 'settle': {
      require('lender', ['RETURNED'])
      if (r.settlement !== undefined) fail('The settlement has already been recorded.')
      const refund = r.refund ?? fail('Record the deposit refund before settlement.')
      const settlement = lenderSettlement(r.quote, refund)
      return event({ ...r, settlement }, 'COMPLETED', `${money(settlement)} sandbox lender settlement recorded. Rental completed.`)
    }
    case 'cancel':
      require(null, beforeHandoff)
      if (!shortened(cmd.reason)) fail('Enter a cancellation reason.')
      return event({ ...r, cancellationRefund: cancellationRefund(r, role, now), handoff: undefined }, 'CANCELLED', `${role === 'borrower' ? 'Borrower' : 'Lender'} cancelled: ${shortened(cmd.reason)}`)
    case 'dispute':
      if (!canDispute(r) || shortened(cmd.reason).length < 8) fail('Describe the issue in at least eight characters.')
      return event({ ...r, dispute: { previous: r.status, reason: shortened(cmd.reason), role } }, 'DISPUTED', `${role === 'borrower' ? 'Borrower' : 'Lender'} opened a dispute. The rental and any remaining funds are on hold.`)
    case 'resolve':
      require(null, ['DISPUTED'])
      if (!r.dispute) fail('No dispute is awaiting mediation.')
      if (holding.includes(r.dispute!.previous) && r.dispute!.previous !== 'RETURNED') checkRange(r.quote.start, r.quote.end)
      const resumed = event({ ...r, dispute: { ...r.dispute!, closed: true } }, r.dispute!.previous, 'The reviewer resolved the dispute and resumed the previous stage.')
      return decorateOverdue([resumed], today, now)[0]
    case 'review':
      require(null, ['COMPLETED'])
      if (r.reviews[role] || cmd.rating < 1 || cmd.rating > 5 || !Number.isInteger(cmd.rating) || !shortened(cmd.text)) fail('Choose a rating and add a short review. Each party can review once.')
      return event({ ...r, reviews: { ...r.reviews, [role]: { rating: cmd.rating, text: shortened(cmd.text) } } }, 'COMPLETED', `${role === 'borrower' ? 'Borrower' : 'Lender'} left a review.`)
  }
}

export function rentalDocuments(r: Rental) {
  const lines = [`BookLoop sandbox · ${r.id.toUpperCase()}`, r.book.title, `Borrower: ${r.borrowerName} · Lender: ${r.lenderName}`, `${dateText(r.quote.start)} → ${dateText(r.quote.end)} (${r.quote.days} days)`, `Daily rate: ${money(r.quote.daily)}`, ...chargeItems(r.quote, r.discount).map(item => `${item.label}: ${money(item.amount)}`), `Total: ${money(amountDue(r))}`]
  return {
    agreement: [...lines, `Handover: ${r.quote.method}${r.handoff ? ` · ${dateText(r.handoff.day)}, ${r.handoff.time} · ${r.handoff.place}` : ''}`, `Cancellation: ${cancellationTerms(r)}`, `Extension: ${r.book.terms?.extension || 'By request before the return date'}`, 'Demonstration only. Not a legal agreement or proof of payment.'].join('\n'),
    receipt: [...lines, ...r.payments.filter(p => p.success).map(p => `${p.ref} · ${p.method} · ${money(p.amount)} approved`), `Total sandbox payments: ${money(paidAmount(r))}`, ...(r.refund !== undefined ? [`Deposit refund: ${money(r.refund)}`] : []), ...(r.cancellationRefund !== undefined ? [`Cancellation refund: ${money(r.cancellationRefund)}`] : []), ...(r.settlement !== undefined ? [`Lender settlement: ${money(r.settlement)}`] : []), 'No real funds were moved.'].join('\n'),
  }
}

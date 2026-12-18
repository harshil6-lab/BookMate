import { catalog } from './catalog'
import { demoCredentials } from './authService'
import { addDays, dateKey } from './listingDetails'
import { chargeItems, demoDiscount, lenderSettlement, rentalAmounts, toPaise } from './money'
import type { Rental, RentalStatus } from './rentalLifecycle'

const demoRentalEmail = demoCredentials.email
export function seedRentals(): Rental[] {
  const today = dateKey(new Date())
  const books = catalog.list()
  const examples = [
    ['algorithms', 'REQUESTED', 'Owner approval', 0, 7],
    ['habits', 'AWAITING_PAYMENT', 'Declined payment', 0, 7],
    ['small', 'CANCELLED', 'Cancelled after payment', -12, -6],
    ['laxmikanth', 'OVERDUE', 'Overdue return', -8, -1],
    ['ways', 'DISPUTED', 'Condition dispute', -7, 1],
    ['lean', 'COMPLETED', 'Successful rental', -14, -7],
    ['midnight', 'ACTIVE', 'Borrowed and reading', -4, 3],
    ['python', 'ACTIVE', 'Out with a borrower', -3, 4, true],
    ['network', 'PAID', 'Upcoming handover', 3, 10, true],
    ['clean', 'COMPLETED', 'Settled loan', -38, -31, true],
  ] as const
  return examples.flatMap(([bookId, status, scenario, first, last, outgoing], index) => {
    const copy = books.find(item => item.id === bookId)
    if (!copy) return []
    const book = bookId === 'lean' ? { ...copy, metadata: { ...copy.metadata, originalValue: 499 } } : copy
    const lent = index === 0 || outgoing
    const days = last - first
    const amounts = rentalAmounts(toPaise(book.price), days, toPaise(book.deposit), 0)
    const discount = index === 1 ? demoDiscount(amounts.rent) : 0
    const base: RentalStatus[] = ['REQUESTED', 'ACCEPTED', 'AWAITING_PAYMENT']
    const handoff: RentalStatus[] = ['READY_FOR_HANDOVER', 'ACTIVE']
    const endings: Partial<Record<RentalStatus, RentalStatus[]>> = { CANCELLED: ['CANCELLED'], OVERDUE: [...handoff, 'OVERDUE'], DISPUTED: [...handoff, 'RETURN_REQUESTED', 'DISPUTED'], COMPLETED: [...handoff, 'RETURN_REQUESTED', 'RETURNED', 'COMPLETED'], ACTIVE: handoff }
    const history: RentalStatus[] = index === 0 ? ['REQUESTED'] : index === 1 ? base : [...base, 'PAID', ...(endings[status] ?? [])]
    const events = [...history.map((stage, step) => ({ status: stage, at: new Date(`${addDays(today, stage === 'COMPLETED' || stage === 'RETURNED' ? last : Math.min(0, (index >= 6 ? first - 5 : first) + step))}T09:00:00`).toISOString(), note: stage === status ? scenario : 'Demo milestone recorded.' })), ...(index === 1 ? [{ status: 'AWAITING_PAYMENT' as const, at: new Date().toISOString(), note: 'First UPI payment declined. No funds charged.' }] : [])]
    const payment = { ref: `SIM-EXAMPLE${index + 1}`, method: 'UPI' as const, kind: 'rental' as const, success: index !== 1,
      amount: index === 1 ? 0 : amounts.total - discount, at: events.find(item => item.status === 'PAID')?.at ?? events.at(-1)!.at, items: chargeItems(amounts, discount) }
    return [{
      id: `demo-${bookId}`, book, status, scenario, borrower: lent ? 'demo-borrower' : demoRentalEmail, borrowerName: lent ? 'Arjun Mehta' : 'Aanya Sharma',
      lender: lent ? demoRentalEmail : null, lenderName: lent ? 'Aanya Sharma' : 'BookLoop demo lender',
      quote: { ...amounts, start: addDays(today, first), end: addDays(today, last), days, method: 'Pickup' },
      events,
      payments: index > 0 ? [payment] : [], discount, reviews: {},
      ...(index === 2 ? { cancellationRefund: amounts.total } : {}),
      ...(index === 4 ? { dispute: { previous: 'RETURN_REQUESTED' as const, role: 'lender' as const, reason: 'Possible moisture damage at return. Compare to the original condition report before refunding.' } } : {}),
      ...(status === 'COMPLETED' ? { returnedOn: addDays(today, last), verification: { note: 'Returned in the listed condition.', damage: 0, late: 0 }, refund: amounts.deposit, settlement: lenderSettlement(amounts, amounts.deposit) } : {}),
    }]
  })
}

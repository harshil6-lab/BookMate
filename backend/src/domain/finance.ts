import { dateKey } from './listingDetails.ts'
import { chargeItems, depositRefund, freeRates, lenderSettlement, paidPlanRates, percent, sumPaise, type MoneyLine, type Paise } from './money.ts'
import { amountDue, paidAmount, type Rental } from './rentalLifecycle.ts'

export const plans = {
  free: { name: 'Free', price: 0, description: 'Borrow and lend with one account.', features: [`${percent(freeRates.borrowerBps)} borrower service fee`, `${percent(freeRates.lenderBps)} lender commission`, 'Marketplace, bookshelf and reading clubs'] },
  reader: { name: 'Reader Plus', price: 4900, description: 'For readers who borrow often.', features: [`${percent(paidPlanRates.borrowerBps)} borrower service fee`, 'Advanced recommendations', 'Priority availability alerts', 'Reading analytics'] },
  lender: { name: 'Lender Pro', price: 9900, description: 'For lenders growing their shelf.', features: [`${percent(paidPlanRates.lenderBps)} lender commission`, 'Advanced earnings analytics', 'Bulk listings', 'Promoted listings'] },
} as const
export type PaidPlan = 'reader' | 'lender'
export type Membership = { end: string; cancelling: boolean; expiredAt?: string }
export type PlanCharge = { id: string; plan: PaidPlan; amount: Paise; at: string; from: string; until: string; kind: 'Upgrade' | 'Renewal' }
export type Payout = { id: string; amount: Paise; requested: string; completed?: string; settlements: { id: string; title: string; amount: Paise }[] }
export type FinanceAccount = { memberships: Partial<Record<PaidPlan, Membership>>; charges: PlanCharge[]; payouts: Payout[]; promoted: string[] }
export const emptyFinance: FinanceAccount = { memberships: {}, charges: [], payouts: [], promoted: [] }
export const hasPlan = (account: Pick<FinanceAccount, 'memberships'>, plan: PaidPlan, today: string) => (account.memberships[plan]?.end ?? '') > today
export const accountRates = (borrower: FinanceAccount, lender: FinanceAccount, today: string) => ({
  borrowerBps: hasPlan(borrower, 'reader', today) ? paidPlanRates.borrowerBps : freeRates.borrowerBps,
  lenderBps: hasPlan(lender, 'lender', today) ? paidPlanRates.lenderBps : freeRates.lenderBps,
})
export type PlanAction = 'upgrade' | 'renew' | 'cancel' | 'resume'
function nextMonth(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  return dateKey(new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()), 12))
}
export function changePlan(state: FinanceAccount, plan: PaidPlan, action: PlanAction, today: string, now = new Date()): FinanceAccount {
  const existing = state.memberships[plan]
  const active = hasPlan(state, plan, today)
  if (action === 'cancel' || action === 'resume') {
    const cancelling = action === 'cancel'
    if (!existing || !active || existing.cancelling === cancelling) throw new Error('This change is not available for the current plan.')
    return { ...state, memberships: { ...state.memberships, [plan]: { ...existing, cancelling } } }
  }
  if (action === 'upgrade' ? active : !existing || active && existing.cancelling) throw new Error('Review your current plan status before continuing.')
  const from = active && existing ? existing.end : today
  const until = nextMonth(from)
  const charge: PlanCharge = { id: `SUB-${crypto.randomUUID().toUpperCase()}`, plan, amount: plans[plan].price, at: now.toISOString(), from, until, kind: action === 'upgrade' ? 'Upgrade' : 'Renewal' }
  return { ...state, memberships: { ...state.memberships, [plan]: { end: until, cancelling: false } }, charges: [charge, ...state.charges] }
}

export type Period = { from: string; to: string }
export const dayOf = (at: string) => dateKey(new Date(at))
export const inPeriod = (at: string, { from, to }: Period) => {
  const day = dayOf(at)
  return (!from || day >= from) && (!to || day <= to)
}
export type LedgerKind = 'Rental payment' | 'Extension payment' | 'Deposit refund' | 'Cancellation refund' | 'Subscription' | 'Payment due'
export type LedgerRow = { id: string; title: string; at: string; kind: LedgerKind; status: 'Recorded' | 'Declined' | 'Pending'; amount: Paise; items: MoneyLine[]; rental?: Rental; method?: string; coverage?: string; deposit?: Paise }
const eventAt = (r: Rental, status: Rental['status']) => r.events.find(e => e.status === status)?.at ?? r.events[0].at
export const refundAt = (r: Rental) => r.events.find(e => e.note.includes('deposit refund'))?.at ?? eventAt(r, 'RETURNED')
export const settlementAt = (r: Rental) => eventAt(r, 'COMPLETED')
const dueStatuses = ['ACCEPTED', 'AWAITING_PAYMENT']
export const depositPaid = (r: Rental) => r.payments.some(p => p.success && p.kind === 'rental') ? r.quote.deposit : 0
export const refundedDeposit = (r: Rental) => r.status === 'CANCELLED' ? Math.min(depositPaid(r), r.cancellationRefund ?? 0) : (r.refund ?? 0)
export const depositHeld = (r: Rental) => r.status !== 'CANCELLED' && r.refund === undefined ? depositPaid(r) : 0
export function subscriptionRows(charges: PlanCharge[]): LedgerRow[] {
  return charges.map(c => ({ id: c.id, title: plans[c.plan].name, at: c.at, kind: 'Subscription', status: 'Recorded', amount: c.amount, method: 'Sandbox membership', coverage: `${c.from} to ${c.until} (end date excluded)`, items: [{ label: `${c.kind} · 1 month`, amount: c.amount }] }))
}
export function borrowerLedger(rentals: Rental[], email: string, charges: PlanCharge[]) {
  const borrowed = rentals.filter(r => r.borrower === email)
  const rows: LedgerRow[] = [...subscriptionRows(charges)]
  for (const r of borrowed) {
    for (const p of r.payments) rows.push({ id: p.ref, title: r.book.title, at: p.at,
      kind: p.kind === 'extension' ? 'Extension payment' : 'Rental payment', status: p.success ? 'Recorded' : 'Declined',
      amount: p.amount, method: p.method, items: p.items, rental: r, deposit: p.success && p.kind === 'rental' ? r.quote.deposit : 0 })
    if (dueStatuses.includes(r.status)) rows.push({ id: `DUE-${r.id}`, title: r.book.title, at: eventAt(r, 'ACCEPTED'), kind: 'Payment due', status: 'Pending',
      amount: amountDue(r), items: chargeItems(r.quote, r.discount), rental: r })
    if (r.refund !== undefined) rows.push({ id: `REF-${r.id}`, title: r.book.title, at: refundAt(r), kind: 'Deposit refund', status: 'Recorded',
      amount: -r.refund, items: [{ label: 'Security deposit collected', amount: -depositPaid(r) }, { label: 'Retained for late fees or damage', amount: depositPaid(r) - r.refund }], deposit: r.refund, rental: r })
    if (r.cancellationRefund !== undefined && paidAmount(r) > 0) rows.push({ id: `CAN-${r.id}`, title: r.book.title, at: eventAt(r, 'CANCELLED'), kind: 'Cancellation refund', status: 'Recorded',
      amount: -r.cancellationRefund, items: [{ label: 'Security deposit refunded', amount: -refundedDeposit(r) }, { label: 'Other charges refunded', amount: refundedDeposit(r) - r.cancellationRefund }], deposit: refundedDeposit(r), rental: r })
  }
  return { borrowed, rows: rows.sort((a, b) => b.at.localeCompare(a.at)) }
}
export function billingTotals(borrowed: Rental[], rows: LedgerRow[], period: Period) {
  const posted = rows.filter(row => row.status === 'Recorded' && inPeriod(row.at, period))
  return {
    expenditure: sumPaise(posted, row => {
      // Deposits don't enter expenditure until a portion is retained.
      if (row.kind === 'Subscription') return 0
      if (row.kind === 'Deposit refund' && row.rental) return depositPaid(row.rental) + row.amount
      if (row.kind === 'Cancellation refund') return row.amount + (row.deposit ?? 0)
      return row.amount - (row.deposit ?? 0)
    }),
    held: sumPaise(borrowed, depositHeld),
    refunded: sumPaise(posted.filter(row => row.kind.endsWith('refund')), row => row.deposit ?? 0),
    pending: sumPaise(rows.filter(row => row.status === 'Pending'), row => row.amount),
    subscription: sumPaise(posted.filter(row => row.kind === 'Subscription'), row => row.amount),
  }
}
export const pendingSettlement = (r: Rental) => lenderSettlement(r.quote, r.refund ?? depositRefund(r.quote.deposit, r.verification?.damage, r.verification?.late))
export function lenderLedger(rentals: Rental[], email: string, payouts: Payout[]) {
  const lent = rentals.filter(r => r.lender === email)
  const settled = lent.filter(r => r.settlement !== undefined)
  const pending = lent.filter(r => r.settlement === undefined && r.payments.some(p => p.success) && !['REJECTED', 'CANCELLED'].includes(r.status))
  const allocated = new Set(payouts.flatMap(p => p.settlements.map(s => s.id)))
  const available = settled.filter(r => !allocated.has(r.id))
  return { lent, settled, pending, available, balance: sumPaise(available, r => r.settlement ?? 0) }
}
export function requestPayout(state: FinanceAccount, rentals: Rental[], email: string, now = new Date()): FinanceAccount {
  const { available, balance } = lenderLedger(rentals, email, state.payouts)
  if (!balance) throw new Error('No settled balance is available for payout.')
  const payout: Payout = { id: `PAY-${crypto.randomUUID().toUpperCase()}`, amount: balance, requested: now.toISOString(), settlements: available.map(r => ({ id: r.id, title: r.book.title, amount: r.settlement! })) }
  return { ...state, payouts: [payout, ...state.payouts] }
}
export function completePayout(state: FinanceAccount, id: string, now = new Date()): FinanceAccount {
  if (!state.payouts.some(p => p.id === id && !p.completed)) throw new Error('This payout is not pending.')
  return { ...state, payouts: state.payouts.map(p => p.id === id ? { ...p, completed: now.toISOString() } : p) }
}
export function settlementItems(r: Rental): MoneyLine[] {
  const retained = r.quote.deposit - (r.refund ?? depositRefund(r.quote.deposit, r.verification?.damage, r.verification?.late))
  return [{ label: 'Gross rental income', amount: r.quote.rent }, { label: 'Platform commission', amount: -r.quote.commission },
    { label: 'Delivery', amount: r.quote.delivery }, { label: 'Deposit deductions passed to lender', amount: retained }]
}

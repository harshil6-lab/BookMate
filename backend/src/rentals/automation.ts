import { addDays, businessDay } from '../domain/listingDetails.ts'
import type { PaidPlan } from '../domain/finance.ts'
import type { Rental } from '../domain/rentalLifecycle.ts'
import { domainNotice, type DomainNotice } from '../realtime/outbox.ts'
import type { AccountRow, Commit, RentalRow } from './records.ts'
import { ConcurrentWrite, type RentalStore } from './store.ts'

type Hooks = {
  overdue(row: RentalRow, now: Date): Promise<unknown>
  expire(row: RentalRow, now: Date, extension: boolean): Promise<Commit>
}

export function createRentalAutomation(store: RentalStore, hooks: Hooks) {
  async function notice(row: RentalRow | AccountRow, key: string, audience: string[], title: string, category: DomainNotice['category'], now: Date) {
    const rental = 'rental' in row ? row.rental : undefined
    const id = `scheduled-${row.pk.slice(row.pk.indexOf('#') + 1)}-${key}`
    const event: DomainNotice = { id, category, title, text: 'Open your account for details.', at: now.toISOString(),
      audience, rentalId: rental?.id, borrower: rental?.borrower, group: rental ? undefined : 'plan' }
    try { await store.reminder(row, { pk: row.pk, sk: `OUTBOX#REMINDER#${key}`, notice: JSON.stringify(event) }) }
    catch (error) { if (!(error instanceof ConcurrentWrite)) throw error }
  }
  async function commit(row: RentalRow | AccountRow, change: Commit, action: string, now: Date) {
    const rental = (change.state as RentalRow).rental as Rental | undefined
    const update = rental && domainNotice(action, rental.id, change.state.version, now.toISOString(), rental)
    try {
      await store.commit({ ...change, audit: { pk: row.pk, sk: `AUDIT#${String(change.state.version).padStart(12, '0')}`,
        actor: 'system', action, at: now.toISOString(), sandbox: true, changes: rental ? { to: rental.status } : {} },
        outbox: update && { pk: row.pk, sk: `OUTBOX#${change.state.version}`, notice: JSON.stringify(update) } })
    } catch (error) { if (!(error instanceof ConcurrentWrite)) throw error }
  }
  return {
    async automateRental(id: string, now: Date, reminders: boolean) {
      const today = businessDay(now)
      const row = await store.rental(id)
      if (!row) return
      const r = row.rental
      const last = r.events.at(-1)?.at ?? ''
      const accepted = r.events.find(event => event.status === 'ACCEPTED')?.at ?? last
      const requestExpired = r.status === 'REQUESTED' && (r.quote.start < today || Date.parse(r.events[0].at) + 48 * 3600000 <= now.getTime())
      const unpaidExpired = ['ACCEPTED', 'AWAITING_PAYMENT'].includes(r.status) && !r.payments.some(payment => payment.success) &&
        (r.quote.start < today || Date.parse(accepted) + 24 * 3600000 <= now.getTime())
      const extensionExpired = Boolean(r.status === 'ACTIVE' && r.extension && Date.parse(last) + 48 * 3600000 <= now.getTime())
      if (r.status === 'ACTIVE' && r.quote.end < today) { await hooks.overdue(row, now); return }
      if (requestExpired || unpaidExpired || extensionExpired) {
        const action = extensionExpired ? 'extensionExpired' : requestExpired ? 'requestExpired' : 'reservationExpired'
        await commit(row, await hooks.expire(row, now, extensionExpired), action, now)
        return
      }
      if (!reminders) return
      if (r.status === 'ACTIVE' && r.quote.end <= addDays(today, 1))
        await notice(row, `due-${r.quote.end}`, [r.borrower], 'A rental return is due soon', 'Returns', now)
      if (r.status === 'RETURN_REQUESTED' && r.lender && Date.parse(last) + 24 * 3600000 <= now.getTime())
        await notice(row, `pending-return-${last.slice(0, 10)}`, [r.lender], 'A rental return needs confirmation', 'Returns', now)
      if (r.status === 'ACTIVE' && r.extension && r.lender)
        await notice(row, `extension-${r.extension.end}`, [r.lender], 'An extension request is waiting', 'Extensions', now)
    },
    async automateMembership(id: string, now: Date, reminders: boolean) {
      const row = await store.account(id)
      if (!row) return
      const today = businessDay(now)
      const memberships = { ...row.account.memberships }
      const expired: PaidPlan[] = []
      for (const plan of ['reader', 'lender'] as const) {
        const membership = memberships[plan]
        if (!membership) continue
        if (membership.end <= today && !membership.expiredAt) {
          memberships[plan] = { ...membership, expiredAt: now.toISOString() }
          expired.push(plan)
        } else if (reminders && membership.end > today && membership.end <= addDays(today, 7) && !membership.cancelling) {
          await notice(row, `renew-${plan}-${membership.end}`, [id], 'Your membership term ends soon', 'Subscriptions', now)
        }
      }
      if (expired.length) await commit(row, { state: { ...row, version: row.version + 1, account: { ...row.account, memberships } } as AccountRow },
        'membershipExpired', now)
    },
  }
}

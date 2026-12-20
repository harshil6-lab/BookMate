import { createRentalAutomation } from './automation.ts'
import { createHash, randomInt, randomUUID } from 'node:crypto'
import { domainNotice } from '../realtime/outbox.ts'
import { accountRates, changePlan, completePayout, emptyFinance, hasPlan, requestPayout, type PaidPlan, type PlanAction } from '../domain/finance.ts'
import { addDays, businessDay, calculateRental, type RentalQuote } from '../domain/listingDetails.ts'
import { canDispute, createRental, decorateOverdue, hasCopy, rentalDocuments, reservationConflict, transition, type Command, type Rental, type Reservation, type Role } from '../domain/rentalLifecycle.ts'
import { advanceCase, fileCase, type DisputeInput, type DisputeStatus, type Evidence } from '../domain/trustModel.ts'
import { asBook } from '../marketplace/asBook.ts'
import { visibleListing, type ListingRecord } from '../marketplace/model.ts'
import { requireRole, type Principal } from '../middleware/authorization.ts'
import { HttpError } from '../utils/http.ts'
import { accountKey, calendarKey, pointer, rentalKey, type Acknowledgement, type Commit, type Key, type RentalRow } from './records.ts'
import { ConcurrentWrite, type RentalStore } from './store.ts'

export { businessDay }
const conflict = (message: string) => new HttpError(409, 'CONFLICT', message)
export const forbidden = () => new HttpError(403, 'FORBIDDEN', 'This operation is restricted to the authorized account or role.')
export const missing = () => new HttpError(404, 'NOT_FOUND', 'The requested record was not found.')
const otpError = () => new HttpError(422, 'INVALID_OTP', 'The code is incorrect, expired, or locked. Ask the borrower to check the code.')
const otpLife = 15 * 60_000
const reserved = new Set(['ACCEPTED', 'AWAITING_PAYMENT', 'PAID', 'READY_FOR_HANDOVER', 'ACTIVE', 'RETURN_REQUESTED', 'OVERDUE', 'DISPUTED'])
const holds = (r: Reservation) => reserved.has(r.status) && !(r.status === 'DISPUTED' && r.dispute?.previous === 'RETURNED')
const boundedEvidence = (photos: readonly Evidence[]) => photos.length <= 3 && photos.every(photo => photo.src.startsWith('images/rentals/'))
const domain = <T>(action: () => T) => {
  try { return action() } catch (error) { throw conflict(error instanceof Error ? error.message : 'The action is unavailable.') }
}
const listingBook = (item: ListingRecord, name?: string) => {
  const book = asBook({ ...item, photos: {}, ownerName: name })
  return { ...book, distance: 0, availability: 'Available' as const }
}
const ordered = (value: unknown): unknown => Array.isArray(value) ? value.map(ordered)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, ordered(entry)])) : value
const digest = (input: unknown) => createHash('sha256').update(JSON.stringify(ordered(input))).digest('hex')

export type RentalCommand = Exclude<Command, { kind: 'resolve' | 'dispute' }>
  | { kind: 'issueOtp' | 'confirmReturn' }
  | { kind: 'fileCase'; input: DisputeInput }
  | { kind: 'case'; id: string; status: DisputeStatus; note: string }
export type FinanceCommand =
  | { kind: 'plan'; plan: PaidPlan; action: PlanAction }
  | { kind: 'payout' }
  | { kind: 'completePayout'; owner: string; id: string; reason?: string }
  | { kind: 'adminPlan'; owner: string; plan: PaidPlan; action: 'renew' | 'cancel' | 'resume'; reason: string }
  | { kind: 'promote'; listingId: string }
export type RentalIntent = { listingId: string; start: string; end: string; method: RentalQuote['method'] }
const borrowerActions = new Set(['checkout', 'pay', 'discount', 'extend', 'return', 'issueOtp', 'confirmReturn'])
const lenderActions = new Set(['accept', 'reject', 'schedule', 'verify', 'condition.before', 'decideExtension', 'inspect', 'refund', 'settle'])
export const roleFor = (r: Rental, actor: string): Role | undefined => r.borrower === actor ? 'borrower' : r.lender === actor ? 'lender' : undefined

function financialChange(before: Rental, after: Rental) {
  const payments = after.payments.slice(before.payments.length)
  return {
    payments: payments.length ? payments : undefined,
    quote: payments.length ? after.quote : undefined,
    discount: payments.length ? after.discount : undefined,
    depositHeldPaise: payments.some(p => p.success && p.kind === 'rental') ? after.quote.deposit : undefined,
    depositRefundPaise: after.refund !== before.refund ? after.refund : undefined,
    cancellationRefundPaise: after.cancellationRefund !== before.cancellationRefund ? after.cancellationRefund : undefined,
    lenderSettlementPaise: after.settlement !== before.settlement ? after.settlement : undefined,
  }
}

export function createRentalService(store: RentalStore, clock = () => new Date(), authorizeNew = async (_actor: string) => {}) {
  async function write(principal: Principal, key: string, action: string, subject: unknown,
    prepare: (now: Date) => Promise<{ change: Commit; id: string; audit: object; failure?: HttpError }>): Promise<Acknowledgement> {
    const fingerprint = digest([action, subject])
    const receiptKey: Key = { pk: `USER#${principal.sub}`, sk: `IDEMPOTENCY#${key}` }
    for (let i = 0; i < 5; i++) {
      const previous = await store.receipt(receiptKey)
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw conflict('The idempotency key was already used for a different action.')
        return previous.result
      }
      const now = clock()
      const { change, id, audit, failure } = await prepare(now)
      const result: Acknowledgement = { sandbox: true, id, version: change.state.version }
      const at = now.toISOString()
      const state = change.state
      const rental = 'rental' in state ? (state as RentalRow).rental : undefined
      const notice = failure ? undefined : domainNotice(action, id, result.version, at, rental, rental?.quote.end !== (audit as { previousEnd?: string }).previousEnd ? 'yes' : undefined)
      try {
        await store.commit({
          ...change,
          outbox: notice && { pk: state.pk, sk: `OUTBOX#${result.version}`, notice: JSON.stringify(notice) },
          receipt: failure ? undefined : { ...receiptKey, fingerprint, result, at },
          audit: { pk: change.state.pk, sk: `AUDIT#${String(result.version).padStart(12, '0')}`, actor: principal.sub, action, at, sandbox: true, changes: audit },
        })
      } catch (error) {
        if (error instanceof ConcurrentWrite) continue
        throw error
      }
      if (failure) throw failure
      return result
    }
    throw conflict('The record changed while this action was being processed. Try again.')
  }

  async function pricing(actor: string, input: RentalIntent, today: string) {
    const item = await store.listing(input.listingId)
    if (!item || !visibleListing(item)) throw missing()
    if (item.ownerId === actor) throw forbidden()
    const [borrower, lender, calendar] = await Promise.all([store.account(actor), store.account(item.ownerId), store.calendar(item.id)])
    const book = listingBook(item)
    const rates = accountRates(borrower?.account ?? emptyFinance, lender?.account ?? emptyFinance, today)
    if (input.method === 'Delivery' && !book.terms?.delivery) throw conflict('Delivery is unavailable for this copy.')
    const { quote, error } = calculateRental(book, today, input.start, input.end, input.method, rates)
    if (!quote) throw conflict(error ?? 'Choose valid dates.')
    if (reservationConflict(calendar?.reservations ?? [], item.id, input.start, input.end, undefined, today)) throw conflict('This copy already has a reservation for those dates.')
    return { item, borrower, lender, calendar, quote, rates }
  }

  async function overdue(row: RentalRow, now: Date) {
    const rental = decorateOverdue([row.rental], businessDay(now), now)[0]
    if (rental === row.rental) return row
    const state = { ...row, rental, version: row.version + 1 }
    const notice = domainNotice('overdue', rental.id, state.version, now.toISOString(), rental)
    try {
      await store.commit({ state, outbox: notice && { pk: row.pk, sk: `OUTBOX#${state.version}`, notice: JSON.stringify(notice) }, audit: {
        pk: row.pk, sk: `AUDIT#${String(state.version).padStart(12, '0')}`, actor: 'system', action: 'overdue',
        at: now.toISOString(), sandbox: true, changes: { from: 'ACTIVE', to: 'OVERDUE' },
      } })
      return state
    } catch (error) {
      if (error instanceof ConcurrentWrite) return await store.rental(rental.id) ?? row
      throw error
    }
  }

  function calendarChange(row: RentalRow, rental: Rental, current: Awaited<ReturnType<RentalStore['calendar']>>, item?: ListingRecord): Partial<Commit> {
    const id = rental.book.id
    const old = current?.reservations ?? []
    const previous = old.find(other => other.id === rental.id)
    const reservations = old.filter(other => other.id !== rental.id)
    const pending = rental.status === 'REQUESTED'
    if (pending || holds(rental)) {
      const { start, end } = rental.quote
      reservations.push({ id: rental.id, borrower: rental.borrower, status: rental.status,
        book: { id }, quote: { start, end }, dispute: rental.dispute && { ...rental.dispute, reason: '' } })
    } else if (!previous) return {}
    const calendar = { ...calendarKey(id), version: (current?.version ?? 0) + 1, reservations }
    const oldCount = old.filter(holds).length
    const activeRentals = reservations.filter(holds).length
    const status = reservations.some(hasCopy) ? 'rented' : activeRentals ? 'reserved' : 'available'
    const listing = item && (oldCount !== activeRentals || (activeRentals > 0 && item.copy.status !== status))
      ? { item, activeRentals, status } as const : undefined
    return { state: row, calendar, listing }
  }

  return {
    ...createRentalAutomation(store, { overdue, async expire(row, now, extension) {
      const rental = row.rental
      const [calendar, listing] = await Promise.all([store.calendar(rental.book.id), store.listing(rental.book.id)])
      const next = domain(() => transition(rental, extension ? { kind: 'decideExtension', yes: false } : { kind: 'cancel', reason: 'The response deadline expired.' },
        'lender', calendar?.reservations ?? [], businessDay(now), now))
      const state = { ...row, version: row.version + 1, rental: next, otp: undefined }
      return { state, ...calendarChange(state, next, calendar, listing) }
    } }),
    async quote(principal: Principal, input: RentalIntent) {
      return { sandbox: true, quote: (await pricing(principal.sub, input, businessDay(clock()))).quote }
    },
    create: (principal: Principal, key: string, input: RentalIntent) => write(principal, key, 'request', input, async now => {
      await authorizeNew(principal.sub)
      const today = businessDay(now)
      const { item, borrower, lender, calendar, quote, rates } = await pricing(principal.sub, input, today)
      const [borrowerProfile, lenderProfile] = await Promise.all([store.profile(principal.sub), store.profile(item.ownerId)])
      if (!borrowerProfile) throw forbidden()
      const existing = calendar?.reservations ?? []
      if (existing.filter(r => r.status !== 'REQUESTED' || r.quote.start >= today).length >= 200) throw conflict('This copy has reached its open request limit.')
      const rental = domain(() => createRental(existing, listingBook(item, lenderProfile?.name), quote,
        principal.sub, borrowerProfile.name, item.ownerId, lenderProfile?.name ?? 'Reader', today, rates, now))
      const state: RentalRow = { ...rentalKey(rental.id), version: 1, rental, cases: [] }
      return {
        id: rental.id, audit: { quote: rental.quote, from: null, to: rental.status },
        change: {
          state, ...calendarChange(state, rental, calendar && { ...calendar, reservations: existing.filter(r => r.status !== 'REQUESTED' || r.quote.start >= today) }, item),
          listingVersion: item, pointers: [pointer(principal.sub, rental.id), pointer(item.ownerId, rental.id)],
          memberships: [{ key: accountKey(principal.sub), version: borrower?.version ?? 0 }, { key: accountKey(item.ownerId), version: lender?.version ?? 0 }],
        },
      }
    }),
    async own(principal: Principal) {
      const now = clock()
      const [rows, account] = await Promise.all([store.index(`USER#${principal.sub}`), store.account(principal.sub)])
      const updated = await Promise.all(rows.map(row => overdue(row, now)))
      return { rows: updated, account: account?.account ?? emptyFinance, today: businessDay(now) }
    },
    async disputes(principal: Principal) {
      requireRole(principal, 'admin')
      return store.index('DISPUTES')
    },
    async get(principal: Principal, id: string, admin = false) {
      const row = await store.rental(id)
      if (!row) throw missing()
      if (!roleFor(row.rental, principal.sub)) {
        if (!admin) throw forbidden()
        requireRole(principal, 'admin')
        if (!row.cases.length) throw forbidden()
      }
      return overdue(row, clock())
    },
    async invoice(principal: Principal, id: string, ref: string) {
      const row = await store.rental(id)
      if (!row) throw missing()
      if (!roleFor(row.rental, principal.sub)) throw forbidden()
      const payment = row.rental.payments.find(p => p.success && p.ref === ref)
      if (!payment) throw missing()
      return { sandbox: true, rentalId: id, invoice: payment }
    },
    command: (principal: Principal, key: string, id: string, command: RentalCommand, prepareEvidence: (items: Evidence[], slot: 'before' | 'after' | 'dispute') => Promise<Evidence[]>) =>
      write(principal, key, command.kind, [id, command.kind === 'verify' ? undefined : command], async now => {
        const row = await store.rental(id)
        if (!row) throw missing()
        const today = businessDay(now)
        const original = row.rental
        let rental = decorateOverdue([original], today, now)[0]
        let otp = row.otp
        let releaseAt = row.releaseAt
        let cases = row.cases
        const role = roleFor(rental, principal.sub)
        const administrative = command.kind === 'case' && command.status !== 'Under review' || command.kind === 'case' && !role
        if (administrative) requireRole(principal, 'admin')
        if (!role && !administrative || borrowerActions.has(command.kind) && role !== 'borrower' || lenderActions.has(command.kind) && role !== 'lender') throw forbidden()

        const [calendar, item] = await Promise.all([store.calendar(rental.book.id), store.listing(rental.book.id)])
        const all = calendar?.reservations ?? []
        const apply = (cmd: Command, actor = role!) => domain(() => transition(rental, cmd, actor, all, today, now, boundedEvidence))
        if (command.kind === 'accept') {
          if (!item || !visibleListing(item)) throw conflict('This listing is no longer rentable.')
          const current = listingBook(item)
          const terms = (book: Rental['book']) => [book.price, book.deposit, book.minDays, book.maxDays, book.terms]
          if (digest(terms(current)) !== digest(terms(rental.book))) throw conflict('The listing terms changed. Decline this request and ask the borrower to send a new one.')
        }
        switch (command.kind) {
          case 'issueOtp':
            if (rental.status !== 'READY_FOR_HANDOVER' || !rental.handoff || today < rental.handoff.day || today >= rental.quote.end) throw conflict('A code is available from the scheduled pickup day until the rental return date.')
            if (!otp || otp.expiresAt <= now.getTime()) otp = { code: String(randomInt(100000, 1000000)), expiresAt: now.getTime() + otpLife, attempts: 0 }
            else if (otp.attempts >= 5) throw otpError()
            break
          case 'verify':
            if (rental.status !== 'READY_FOR_HANDOVER' || !rental.handoff || !otp || otp.expiresAt <= now.getTime() || otp.attempts >= 5) throw otpError()
            if (command.code !== otp.code) return {
              id, audit: { unsuccessfulAttempt: otp.attempts + 1 }, failure: otpError(),
              change: { state: { ...row, version: row.version + 1, otp: { ...otp, attempts: otp.attempts + 1 } } },
            }
            if (!rental.condition?.before) throw conflict('Record the before-handover condition first.')
            rental = domain(() => transition({ ...rental, handoff: { ...rental.handoff!, code: otp!.code } }, command, role!, all, today, now))
            otp = undefined
            break
          case 'confirmReturn':
            if (rental.status !== 'RETURNED' || !releaseAt || rental.refund !== undefined) throw conflict('There is no pending return inspection to confirm.')
            releaseAt = now.getTime()
            break
          case 'fileCase': {
            if (!canDispute(rental)) throw conflict('This rental is not eligible for a dispute.')
            const evidence = await prepareEvidence(command.input.evidence, 'dispute')
            const filed = domain(() => fileCase({ ...command.input, evidence }, rental, principal.sub, cases, true, randomUUID(), now.toISOString(), boundedEvidence))
            cases = [filed, ...cases]
            rental = apply({ kind: 'dispute', reason: `${filed.category} · ${filed.id}` })
            break
          }
          case 'case': {
            const current = cases.find(entry => entry.id === command.id)
            if (!current) throw missing()
            const reviewer = principal.roles.includes('admin') && !role
            if (command.status !== 'Under review' && !reviewer) throw forbidden()
            const next = domain(() => advanceCase(current, command.status, command.note, reviewer ? 'Authorized reviewer' : 'Participant', now.toISOString()))
            cases = cases.map(entry => entry.id === next.id ? next : entry)
            if (command.status === 'Resolved' && rental.status === 'DISPUTED') rental = apply({ kind: 'resolve' }, 'lender')
            break
          }
          case 'condition.before':
            if (!['PAID', 'READY_FOR_HANDOVER'].includes(rental.status) || rental.condition?.before) throw conflict('This condition report cannot be added.')
            rental = apply({ ...command, report: { ...command.report, photos: await prepareEvidence(command.report.photos, 'before') } })
            break
          case 'inspect':
            if (rental.status !== 'RETURN_REQUESTED' || !command.report) throw conflict('A return condition checklist is required.')
            rental = apply({ ...command, report: { ...command.report, photos: await prepareEvidence(command.report.photos, 'after') } })
            releaseAt = now.getTime() + 86_400_000
            break
          case 'refund':
            if (!releaseAt || now.getTime() < releaseAt) throw conflict('Wait for borrower confirmation or until 24 hours after the return inspection.')
            rental = apply(command)
            break
          default:
            if (command.kind === 'cancel' || command.kind === 'schedule') otp = undefined
            rental = apply(command)
        }
        if (rental.handoff?.code) rental = { ...rental, handoff: { ...rental.handoff, code: '' } }
        const state = { ...row, version: row.version + 1, rental, otp, releaseAt, cases }
        return {
          id, audit: { from: original.status, to: rental.status, previousEnd: original.quote.end, ...financialChange(original, rental),
            case: command.kind === 'case' ? { id: command.id, status: command.status, reason: command.note, correlation: key } : undefined },
          change: { state, ...(rental !== original ? calendarChange(state, rental, calendar, item) : {}), listingVersion: command.kind === 'accept' ? item : undefined,
            pointers: command.kind === 'fileCase' && row.cases.length === 0 ? [{ pk: 'DISPUTES', sk: `RENTAL#${id}` }] : undefined },
        }
      }),
    finance: (principal: Principal, key: string, command: FinanceCommand) => write(principal, key, command.kind, command, async now => {
      const owner = command.kind === 'completePayout' || command.kind === 'adminPlan' ? command.owner : principal.sub
      const current = await store.account(owner)
      const account = current?.account ?? emptyFinance
      const today = businessDay(now)
      let listingVersion: ListingRecord | undefined
      let next
      switch (command.kind) {
        case 'plan':
          if (command.action === 'renew' && account.charges.some(charge => charge.plan === command.plan && charge.kind === 'Renewal' && businessDay(new Date(charge.at)) === today)) {
            throw conflict('This plan already has a sandbox renewal recorded today.')
          }
          next = domain(() => changePlan(account, command.plan, command.action, today, now))
          break
        case 'adminPlan': {
          requireRole(principal, 'admin')
          if (owner === principal.sub || command.reason.trim().length < 8) throw forbidden()
          const membership = account.memberships[command.plan]
          if (command.action === 'renew' && (!membership || membership.cancelling || membership.end > addDays(today, 7))) throw conflict('Renewal is available near the end of an eligible, non-cancelled membership.')
          next = domain(() => changePlan(account, command.plan, command.action, today, now))
          break
        }
        case 'payout': {
          const rows = await store.index(`USER#${owner}`)
          next = domain(() => requestPayout(account, rows.map(row => row.rental), owner, now))
          break
        }
        case 'completePayout':
          requireRole(principal, 'admin')
          if (owner === principal.sub || command.reason !== undefined && command.reason.trim().length < 8) throw forbidden()
          next = domain(() => completePayout(account, command.id, now))
          break
        case 'promote': {
          const item = await store.listing(command.listingId)
          if (!item || item.ownerId !== owner || !hasPlan(account, 'lender', today)) throw forbidden()
          const promoted = account.promoted.includes(item.id)
          if (!promoted && item.copy.status !== 'available') throw conflict('Only available copies can be promoted.')
          listingVersion = item
          next = { ...account, promoted: promoted ? account.promoted.filter(id => id !== item.id) : [...account.promoted, item.id] }
          break
        }
      }
      const state = { ...accountKey(owner), version: (current?.version ?? 0) + 1, account: next }
      return {
        id: owner, change: { state, listingVersion },
        audit: { command, correlation: key, membership: command.kind === 'plan' ? next.memberships[command.plan] : undefined,
          charge: next.charges.length > account.charges.length ? next.charges[0] : undefined,
          payout: command.kind === 'payout' ? next.payouts[0] : command.kind === 'completePayout' ? next.payouts.find(p => p.id === command.id) : undefined },
      }
    }),
  }
}

export type RentalService = ReturnType<typeof createRentalService>

export function visibleRental(row: RentalRow, principal: Principal, now: Date) {
  const role = roleFor(row.rental, principal.sub)
  const { rental, otp } = row
  const code = role === 'borrower' && rental.status === 'READY_FOR_HANDOVER' && otp && otp.expiresAt > now.getTime() && otp.attempts < 5 ? otp.code : ''
  return {
    ...rental, handoff: rental.handoff && { ...rental.handoff, code },
    reviews: rental.reviews.borrower && rental.reviews.lender ? rental.reviews : role ? { [role]: rental.reviews[role] } : {},
    returnReviewUntil: row.releaseAt ? new Date(row.releaseAt).toISOString() : undefined,
  }
}

export const agreement = (row: RentalRow) => rentalDocuments(row.rental).agreement

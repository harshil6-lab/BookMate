import type { DynamoDBStreamEvent } from 'aws-lambda'
import { unmarshall } from '@aws-sdk/util-dynamodb'
import type { AttributeValue } from '@aws-sdk/client-dynamodb'
import { businessDay, addDays } from '../domain/listingDetails.ts'
import { depositHeld, depositPaid, refundedDeposit, refundAt, settlementAt, hasPlan, type FinanceAccount } from '../domain/finance.ts'
import type { Rental } from '../domain/rentalLifecycle.ts'
import type { ListingRecord, ProfileRecord } from '../marketplace/model.ts'
import { visibleListing } from '../marketplace/model.ts'
import type { AdminOverview, MetricSet } from '../domain/admin.ts'
import type { AdminStore, Cursor, Row, Source, Transaction } from './store.ts'

type Fact = { id: string; day: string; values: MetricSet; subject?: string }
type IndexedProfile = ProfileRecord & { createdAt?: string }
const dayOf = (at: string) => businessDay(new Date(at))
const atStatus = (rental: Rental, status: Rental['status']) => rental.events.find(event => event.status === status)?.at
const fact = (id: string, at: string | undefined, values: MetricSet, subject?: string): Fact[] =>
  at && Number.isFinite(Date.parse(at)) ? [{ id, day: dayOf(at), values, subject }] : []
const dim = (name: string) => name.trim().slice(0, 80)

export function rentalFacts(rental: Rental): Fact[] {
  const { id, quote } = rental
  const start = atStatus(rental, 'REQUESTED')
  const author = dim(rental.book.authors?.[0] ?? rental.book.author)
  const refunds = [
    ...fact(`rental#${id}#deposit-refund`, rental.refund === undefined ? undefined : refundAt(rental),
      { refunds: rental.refund ?? 0, depositReleased: depositPaid(rental), depositRefunded: rental.refund ?? 0 }),
    ...fact(`rental#${id}#cancellation`, atStatus(rental, 'CANCELLED'), { cancelled: 1, refunds: rental.cancellationRefund ?? 0,
      depositReleased: depositPaid(rental), depositRefunded: refundedDeposit({ ...rental, status: 'CANCELLED' }) }),
  ]
  return [
    ...fact(`rental#${id}#request`, start, { requested: 1, [`genre:${dim(rental.book.category)}`]: 1,
      ...(author ? { [`author:${author}`]: 1 } : {}) }, rental.borrower),
    ...fact(`rental#${id}#overdue`, atStatus(rental, 'OVERDUE'), { overdue: 1 }),
    ...(rental.payments ?? []).filter(payment => !payment.success).flatMap(payment =>
      fact(`payment#${id}#${payment.ref}`, payment.at, { failedSandboxPayments: 1 })),
    ...(rental.payments ?? []).filter(payment => payment.success).flatMap(payment =>
      fact(`payment#${id}#${payment.ref}`, payment.at, {
        gross: payment.items.filter(item => item.label === 'Rental subtotal' || item.label === 'Additional rental').reduce((sum, item) => sum + item.amount, 0),
        collected: payment.amount, depositCollected: payment.kind === 'rental' ? depositPaid(rental) : 0,
      }, rental.borrower)),
    ...refunds,
    ...fact(`rental#${id}#cohort-completed`, rental.settlement === undefined ? undefined : start, { cohortCompleted: 1 }),
    ...fact(`rental#${id}#cohort-cancelled`, atStatus(rental, 'CANCELLED') ? start : undefined, { cohortCancelled: 1 }),
    ...fact(`rental#${id}#settled`, rental.settlement === undefined ? undefined : settlementAt(rental),
      { completed: 1, borrowerFees: quote.fee, commissions: quote.commission, discounts: rental.discount,
        rentalRevenue: quote.fee + quote.commission - rental.discount, lenderEarnings: rental.settlement ?? 0 }, rental.lender ?? undefined),
  ]
}

function financeFacts(id: string, account: FinanceAccount) {
  return [...account.charges.flatMap(charge => fact(`charge#${id}#${charge.id}`, charge.at,
    { subscriptions: 1, subscriptionRevenue: charge.amount, renewals: Number(charge.kind === 'Renewal'), [`plan:${charge.plan}`]: 1 }, id)),
  ...account.payouts.flatMap(payout => [...fact(`payout#${id}#${payout.id}#requested`, payout.requested, { payoutsRequested: payout.amount }, id),
    ...fact(`payout#${id}#${payout.id}#completed`, payout.completed, { payoutsCompleted: payout.amount })])]
}

export function facts(source: Source, row: Row): Fact[] {
  const pk = String(row.pk ?? '')
  const sk = String(row.sk ?? '')
  if (source === 'engine') {
    if (sk.startsWith('AUDIT#') && pk.startsWith('RENTAL#')) {
      const change = row.changes as { unsuccessfulAttempt?: number } | undefined
      if (change?.unsuccessfulAttempt) return fact(`attempt#${pk}#${sk}`, typeof row.at === 'string' ? row.at : undefined, { failedHandoverAttempts: 1 })
    }
    if (sk === 'STATE' && row.rental) return rentalFacts(row.rental as Rental)
    if (sk === 'ACCOUNT' && row.account) return financeFacts(pk.slice(5), row.account as FinanceAccount)
  }
  if (source === 'listings') {
    const listing = row as unknown as ListingRecord
    return fact(`listing#${listing.id}`, listing.createdAt, { listingsAdded: 1 }, listing.ownerId)
  }
  if (source === 'users') {
    const reader = row as unknown as IndexedProfile
    if (reader.profile) return fact(`reader#${reader.id}`, reader.createdAt, { newReaders: 1 })
  }
  if (source === 'community') {
    const post = row.post as { id: string; at: string; author: string } | undefined
    const comment = row.entry as { id: string; at: string; author: string; parent?: string } | undefined
    if (post) return fact(`post#${post.id}`, post.at, { posts: 1 }, post.author)
    if (comment) return fact(`comment#${pk}#${comment.id}`, comment.at, { replies: 1, threadedReplies: Number(Boolean(comment.parent)) }, comment.author)
    if ((sk.startsWith('LIKE#') || sk.startsWith('FOLLOW#')) && typeof row.at === 'string') {
      return fact(`engagement#${pk}#${sk}#${row.at}`, row.at, { [sk.startsWith('LIKE#') ? 'likes' : 'follows']: 1 })
    }
  }
  if (source === 'ai') {
    const usage = /^USAGE#(\d{4}-\d{2}-\d{2})#(text|vision|moderation)$/.exec(sk)
    const count = row.count
    if (usage && typeof count === 'number' && Number.isSafeInteger(count) && count > 0 && count <= 1000) {
      return Array.from({ length: count }, (_, index) => ({ id: `ai#${pk}#${sk}#${index + 1}`, day: usage[1], values: { [`ai:${usage[2]}`]: 1 }, subject: pk.slice(5) }))
    }
  }
  return []
}

const add = (one: MetricSet, two: MetricSet) => {
  for (const [key, value] of Object.entries(two)) if (typeof value === 'number') one[key] = (one[key] ?? 0) + value
  return one
}

export function inventory(source: Source, rows: Row[], today: string) {
  const totals: MetricSet = {}
  for (const row of rows) {
    if (source === 'users') add(totals, { readers: 1, onboardedReaders: Number(Boolean(row.profile)) })
    if (source === 'listings') {
      const listing = row as unknown as ListingRecord
      add(totals, { listings: 1, activeListings: Number(visibleListing(listing)), availableListings: Number(listing.copy.status === 'available' && !listing.moderated) })
    }
    if (source === 'engine' && row.sk === 'STATE' && row.rental) {
      const r = row.rental as Rental
      const inFlight = !['REQUESTED', 'REJECTED', 'CANCELLED', 'COMPLETED'].includes(r.status)
      add(totals, { activeRentals: Number(inFlight), overdueNow: Number(r.status === 'OVERDUE' || r.status === 'ACTIVE' && r.quote.end < today),
        depositsHeld: depositHeld(r), disputedBalances: r.status === 'DISPUTED' ? depositHeld(r) : 0, disputes: Number(r.status === 'DISPUTED') })
    }
    if (source === 'engine' && row.sk === 'ACCOUNT' && row.account) {
      const account = row.account as FinanceAccount
      const reader = hasPlan(account, 'reader', today)
      const lender = hasPlan(account, 'lender', today)
      add(totals, { readerPlans: Number(reader), lenderPlans: Number(lender), paidReaders: Number(reader || lender),
        payoutsPending: account.payouts.filter(p => !p.completed).reduce((sum, p) => sum + p.amount, 0) })
    }
  }
  return totals
}

const sources = ['users', 'listings', 'engine', 'community', 'ai'] as const
const checkpointKey = { pk: 'AGGREGATION', sk: 'BACKFILL' }
const snapshotKey = { pk: 'AGGREGATION', sk: 'SNAPSHOT' }
type Checkpoint = typeof checkpointKey & { version: number; cursor?: Cursor; index: number; totals: MetricSet; complete: boolean; at: string }
type Snapshot = { version: number; values: MetricSet; at: string }

export function createAnalytics(store: AdminStore, clock = () => new Date()) {
  async function collect(input: Fact[], today: string) {
    for (const entry of input) {
      if (entry.day < addDays(today, -366) || entry.day > addDays(today, 1)) continue
      const { subject, id, day, values } = entry
      if (Object.keys(values).length) await store.addFact(id, day, values)
      if (subject) await store.addFact(`reader-day#${day}#${subject}`, day, { activeReaderDays: 1 }, subject)
    }
  }
  return {
    async stream(event: DynamoDBStreamEvent) {
      const batchItemFailures: { itemIdentifier: string }[] = []
      const today = businessDay(clock())
      for (const record of event.Records) {
        const sequence = record.dynamodb?.SequenceNumber
        if (!sequence || !record.dynamodb?.NewImage) continue
        const table = record.eventSourceARN?.split('/')[1]
        const source = sources.find(name => store.tables[name] === table)
        if (!source) continue
        try {
          const current = unmarshall(record.dynamodb.NewImage as Record<string, AttributeValue>)
          if (record.dynamodb.OldImage && source === 'engine') {
            const old = unmarshall(record.dynamodb.OldImage as Record<string, AttributeValue>)
            const seen = new Set(facts(source, old).map(entry => entry.id))
            await collect(facts(source, current).filter(entry => !seen.has(entry.id)), today)
          } else await collect(facts(source, current), today)
        } catch { batchItemFailures.push({ itemIdentifier: sequence }); break }
      }
      return { batchItemFailures }
    },
    async sweep(process: (source: Source, rows: Row[], now: Date) => Promise<void>, pages = 3) {
      for (let n = 0; n < pages; n++) {
        const now = clock()
        const today = businessDay(now)
        const last = await store.records.get<Checkpoint>(checkpointKey)
        const index = last?.index ?? 0
        const source = sources[index]
        const batch = await store.scan<Row>(source, last?.cursor, 50)
        const totals = add({ ...last?.totals }, inventory(source, batch.items, today))
        if (!last?.complete) for (const row of batch.items) await collect(facts(source, row), today)
        await process(source, batch.items, now)
        const next = batch.cursor ? index : index + 1
        const done = next === sources.length
        const at = now.toISOString()
        const actions: Transaction = [store.records.put({ ...checkpointKey, version: (last?.version ?? 0) + 1,
          cursor: batch.cursor, index: done ? 0 : next, totals: done ? {} : totals, at, complete: Boolean(last?.complete || done) })]
        if (done) {
          const snap = await store.records.get<Snapshot>(snapshotKey)
          actions.push(store.records.put({ ...snapshotKey, version: (snap?.version ?? 0) + 1, at, values: totals }))
        }
        await store.commit(actions)
      }
    },
    async overview(from: string, to: string, bucket: AdminOverview['bucket']): Promise<AdminOverview> {
      const [rows, checkpoint, current] = await Promise.all([
        store.metrics(from, to), store.records.get<Checkpoint>(checkpointKey), store.records.get<Snapshot>(snapshotKey),
      ])
      const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1
      const previousFrom = addDays(from, -days)
      const [active, previous] = checkpoint?.complete ? await Promise.all([store.active(from, to),
        previousFrom >= addDays(businessDay(clock()), -366) ? store.active(previousFrom, addDays(from, -1)) : undefined]) : []
      const retention = active && previous?.size ? [...previous].filter(id => active.has(id)).length / previous.size : undefined
      const byDay = new Map<string, MetricSet>()
      for (const { sk, ...values } of rows) byDay.set(sk, add(byDay.get(sk) ?? {}, values))
      const series = new Map<string, MetricSet>()
      const total: MetricSet = {}
      for (let day = from, i = 0; day <= to; day = addDays(day, 1), i++) {
        const key = bucket === 'month' ? day.slice(0, 7) + '-01' : bucket === 'week' ? addDays(day, -(i % 7)) : day
        const metrics = byDay.get(day) ?? {}
        add(total, metrics)
        series.set(key, add(series.get(key) ?? {}, metrics))
      }
      return { sandbox: true, from, to, bucket, freshAt: checkpoint?.at, complete: checkpoint?.complete ?? false,
        inventory: current?.values, inventoryAt: current?.at, activeReaders: active?.size, retention, series: [...series].map(([day, values]) => ({ day, values })), total }
    },
  }
}

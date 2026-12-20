import { createHash } from 'node:crypto'
import type { DynamoDBStreamEvent } from 'aws-lambda'
import type { AdminStore, Row, Source } from './store.ts'
import type { RentalService } from '../rentals/service.ts'
import type { createAnalytics } from './analytics.ts'
import type { createAdminRecords } from './records.ts'
import type { createOutboxHandler } from '../realtime/outbox.ts'
import { createRealtimeStore } from '../realtime/store.ts'

const recent = 7 * 86400_000
const receipt = (table: string, pk: string, sk: string) => ({
  pk: 'DELIVERY#' + createHash('sha256').update(JSON.stringify([table, pk, sk])).digest('hex'), sk: 'META',
})
export function createDelivery(table: string, store = createRealtimeStore(table)) {
  return async (source: string, pk: string, sk: string) => {
    await store.insert({ ...receipt(source, pk, sk), version: 1, ttl: Math.floor((Date.now() + 2 * recent) / 1000) })
  }
}

export async function recoverOutbox(store: AdminStore, deliver: ReturnType<typeof createOutboxHandler>, source: Source, row: Row, now: Date) {
  if (typeof row.pk !== 'string' || typeof row.sk !== 'string' || !row.sk.startsWith('OUTBOX#') || typeof row.notice !== 'string') return false
  const detail = JSON.parse(row.notice) as { at?: string }
  if (!detail.at || !Number.isFinite(Date.parse(detail.at)) || Date.parse(detail.at) < now.getTime() - recent) return false
  const table = store.tables[source]
  if (await store.records.get(receipt(table, row.pk, row.sk))) return false
  const event: DynamoDBStreamEvent = { Records: [{ eventName: 'INSERT', eventSourceARN: `local:table/${table}/stream/recovery`,
    dynamodb: { SequenceNumber: '1', Keys: { pk: { S: row.pk }, sk: { S: row.sk } }, NewImage: { notice: { S: row.notice } } } }] }
  const result = await deliver(event)
  if (result.batchItemFailures.length) throw new Error('Outbox retry did not finish.')
  return true
}

export function createOperations(store: AdminStore, analytics: ReturnType<typeof createAnalytics>, rentals: RentalService,
  getSettings: ReturnType<typeof createAdminRecords>['settings'], deliver: ReturnType<typeof createOutboxHandler>, clock = () => new Date()) {
  return async () => {
    const key = { pk: 'OPERATIONS', sk: 'LATEST' }
    const at = clock().toISOString()
    const settings = await getSettings()
    let outboxRetries = 0
    let failed = false
    try {
      await analytics.sweep(async (source, rows, now) => {
        if (source !== 'engine' && source !== 'community') return
        for (const row of rows) {
          if (source === 'engine' && typeof row.pk === 'string') {
            const changes = row.changes as { unsuccessfulAttempt?: number; payments?: { success: boolean }[] } | undefined
            const attempts = changes?.unsuccessfulAttempt ?? 0
            if (row.pk.startsWith('RENTAL#') && typeof row.sk === 'string' && row.sk.startsWith('AUDIT#') && typeof row.at === 'string' &&
              Date.parse(row.at) >= now.getTime() - 30 * 86400_000 && Date.parse(row.at) <= now.getTime() && (attempts >= 3 || changes?.payments?.some(payment => payment.success === false))) {
              await store.records.insert({ pk: 'OPERATIONS-SIGNALS', sk: `SIGNAL#${row.at}#${row.pk}#${row.sk}`, version: 1,
                id: `${row.pk.slice(7)}-${row.sk.slice(6)}`, rentalId: row.pk.slice(7), at: row.at,
                signal: attempts >= 3 ? 'Repeated unsuccessful handover checks' : 'Declined sandbox payment',
                ttl: Math.floor(Date.parse(row.at) / 1000) + 30 * 86400 })
            }
            if (row.sk === 'STATE' && row.pk.startsWith('RENTAL#')) await rentals.automateRental(row.pk.slice(7), now, settings.remindersEnabled)
            if (row.sk === 'ACCOUNT' && row.pk.startsWith('USER#')) await rentals.automateMembership(row.pk.slice(5), now, settings.remindersEnabled)
          }
          try { if (await recoverOutbox(store, deliver, source, row, now)) outboxRetries++ }
          catch { failed = true }
        }
      })
      if (failed) throw new Error('One or more persisted notifications could not be retried.')
    } catch (error) { failed = true; throw error }
    finally {
      const previous = await store.records.get<{ version: number }>(key)
      await store.commit([store.records.put({ ...key, version: (previous?.version ?? 0) + 1, at, failed, outboxRetries })])
    }
    return { at, outboxRetries }
  }
}

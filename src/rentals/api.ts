import type { Acknowledgement } from '../../backend/src/rentals/records.ts'
import type { FinanceCommand, RentalCommand, RentalIntent } from '../../backend/src/rentals/service.ts'
import type { FinanceAccount } from '../finance'
import type { RentalQuote } from '../listingDetails'
import type { Rental } from '../rentalLifecycle'
import type { Dispute, Evidence } from '../trustModel'
import { requestForSubject } from '../auth/cognito'
import { ApiError } from '../auth/apiClient'
import { prepareJpeg, uploadImage } from '../marketplace/upload'

type Path = `/${string}`
export type { FinanceCommand, RentalCommand }
export type Activity = { rentals: Rental[]; cases: Dispute[]; account: FinanceAccount; today: string }
type ReviewQueue = Pick<Activity, 'rentals' | 'cases'>
const post = (data: object, key?: string): RequestInit => ({
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) }, body: JSON.stringify(data),
})
export const message = (error: unknown) => error instanceof Error ? error.message : 'The rental service is unavailable. Try again.'

export function rentalApi(subject: string) {
  const authenticatedRequest = requestForSubject(subject)
  const pending = new Map<string, { key: string; expires: number }>()
  const uploads = new WeakMap<Evidence, Map<string, { key: string; expires: number }>>()
  const attempts = new Map<string, Promise<Acknowledgement>>()
  async function mutation(path: Path, data: object) {
    const signature = JSON.stringify([path, data])
    for (const [entry, attempt] of pending) if (attempt.expires <= Date.now()) pending.delete(entry)
    const active = attempts.get(signature)
    if (active) return active
    const key = pending.get(signature)?.key ?? crypto.randomUUID()
    pending.set(signature, { key, expires: Date.now() + 30 * 60_000 })
    const request = (async () => {
      try {
        const result = await authenticatedRequest(path, post(data, key)) as Acknowledgement
        pending.delete(signature)
        return result
      } catch (error) {
        if (error instanceof ApiError && error.status < 500) pending.delete(signature)
        throw error
      } finally { attempts.delete(signature) }
    })()
    attempts.set(signature, request)
    return request
  }
  async function photos(id: string, slot: 'before' | 'after' | 'dispute', items: Evidence[]) {
    return Promise.all(items.map(async item => {
      const scope = `${id}:${slot}`
      let cached = uploads.get(item)
      if (!cached) { cached = new Map(); uploads.set(item, cached) }
      let upload = cached.get(scope)
      if (!upload || upload.expires <= Date.now()) {
        const key = await uploadImage(authenticatedRequest, slot, await prepareJpeg(item.src), `/rentals/${id}/uploads`)
        upload = { key, expires: Date.now() + 25 * 60_000 }
        cached.set(scope, upload)
      }
      return { ...item, src: upload.key }
    }))
  }
  return {
    own: (signal?: AbortSignal) => authenticatedRequest('/rentals', { signal }) as Promise<Activity>,
    disputes: (signal?: AbortSignal) => authenticatedRequest('/rental-admin/disputes', { signal }) as Promise<ReviewQueue>,
    quote: (input: RentalIntent) => authenticatedRequest('/rentals/quote', post(input)) as Promise<{ quote: RentalQuote }>,
    create: (input: RentalIntent) => mutation('/rentals', input),
    async command(id: string, command: RentalCommand) {
      const path = `/rentals/${encodeURIComponent(id)}/commands` as const
      switch (command.kind) {
        case 'pay': return mutation(path, { kind: 'pay', method: command.method, scenario: command.success ? 'approve' : 'decline' })
        case 'condition.before': return mutation(path, { ...command, report: { ...command.report, photos: await photos(id, 'before', command.report.photos) } })
        case 'inspect': {
          const report = command.report
          if (!report) throw new Error('Complete the return inspection checklist.')
          return mutation(path, { ...command, report: { ...report, photos: await photos(id, 'after', report.photos) } })
        }
        case 'fileCase': {
          const { category, description, evidence } = command.input
          return mutation(path, { kind: command.kind, category, description, evidence: await photos(id, 'dispute', evidence) })
        }
        default: return mutation(path, command)
      }
    },
    finance: (command: FinanceCommand) => mutation('/rental-finance/commands', command),
    invoice: (id: string, ref: string) => authenticatedRequest(`/rentals/${encodeURIComponent(id)}/invoices/${encodeURIComponent(ref)}`) as Promise<{ invoice: Rental['payments'][number] }>,
  }
}

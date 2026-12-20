import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { createHash } from 'node:crypto'
import { adminDefaults, adminSections, restrictionKey, settingsKey, type AdminCommand, type AdminSettings, type Verification } from '../domain/admin.ts'
import { addDays, businessDay } from '../domain/listingDetails.ts'
import { disputeStatuses } from '../domain/trustModel.ts'
import type { ListingRecord, ProfileRecord } from '../marketplace/model.ts'
import { fields, id, invalid } from '../marketplace/validation.ts'
import { requirePrincipal, requireRole, type Principal } from '../middleware/authorization.ts'
import { corsHeaders } from '../middleware/cors.ts'
import type { Row as Versioned } from '../realtime/store.ts'
import { body, choose, required } from '../rentals/input.ts'
import type { RentalService } from '../rentals/service.ts'
import { redact } from '../ai/bedrock.ts'
import { readConfig } from '../config/environment.ts'
import { errorResponse, HttpError, json } from '../utils/http.ts'
import { logRequest } from '../utils/logging.ts'
import { createAnalytics } from './analytics.ts'
import { createAdminRecords, type Audit, type ListingReport } from './records.ts'
import { conflict, type AdminStore, type Transaction } from './store.ts'

type Event = APIGatewayProxyEventV2WithJWTAuthorizer
type HandlerDependencies = { store: AdminStore; rentals: RentalService; reviewChat(id: string, actor: string): Promise<unknown>;
  reviewPost(command: Extract<AdminCommand, { kind: 'post.moderate' }>, actor: string, reason: string, correlation: string): Promise<unknown>;
  readEvidence?: (key: string) => Promise<string>; clock?: () => Date; env?: NodeJS.ProcessEnv }
const unavailable = () => new HttpError(404, 'ADMIN_RECORD_UNAVAILABLE', 'The record is unavailable.')
const forbidden = () => new HttpError(403, 'ADMIN_FORBIDDEN', 'This action requires an independent authorized administrator.')
const bool = (value: unknown) => typeof value === 'boolean' ? value : invalid('Expected a boolean.')
const compact = (value: unknown, label: string) => redact(required(value, label, 600)).trim()
const digest = (input: string) => createHash('sha256').update(input).digest('hex')
const verificationKey = (subject: string) => ({ pk: 'VERIFICATION', sk: `RECORD#${subject}` })
const reportKey = (record: string) => ({ pk: 'LISTING-REPORTS', sk: `REPORT#${record}` })
type VerificationRow = Versioned & Verification

export function csvCell(value: string | number) {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  const visible = value.replace(/[\u0000-\u001f\u007f]/g, ' ')
  return '"' + (/^\s*[=+\-@]/u.test(visible) ? "'" + visible : visible).replaceAll('"', '""') + '"'
}
const csv = (rows: (string | number)[][]) => rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
const date = (input: string) => /^\d{4}-\d{2}-\d{2}$/.test(input) && Number.isFinite(Date.parse(input)) && new Date(input).toISOString().slice(0, 10) === input
export function period(query: Record<string, string | undefined>, now: Date) {
  const today = businessDay(now)
  const from = query.from ?? addDays(today, -29)
  const to = query.to ?? today
  const bucket = query.bucket === undefined ? 'day' : choose(query.bucket, ['day', 'week', 'month'], 'grouping')
  if (!date(from) || !date(to) || from > to || to > today || from < addDays(today, -365)) return invalid('Choose dates within the last 366 days.')
  return { from, to, bucket }
}

function command(input: unknown): AdminCommand {
  const data = fields(input, ['kind', 'id', 'suspended', 'enabled', 'decision', 'status', 'rentalId', 'owner', 'action', 'plan'])
  const kind = data.kind
  const target = id(data.id)
  switch (kind) {
    case 'user.status': return { kind, id: target, suspended: bool(data.suspended) }
    case 'listing.remove': case 'listing.resolve': case 'chat.review': return { kind, id: target }
    case 'post.moderate': return { kind, id: target, decision: choose(data.decision, ['Hidden', 'Dismissed', 'Restored', 'Upheld', 'analysis'], 'decision') }
    case 'dispute.review': return { kind, id: target, rentalId: id(data.rentalId), status: choose(data.status, disputeStatuses, 'case status') }
    case 'verification.review': return { kind, id: target, status: choose(data.status, ['Approved', 'Declined'], 'verification status') }
    case 'config.update': return { kind, id: choose(target, ['registrationOpen', 'rentalsOpen', 'remindersEnabled'], 'setting'), enabled: bool(data.enabled) }
    case 'membership.update': return { kind, id: target, plan: choose(data.plan, ['reader', 'lender'], 'plan'), action: choose(data.action, ['renew', 'cancel', 'resume'], 'action') }
    case 'payout.complete': return { kind, id: target, owner: id(data.owner) }
    default: return invalid('Unknown administrative action.')
  }
}

export function createAdminHandler({ store, rentals, reviewChat, reviewPost, readEvidence, clock = () => new Date(), env = process.env }: HandlerDependencies) {
  const dashboard = createAdminRecords(store, clock, readEvidence)
  const analytics = createAnalytics(store, clock)

  function audit(actor: string, key: string, action: string, target: string, reason: string, outcome: string, requestId: string, at: string): Audit {
    return { pk: 'ADMIN-AUDIT', sk: `EVENT#${at}#${actor}#${key}#${outcome}`, version: 1, id: `${key}-${outcome}`,
      actor, action, target, reason, at, outcome, correlation: requestId }
  }

  async function applyLocal(actor: string, cmd: AdminCommand, at: string): Promise<Transaction | undefined> {
    switch (cmd.kind) {
      case 'user.status': {
        if (actor === cmd.id) throw forbidden()
        if (!await store.get<ProfileRecord>('users', { id: cmd.id })) throw unavailable()
        const key = restrictionKey(cmd.id)
        const old = await store.records.get<Versioned & { restricted: boolean }>(key)
        return [(old?.restricted ?? false) === cmd.suspended ? store.records.check(key, old?.version ?? 0)
          : store.records.put({ ...key, restricted: cmd.suspended, version: (old?.version ?? 0) + 1 })]
      }
      case 'listing.remove': {
        const item = await store.get<ListingRecord>('listings', { id: cmd.id })
        if (!item) throw unavailable()
        if (item.ownerId === actor) throw forbidden()
        return [{ Update: { TableName: store.tables.listings, Key: { id: cmd.id },
          ConditionExpression: '#v = :before', UpdateExpression: 'SET #v = :after, moderated = :yes, updatedAt = :at REMOVE marketAvailability, marketCategory',
          ExpressionAttributeNames: { '#v': 'version' }, ExpressionAttributeValues: { ':before': item.version,
            ':after': item.version + 1, ':yes': true, ':at': at } } }]
      }
      case 'listing.resolve': {
        const item = await store.records.get<ListingReport>(reportKey(cmd.id))
        if (!item) throw unavailable()
        if (item.subject === actor) throw forbidden()
        if (item.resolvedAt) throw conflict()
        return [store.records.put({ ...item, version: item.version + 1, resolvedAt: at })]
      }
      case 'verification.review': {
        const item = await store.records.get<VerificationRow>(verificationKey(cmd.id))
        if (!item) throw unavailable()
        if (item.subject === actor) throw forbidden()
        if (item.status !== 'Pending') throw conflict()
        return [store.records.put({ ...item, status: cmd.status, reviewedAt: at, version: item.version + 1 })]
      }
      case 'config.update': {
        const old = await store.records.get<Versioned & { settings: AdminSettings }>(settingsKey)
        return [store.records.put({ ...settingsKey, version: (old?.version ?? 0) + 1, settings: { ...(old?.settings ?? adminDefaults), [cmd.id]: cmd.enabled } })]
      }
      default: return undefined
    }
  }

  async function applyExternal(principal: Principal, cmd: AdminCommand, reason: string, key: string) {
    switch (cmd.kind) {
      case 'post.moderate': return reviewPost(cmd, principal.sub, reason, key)
      case 'chat.review': return reviewChat(cmd.id, principal.sub)
      case 'dispute.review': return rentals.command(principal, key, cmd.rentalId!, { kind: 'case', id: cmd.id, status: cmd.status, note: reason }, async () => [])
      case 'payout.complete': return rentals.finance(principal, key, { kind: 'completePayout', id: cmd.id, owner: cmd.owner, reason })
      case 'membership.update': return rentals.finance(principal, key, { kind: 'adminPlan', owner: cmd.id, plan: cmd.plan, action: cmd.action, reason })
      default: throw unavailable()
    }
  }

  async function execute(principal: Principal, event: Event) {
    const data = fields(body(event), ['command', 'confirmed', 'reason', 'operationId'])
    if (data.confirmed !== true) return invalid('Confirm the administrative action.')
    const reason = compact(data.reason, 'reason')
    if (reason.length < 8) return invalid('Enter at least eight characters explaining the decision.')
    const key = id(data.operationId)
    if (!/^[a-f0-9-]{36}$/i.test(key)) return invalid('Supply a unique operation UUID.')
    const cmd = command(data.command)
    const entry = { pk: `ADMIN-OP#${principal.sub}`, sk: key }
    const fingerprint = digest(JSON.stringify([cmd, reason]))
    const at = clock().toISOString()
    const correlation = event.requestContext.requestId || key
    const existing = await store.records.get<Versioned & { fingerprint: string; done: boolean; result?: unknown }>(entry)
    if (existing && existing.fingerprint !== fingerprint) throw conflict()
    if (existing?.done) return { auditId: `${key}-Applied`, result: existing.result }
    const applied = audit(principal.sub, key, cmd.kind, cmd.id, reason, 'Applied', correlation, at)
    const local = await applyLocal(principal.sub, cmd, at)
    if (local) {
      await store.commit([...local, store.records.put(applied), store.records.put({ ...entry, fingerprint, done: true, version: 1 })])
      return { auditId: applied.id }
    }
    if (!existing) {
      await store.commit([store.records.put(audit(principal.sub, key, cmd.kind, cmd.id, reason, 'Started', correlation, at)),
        store.records.put({ ...entry, fingerprint, done: false, version: 1 })])
    }
    try {
      const result = await applyExternal(principal, cmd, reason, key)
      await store.commit([store.records.put(applied), store.records.put({ ...entry, fingerprint, done: true, result, version: 2 })])
      return { auditId: applied.id, result }
    } catch (error) {
      const current = await store.records.get<Versioned & { done: boolean; result?: unknown }>(entry)
      if (current?.done) return { auditId: applied.id, result: current.result }
      const failed = audit(principal.sub, key, cmd.kind, cmd.id, reason, 'Failed', correlation, clock().toISOString())
      await store.records.insert(failed)
      throw error
    }
  }

  async function citizen(event: Event, actor: string) {
    const route = event.routeKey
    if (route === 'POST /listings/{id}/reports') {
      const target = id(event.pathParameters?.id)
      const reason = compact(fields(body(event), ['reason']).reason, 'reason')
      const listing = await store.get<ListingRecord>('listings', { id: target })
      if (!listing || listing.moderated || listing.ownerId === actor) throw unavailable()
      const ref = digest(JSON.stringify([target, actor])).slice(0, 40)
      const at = clock().toISOString()
      await store.records.insert({ ...reportKey(ref), version: 1, id: ref, target, subject: actor, reason, at } satisfies ListingReport)
      return { id: ref }
    }
    if (route === 'POST /me/verification') fields(body(event), [])
    const key = verificationKey(actor)
    const previous = await store.records.get<VerificationRow>(key)
    if (route === 'GET /me/verification' || previous && previous.status !== 'Declined') {
      return { verification: previous ? { id: previous.id, at: previous.at, status: previous.status, reviewedAt: previous.reviewedAt } : null }
    }
    if (!(await store.get<ProfileRecord>('users', { id: actor }))?.profile) throw forbidden()
    const record = { ...key, version: (previous?.version ?? 0) + 1, id: actor, subject: actor, status: 'Pending', at: clock().toISOString() } satisfies VerificationRow
    await store.commit([store.records.put(record)])
    return { verification: { id: record.id, at: record.at, status: record.status } }
  }

  return async (event: Event) => {
    const requestId = event?.requestContext?.requestId
    const route = event?.routeKey ?? 'unknown'
    let headers: Record<string, string> = { vary: 'Origin' }
    try {
      if (event?.version !== '2.0' || !event.headers || !route.startsWith(`${event.requestContext?.http?.method} `)) return invalid('Invalid request.')
      headers = corsHeaders(event.headers.origin, readConfig(env).allowedOrigins)
      const principal = requirePrincipal(event, { issuer: env.COGNITO_ISSUER!, clientId: env.COGNITO_CLIENT_ID! })
      if (!route.includes(' /admin/')) {
        if (!['GET /me/verification', 'POST /me/verification', 'POST /listings/{id}/reports'].includes(route)) throw unavailable()
        return json(200, await citizen(event, principal.sub), headers)
      }
      requireRole(principal, 'admin')
      const query = event.queryStringParameters ?? {}
      if (route === 'POST /admin/commands') return json(200, await execute(principal, event), headers)
      if (route === 'GET /admin/analytics') {
        const { from, to, bucket } = period(query, clock())
        return json(200, await analytics.overview(from, to, bucket), headers)
      }
      if (route === 'GET /admin/records') {
        const range = query.from && query.to ? period(query, clock()) : undefined
        return json(200, await dashboard.list(choose(query.section, adminSections, 'section'), query.cursor, 50, range?.from, range?.to), headers)
      }
      if (route === 'GET /admin/exports/{kind}') {
        const { from, to, bucket } = period(query, clock())
        const kind = choose(event.pathParameters?.kind, ['analytics', 'rentals', 'reconciliation', 'moderation'], 'export')
        const at = clock().toISOString()
        const correlation = requestId ?? new Date().toISOString()
        const key = digest(correlation).slice(0, 32)
        let rows: (number | string)[][]
        let next: string | undefined
        if (kind === 'analytics' || kind === 'reconciliation') {
          const snapshot = await analytics.overview(from, to, bucket)
          const allowed = kind === 'analytics' ? () => true
            : (name: string) => /^(gross|collected|deposit|refund|borrowerFees|commissions|discounts|rentalRevenue|subscriptionRevenue|lenderEarnings|payouts)/.test(name)
          rows = [['period', 'metric', 'value', 'sandbox', 'coverage']]
          const coverage = snapshot.complete ? 'initial sweep complete' : 'initial sweep pending'
          for (const entry of snapshot.series) {
            for (const [name, value] of Object.entries(entry.values)) if (allowed(name)) rows.push([entry.day, name, value, 'true', coverage])
            if (kind === 'reconciliation' && (snapshot.complete || entry.values.rentalRevenue !== undefined || entry.values.subscriptionRevenue !== undefined))
              rows.push([entry.day, 'platformRevenue', (entry.values.rentalRevenue ?? 0) + (entry.values.subscriptionRevenue ?? 0), 'true', coverage])
          }
          if (kind === 'reconciliation' && snapshot.inventory && snapshot.inventoryAt) {
            for (const key of ['depositsHeld', 'disputedBalances', 'payoutsPending'])
              rows.push([snapshot.inventoryAt, key, snapshot.inventory[key] ?? 0, 'true', 'inventory snapshot'])
          }
        } else {
          const page = await dashboard.list(kind === 'rentals' ? 'rentals' : 'reports', query.cursor, 80, from, to)
          rows = [['reference', 'recorded_at', 'status', 'summary']]
          for (const item of page.items) rows.push([item.id, item.at ?? '', item.status, kind === 'moderation' ? item.name : item.value])
          next = page.cursor
        }
        if (rows.length > 10001) return invalid('Use a shorter date range to keep the export within 10,000 rows.')
        await store.records.insert(audit(principal.sub, key, `export.${kind}`, `${from}/${to}`, 'Requested administrative export', 'Exported', correlation, at))
        return { statusCode: 200, body: csv(rows), headers: { ...headers, 'cache-control': 'no-store', 'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="bookmate-${kind}.csv"`, 'access-control-expose-headers': 'x-next-cursor', ...(next ? { 'x-next-cursor': next } : {}) } }
      }
      throw unavailable()
    } catch (error) {
      const result = errorResponse(error, requestId, headers)
      logRequest(requestId, route, result.statusCode)
      return result
    }
  }
}

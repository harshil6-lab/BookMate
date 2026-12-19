import type { APIGatewayProxyEventV2 } from 'aws-lambda'
import { conditionChecks, disputeCategories, disputeStatuses, observations, type Checklist, type ConditionInput } from '../domain/trustModel.ts'
import { fields, id, invalid, number, text } from '../marketplace/validation.ts'
import type { FinanceCommand, RentalCommand, RentalIntent } from './service.ts'

export function body(event: APIGatewayProxyEventV2) {
  if (!event.body || event.isBase64Encoded || Buffer.byteLength(event.body) > 24_000) return invalid('Send a JSON object under 24 KB.')
  try { return JSON.parse(event.body) as unknown }
  catch { return invalid('Send valid JSON.') }
}
export function choose<const T extends string>(value: unknown, choices: readonly T[], field: string): T {
  return choices.find(choice => choice === value) ?? invalid(`Choose a valid ${field}.`)
}
export const required = (value: unknown, field: string, length = 600) => text(value, field, length, true)!
const date = (value: unknown) => {
  const day = required(value, 'date', 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) return invalid('Choose a valid calendar date.')
  return day
}
const flag = (value: unknown) => typeof value === 'boolean' ? value : invalid('Expected a boolean.')
function evidence(input: unknown) {
  if (!Array.isArray(input) || input.length > 3) return invalid('Attach up to three uploaded photos.')
  const items = input.map(value => {
    const data = fields(value, ['src', 'name'])
    return { src: required(data.src, 'upload key', 300), name: required(data.name, 'photo name', 150) }
  })
  if (new Set(items.map(item => item.src)).size !== items.length) return invalid('Attach each photograph once.')
  return items
}
function checklist(input: unknown): ConditionInput {
  const data = fields(input, ['checklist', 'notes', 'photos'])
  const entries = fields(data.checklist, conditionChecks)
  return {
    checklist: Object.fromEntries(conditionChecks.map(key => [key, choose(entries[key], observations, 'condition observation')])) as Checklist,
    notes: required(data.notes, 'condition notes'),
    photos: evidence(data.photos),
  }
}
export function rentalIntent(input: unknown): RentalIntent {
  const data = fields(input, ['listingId', 'start', 'end', 'method'])
  return { listingId: id(data.listingId), start: date(data.start), end: date(data.end), method: choose(data.method, ['Pickup', 'Delivery'], 'handover method') }
}
export function idempotencyKey(value: unknown) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(value)) return invalid('Provide a valid Idempotency-Key header.')
  return value
}
const rentalFields = {
  accept: [], reject: ['reason'], checkout: [], discount: ['apply'], pay: ['method', 'scenario'], schedule: ['day', 'time', 'place'],
  issueOtp: [], verify: ['code'], 'condition.before': ['report'], extend: ['end'], decideExtension: ['yes'], return: [],
  inspect: ['note', 'damage', 'report'], confirmReturn: [], refund: [], settle: [], cancel: ['reason'], review: ['rating', 'text'],
  fileCase: ['category', 'description', 'evidence'], case: ['id', 'status', 'note'],
} as const
export function parseCommand(input: unknown, rentalId: string): RentalCommand {
  const data = fields(input, ['kind', ...Object.values(rentalFields).flat()])
  const kind = choose(data.kind, Object.keys(rentalFields) as (keyof typeof rentalFields)[], 'rental action')
  fields(data, ['kind', ...rentalFields[kind]])
  switch (kind) {
    case 'accept': case 'checkout': case 'issueOtp': case 'return': case 'confirmReturn': case 'refund': case 'settle': return { kind }
    case 'reject': case 'cancel': return { kind, reason: required(data.reason, 'reason') }
    case 'discount': return { kind, apply: flag(data.apply) }
    case 'pay': return {
      kind, method: choose(data.method, ['UPI', 'Card', 'Net banking'], 'sandbox method'),
      success: choose(data.scenario ?? 'approve', ['approve', 'decline'], 'sandbox scenario') === 'approve',
    }
    case 'schedule': return { kind, day: date(data.day), time: required(data.time, 'time', 5), place: required(data.place, 'pickup place') }
    case 'verify': {
      const code = required(data.code, 'handover code', 6)
      if (!/^\d{6}$/.test(code)) return invalid('Enter a six-digit code.')
      return { kind, code }
    }
    case 'condition.before': return { kind, report: checklist(data.report) }
    case 'extend': return { kind, end: date(data.end) }
    case 'decideExtension': return { kind, yes: flag(data.yes) }
    case 'inspect': return { kind, note: required(data.note, 'inspection note'), damage: number(data.damage, 'deduction in paise', 0, Number.MAX_SAFE_INTEGER), report: checklist(data.report) }
    case 'review': return { kind, rating: number(data.rating, 'rating', 1, 5), text: required(data.text, 'review text') }
    case 'fileCase': return { kind, input: {
      rentalId, category: choose(data.category, disputeCategories, 'dispute category'),
      description: required(data.description, 'description', 1400), evidence: evidence(data.evidence),
    } }
    case 'case': return { kind, id: id(data.id), status: choose(data.status, disputeStatuses, 'dispute status'), note: required(data.note, 'review note', 1400) }
  }
}
export function financeCommand(input: unknown): FinanceCommand {
  const data = fields(input, ['kind', 'plan', 'action', 'owner', 'id', 'listingId'])
  const kind = choose(data.kind, ['plan', 'payout', 'completePayout', 'promote'], 'finance action')
  switch (kind) {
    case 'plan':
      fields(data, ['kind', 'plan', 'action'])
      return { kind, plan: choose(data.plan, ['reader', 'lender'], 'membership'), action: choose(data.action, ['upgrade', 'renew', 'cancel', 'resume'], 'membership action') }
    case 'payout':
      fields(data, ['kind'])
      return { kind }
    case 'completePayout':
      fields(data, ['kind', 'owner', 'id'])
      return { kind, owner: id(data.owner), id: id(data.id) }
    case 'promote':
      fields(data, ['kind', 'listingId'])
      return { kind, listingId: id(data.listingId) }
  }
}

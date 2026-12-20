import { isbn } from '../marketplace/validation.ts'
import { bookCategories } from '../marketplace/model.ts'
import { badOutput, redact } from './bedrock.ts'
import { damageTypes, metadataKeys, moderationCategories, type Filters, type Finding, type Metadata, type Moderation } from './contracts.ts'

export function object(value: unknown, allowed: readonly string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key))) throw badOutput()
  return value as Record<string, unknown>
}
function choice<const T extends string>(value: unknown, options: readonly T[]) {
  const selected = options.find(item => value === item)
  if (!selected) throw badOutput()
  return selected
}
export const filterKeys = ['query', 'category', 'author', 'language', 'level', 'city', 'budgetPaise', 'perDay', 'days', 'start', 'lowMarks', 'compare', 'lowest'] as const
export function date(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}
export function modelFilters(value: unknown): Filters {
  const filtered = object(value, filterKeys)
  for (const key of ['query', 'author', 'language', 'city']) {
    const entry = filtered[key]
    if (entry !== undefined && (typeof entry !== 'string' || entry.length > 120 || /[<>]/.test(entry))) throw badOutput()
  }
  for (const key of ['compare', 'lowMarks', 'lowest', 'perDay']) if (filtered[key] !== undefined && typeof filtered[key] !== 'boolean') throw badOutput()
  if (filtered.category !== undefined) choice(filtered.category, bookCategories)
  if (filtered.level !== undefined) choice(filtered.level, ['beginner', 'intermediate', 'advanced'])
  if (filtered.start !== undefined && !date(filtered.start)) throw badOutput()
  if (filtered.days !== undefined && (!Number.isInteger(filtered.days) || Number(filtered.days) < 1 || Number(filtered.days) > 60)) throw badOutput()
  if (filtered.budgetPaise !== undefined && (!Number.isInteger(filtered.budgetPaise) || Number(filtered.budgetPaise) < 0 || Number(filtered.budgetPaise) > 10_000_000)) throw badOutput()
  return filtered as Filters
}
export function recommendationReasons(value: unknown, ids: ReadonlySet<string>) {
  const result = object(value, ['choices'])
  if (!Array.isArray(result.choices) || result.choices.length > ids.size) throw badOutput()
  const found = new Map<string, string>()
  for (const choiceValue of result.choices) {
    const item = object(choiceValue, ['id', 'reason'])
    if (typeof item.id !== 'string' || !ids.has(item.id) || found.has(item.id)) throw badOutput()
    found.set(item.id, choice(item.reason, ['interests', 'similar', 'budget', 'nearby', 'available']))
  }
  return Object.fromEntries(found)
}
export function listingMetadata(value: unknown): Metadata {
  const data = object(value, metadataKeys)
  return Object.fromEntries(metadataKeys.map(key => {
    if (data[key] == null) return [key, { value: null, confidence: 'unknown' }]
    const entry = object(data[key], ['value', 'confidence'])
    const confidence = choice(entry.confidence, ['low', 'medium', 'high', 'unknown'])
    if (entry.value === null || confidence === 'unknown') return [key, { value: null, confidence: 'unknown' }]
    if (typeof entry.value !== 'string' || entry.value.length > (key === 'description' ? 800 : 180) || /[<>]/.test(entry.value)) throw badOutput()
    let value = entry.value.trim()
    if (key === 'isbn') {
      try { value = isbn(value) ?? '' } catch { value = '' }
    } else value = redact(value)
    return [key, value && value !== '[email removed]' && value !== '[phone removed]' ? { value, confidence } : { value: null, confidence: 'unknown' }]
  })) as Metadata
}
export function conditionFindings(value: unknown, phases: Finding['phase'][]): Finding[] {
  const data = object(value, ['findings'])
  if (!Array.isArray(data.findings) || data.findings.length > 24) throw badOutput()
  const findings = new Map<string, Finding>()
  for (const row of data.findings) {
    const item = object(row, ['phase', 'type', 'visibility', 'image'])
    const phase = choice(item.phase, ['before', 'after'])
    const type = choice(item.type, damageTypes)
    const visibility = choice(item.visibility, ['visible', 'uncertain'])
    if (typeof item.image !== 'number' || !Number.isInteger(item.image) || phases[item.image - 1] !== phase) throw badOutput()
    findings.set(`${type}:${item.image}`, { phase, type, visibility, image: item.image })
  }
  return [...findings.values()]
}
export function moderation(value: unknown): Moderation {
  const item = object(value, ['classification', 'reasons'])
  const classification = choice(item.classification, ['clear', 'review'])
  if (!Array.isArray(item.reasons) || item.reasons.length > 6) throw badOutput()
  const reasons = [...new Set(item.reasons.map(reason => choice(reason, moderationCategories)))]
  if ((classification === 'clear') !== (reasons.length === 0)) throw badOutput()
  return { classification, reasons, advisory: true }
}
export function priceBasis(value: unknown) {
  return choice(object(value, ['basis']).basis, ['local', 'similar', 'observed'])
}

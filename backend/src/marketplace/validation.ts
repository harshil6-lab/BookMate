import { HttpError } from '../utils/http.ts'
import { bookCategories, photoSlots, type BookData, type CopyData, type ImageSlot, type PhotoSlot, type ProfileData, type Query } from './model.ts'

export const invalid = (message: string): never => { throw new HttpError(400, 'INVALID_INPUT', message) }
export function fields(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid('Expected an object.')
  const record = value as Record<string, unknown>
  if (Object.keys(record).some(key => !allowed.includes(key))) invalid('The request contains unsupported fields.')
  return record
}
export function text(value: unknown, field: string, max: number, required = false): string | undefined {
  if (value === undefined || value === null || value === '') {
    if (required) invalid(`${field} is required.`)
    return undefined
  }
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) return invalid(`Enter a valid ${field}.`)
  return value.trim()
}
export function number(value: unknown, field: string, min: number, max: number, integer = true): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || (integer && !Number.isSafeInteger(value)) || value < min || value > max) {
    return invalid(`Enter a valid ${field}.`)
  }
  return value
}
const optionalNumber = (value: unknown, field: string, min: number, max: number, integer = true) =>
  value === undefined || value === null ? undefined : number(value, field, min, max, integer)
function choice<const T extends string>(value: unknown, options: readonly T[], field: string): T {
  const matched = options.find(option => option === value)
  return matched ?? invalid(`Choose a valid ${field}.`)
}
function array<T>(value: unknown, max: number, parse: (value: unknown) => T): T[] {
  if (!Array.isArray(value) || value.length > max) return invalid('The request contains an invalid list.')
  return [...new Set(value.map(parse))]
}
const bool = (value: unknown): boolean | undefined => value === undefined ? undefined : typeof value === 'boolean' ? value : invalid('Expected a boolean.')
export const id = (value: unknown) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value) ? value : invalid('Invalid identifier.')
export const version = (value: unknown) => number(value, 'version', 1, Number.MAX_SAFE_INTEGER - 1)
export const slot = (value: unknown): ImageSlot => choice(value, [...photoSlots, 'avatar'], 'photograph slot')

export function isbn(value: unknown): string | undefined {
  const candidate = text(value, 'ISBN', 24)?.replace(/[-\s]/g, '').toUpperCase()
  if (!candidate) return undefined
  const digits = [...candidate]
  const valid = /^\d{9}[\dX]$/.test(candidate)
    ? digits.reduce((sum, digit, i) => sum + (digit === 'X' ? 10 : Number(digit)) * (10 - i), 0) % 11 === 0
    : /^\d{13}$/.test(candidate) && digits.reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10 === 0
  return valid ? candidate : invalid('Enter a valid ISBN-10 or ISBN-13.')
}

const bookFields = ['title', 'authors', 'category', 'subtitle', 'isbn', 'edition', 'publisher', 'language', 'year', 'pages', 'binding', 'dimensions', 'dimensionsText', 'description']
export function bookData(input: unknown, current?: BookData): BookData {
  const data: Record<string, unknown> = { ...current, ...fields(input, bookFields) }
  const authors = array(data.authors, 10, value => text(value, 'author', 100, true)!)
  if (!authors.length) invalid('At least one author is required.')
  const dim = data.dimensions == null ? undefined : fields(data.dimensions, ['widthCm', 'heightCm', 'depthCm'])
  return {
    title: text(data.title, 'title', 120, true)!, authors, category: choice(data.category, bookCategories, 'category'),
    subtitle: text(data.subtitle, 'subtitle', 120), isbn: isbn(data.isbn), edition: text(data.edition, 'edition', 60),
    publisher: text(data.publisher, 'publisher', 90), language: text(data.language, 'language', 40),
    year: optionalNumber(data.year, 'publication year', 1000, new Date().getUTCFullYear() + 1), pages: optionalNumber(data.pages, 'page count', 1, 20000),
    binding: data.binding == null || data.binding === '' ? undefined : choice(data.binding, ['Paperback', 'Hardcover'], 'binding'),
    dimensions: dim ? { widthCm: number(dim.widthCm, 'width', 1, 100, false), heightCm: number(dim.heightCm, 'height', 1, 100, false), depthCm: number(dim.depthCm, 'depth', .1, 40, false) } : undefined,
    dimensionsText: text(data.dimensionsText, 'dimensions', 65), description: text(data.description, 'description', 1600),
  }
}

const copyFields = ['status', 'condition', 'highlighting', 'handwriting', 'coverDamage', 'missingPages', 'defects', 'conditionNotes', 'pricePaise', 'depositPaise', 'originalValuePaise', 'minDays', 'maxDays', 'city', 'institution', 'pickup', 'blockedDates', 'lateFeePaise', 'extension', 'cancellation', 'handover', 'delivery', 'thickness']
export function copyData(input: unknown, current?: CopyData): CopyData {
  const data = { ...current, ...fields(input, copyFields) }
  const status = choice(data.status, ['draft', 'available', 'unavailable'], 'listing status')
  const minDays = number(data.minDays, 'minimum rental duration', 1, 60)
  const delivery = data.delivery == null ? undefined : fields(data.delivery, ['feePaise', 'area'])
  const date = (value: unknown) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return invalid('Invalid blocked date.')
    const parsed = new Date(`${value}T00:00:00Z`)
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return invalid('Invalid blocked date.')
    return value
  }
  return {
    status, minDays, maxDays: number(data.maxDays, 'maximum rental duration', minDays, 60),
    condition: text(data.condition, 'condition', 40), highlighting: bool(data.highlighting), handwriting: bool(data.handwriting),
    coverDamage: bool(data.coverDamage), missingPages: bool(data.missingPages), defects: text(data.defects, 'defects', 400), conditionNotes: text(data.conditionNotes, 'condition notes', 1200),
    pricePaise: number(data.pricePaise, 'price in paise', 0, 500000), depositPaise: number(data.depositPaise, 'deposit in paise', 0, 10000000),
    originalValuePaise: optionalNumber(data.originalValuePaise, 'original value in paise', 0, 10000000),
    city: text(data.city, 'city', 70, status !== 'draft') ?? '', institution: text(data.institution, 'institution', 100),
    pickup: text(data.pickup, 'pickup location', 120, status !== 'draft') ?? '', blockedDates: array(data.blockedDates ?? [], 120, date),
    lateFeePaise: number(data.lateFeePaise ?? 0, 'late fee in paise', 0, 10000000), extension: text(data.extension, 'extension policy', 200),
    cancellation: text(data.cancellation, 'cancellation policy', 200), handover: text(data.handover, 'handover preference', 140),
    delivery: delivery ? { feePaise: number(delivery.feePaise, 'delivery fee in paise', 0, 10000000), area: text(delivery.area, 'delivery area', 100, true)! } : undefined,
    thickness: optionalNumber(data.thickness, 'model thickness', .65, 1.5, false),
  }
}

export function profileData(input: unknown, current?: ProfileData | null): ProfileData {
  const record = { ...current, ...fields(input, ['name', 'city', 'institution', 'interests', 'categories']) }
  return {
    name: text(record.name, 'name', 80, true)!, city: text(record.city, 'city', 70, true)!,
    institution: text(record.institution, 'institution', 100), interests: text(record.interests, 'reading interests', 160),
    categories: array(record.categories ?? [], bookCategories.length, value => choice(value, bookCategories, 'category')),
  }
}

export function uploads(input: unknown): Partial<Record<PhotoSlot, string | null>> {
  return Object.fromEntries(Object.entries(fields(input, photoSlots)).map(([key, value]) =>
    [key, value === null ? null : text(value, 'upload key', 180, true)!]))
}

export function pageQuery(input: Record<string, string | undefined> = {}, mode: 'books' | 'market' | 'private'): Query {
  fields(input, ['limit', 'cursor', ...(mode === 'books' ? ['isbn'] : mode === 'market' ? ['status', 'category', 'city', 'priceMax'] : []), 'order'])
  const queryNumber = (value: string) => /^\d+$/.test(value) ? Number(value) : NaN
  return {
    limit: input.limit === undefined ? 20 : number(queryNumber(input.limit), 'page limit', 1, 50),
    cursor: text(input.cursor, 'pagination cursor', 1200), category: input.category ? choice(input.category, bookCategories, 'category') : undefined,
    isbn: isbn(input.isbn), city: text(input.city, 'city', 70), priceMax: input.priceMax === undefined ? undefined : number(queryNumber(input.priceMax), 'maximum price in paise', 0, 500000),
    order: choice(input.order ?? 'newest', ['newest', 'oldest'], 'sort order'),
    status: input.status === undefined ? undefined : choice(input.status, ['published', 'available', 'reserved', 'rented'], 'availability'),
  }
}

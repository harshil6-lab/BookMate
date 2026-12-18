import type { ReaderProfile } from './authService'
import { catalog, categories, defaultFilters, type Book, type ListingDraft } from './catalog'
import { bookFacts, type InspectionMedia } from './listingDetails'

export const photoSlots = [['front', 'Front cover'], ['back', 'Back cover'], ['spine', 'Spine'], ['edges', 'Page edges'], ['condition', 'Condition detail']] as const
export type PhotoSlot = typeof photoSlots[number][0]
export type UploadedPhoto = { src: string; name: string }
export type WizardDraft = {
  title: string; subtitle: string; author: string; isbn: string; publisher: string; edition: string; year: string; language: string; category: string; description: string; pages: string; binding: NonNullable<Book['binding']> | ''; dimensions: string
  grade: string; highlighting: boolean; handwriting: boolean; coverDamage: boolean; missingPages: boolean; other: string; conditionNotes: string
  photos: Partial<Record<PhotoSlot, UploadedPhoto>>; thickness: number
  value: string; rate: string; deposit: string; min: string; max: string; late: string; free: boolean; extension: string; cancellation: string
  blocked: string[]; city: string; campus: string; pickup: string; handover: string; delivery: boolean; deliveryFee: string; deliveryArea: string
}
export type BookSuggestion = Pick<WizardDraft, 'title' | 'author' | 'isbn' | 'subtitle' | 'publisher' | 'edition' | 'year' | 'language' | 'category' | 'description' | 'pages' | 'binding'>

export interface ListingImageService { upload(file: File): Promise<UploadedPhoto> }
export interface BookMetadataService { search(query: string): Promise<BookSuggestion[]> }
export interface CoverExtractionService { extract(photo: UploadedPhoto, hint: string): Promise<BookSuggestion | null> }

const delay = () => new Promise(resolve => window.setTimeout(resolve, 240))
export const metadataService: BookMetadataService = {
  async search(query) {
    await delay()
    const books = catalog.search({ text: query, filters: defaultFilters, sort: 'relevance', origin: '' })
    const distinct = new Set<string>()
    return books.filter(book => !distinct.has(book.workId) && distinct.add(book.workId)).slice(0, 5).map(book => {
      const facts = Object.fromEntries(bookFacts(book))
      const get = (key: string) => facts[key] === 'Not provided' ? '' : facts[key] ?? ''
      return { title: book.title, author: book.author, isbn: book.isbn || book.metadata?.isbn10 || '', subtitle: book.metadata?.subtitle ?? '', publisher: get('Publisher'), year: get('Publication year'), pages: get('Pages'), edition: get('Edition'), language: get('Language'), category: book.category, description: book.note, binding: book.binding ?? '' }
    })
  },
}
export const coverExtraction: CoverExtractionService = {
  async extract(photo, hint) {
    // Mock only: infer candidates from a filename or user hint; never claim to OCR pixels.
    const query = hint.trim() || photo.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\b(front|cover|final)\b/gi, '').trim()
    if (!query) { await delay(); return null }
    return (await metadataService.search(query))[0] ?? null
  },
}
export const imageService: ListingImageService = {
  async upload(file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw new Error('Choose a JPG, PNG or WebP under 8 MB.')
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      const scale = Math.min(1, 1000 / Math.max(image.naturalWidth, image.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      const context = canvas.getContext('2d')
      if (!context) throw new Error('This browser cannot prepare image previews.')
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      return { src: canvas.toDataURL('image/webp', 0.8), name: file.name }
    } finally { URL.revokeObjectURL(url) }
  },
}

export function newDraft(profile: ReaderProfile): WizardDraft {
  return { title: '', subtitle: '', author: '', isbn: '', publisher: '', edition: '', year: '', language: '', category: '', description: '', pages: '', binding: '', dimensions: '',
    grade: '', highlighting: false, handwriting: false, coverDamage: false, missingPages: false, other: '', conditionNotes: '', photos: {}, thickness: 1,
    value: '', rate: '', deposit: '0', min: '1', max: '14', late: '0', free: false, extension: 'By request before the return date', cancellation: 'Free cancellation before handover',
    blocked: [], city: profile.city, campus: profile.institution, pickup: '', handover: 'Meet at a public pickup point', delivery: false, deliveryFee: '0', deliveryArea: '' }
}
export const draftKey = (email: string) => `bookloop:list-wizard:v1:${email.toLowerCase()}`
export function loadDraft(email: string, profile: ReaderProfile) {
  try {
    const raw = localStorage.getItem(draftKey(email))
    if (raw) {
      const saved = JSON.parse(raw) as { draft?: Partial<WizardDraft>; step?: number }
      if (saved.draft) return { draft: { ...newDraft(profile), ...saved.draft }, step: Math.max(0, Math.min(6, Number.isInteger(saved.step) ? saved.step! : 0)), resumed: true }
    }
  } catch { /* use a fresh draft if storage is inaccessible */ }
  return { draft: newDraft(profile), step: 0, resumed: false }
}

export function buildListing(d: WizardDraft, profile: ReaderProfile, id: string): ListingDraft {
  const isbn = d.isbn.trim().replace(/[-\s]/g, '').toUpperCase()
  const category = categories.slice(1).find(value => value === d.category)
  const media: InspectionMedia = { thickness: d.thickness, photos: [] }
  for (const [slot, label] of photoSlots) {
    const photo = d.photos[slot]
    if (!photo) continue
    if (slot !== 'condition') media[slot] = photo.src
    media.photos?.push({ src: photo.src, label })
  }
  return { id, title: d.title.trim() || 'Your book', author: d.author.trim() || 'Author not entered', isbn: isbn.length === 13 ? isbn : '',
    category: category && category !== 'All books' ? category : '', note: d.description.trim(), edition: d.edition.trim(), language: d.language.trim(),
    city: d.city.trim(), university: d.campus.trim(), area: d.pickup.trim(), price: d.free ? 0 : Number(d.rate), condition: d.grade, binding: d.binding || null,
    deposit: Number(d.deposit), minDays: Number(d.min), maxDays: Number(d.max), tint: '#e9e8d9', cover: '#173f35',
    metadata: { subtitle: d.subtitle.trim(), isbn10: isbn.length === 10 ? isbn : '', publisher: d.publisher.trim(), year: d.year, pages: d.pages, dimensions: d.dimensions.trim(), originalValue: d.value === '' ? undefined : Number(d.value) },
    physical: { highlighting: d.highlighting, handwriting: d.handwriting, coverDamage: d.coverDamage, missingPages: d.missingPages, other: d.other.trim(), notes: d.conditionNotes.trim() },
    terms: { lateFee: Number(d.late), extension: d.extension, cancellation: d.cancellation, handover: d.handover, blockedDates: d.blocked, delivery: d.delivery ? { fee: Number(d.deliveryFee), area: d.deliveryArea.trim() } : undefined },
    inspection: media, owner: { name: profile.name, photo: profile.photo || undefined },
  }
}

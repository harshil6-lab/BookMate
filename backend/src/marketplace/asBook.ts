import type { Book } from '../domain/book.ts'
import type { ListingView, PhotoSlot } from './model.ts'

const slotLabels = { front: 'Front cover', back: 'Back cover', spine: 'Spine', edges: 'Page edges', condition: 'Condition detail' } as const
export function asBook(item: ListingView): Book {
  const { book, copy, photos } = item
  return {
    id: item.id, workId: item.bookId, title: book.title, author: book.authors.join(', '), authors: book.authors, note: book.description ?? '',
    isbn: book.isbn?.length === 13 ? book.isbn : '', category: book.category, edition: book.edition ?? 'Not specified',
    language: book.language ?? 'Not specified', binding: book.binding ?? '', dimensions: book.dimensions,
    city: copy.city, university: copy.institution ?? '', area: copy.pickup, condition: copy.condition ?? 'Not specified',
    price: copy.pricePaise / 100, deposit: copy.depositPaise / 100, minDays: copy.minDays, maxDays: copy.maxDays,
    paused: Boolean(item.moderated) || copy.status === 'draft' || copy.status === 'unavailable', listingStatus: copy.status,
    availability: copy.status === 'reserved' || copy.status === 'rented' ? 'On loan' : 'Available',
    owner: { id: item.ownerId, name: item.ownerName ?? 'Reader' },
    cover: '#173f35', tint: '#e9e8d9', coverInk: '#fff8e7', design: 1, distance: Infinity, verified: false, rating: null,
    genre: '', subject: '', keywords: '', popularity: 0, daysAgo: Math.max(0, (Date.now() - Date.parse(item.createdAt)) / 86400000),
    version: item.version, promoted: item.promoted,
    metadata: {
      subtitle: book.subtitle, isbn10: book.isbn?.length === 10 ? book.isbn : undefined, publisher: book.publisher,
      year: book.year?.toString(), pages: book.pages?.toString(),
      dimensions: book.dimensions ? `${book.dimensions.heightCm} × ${book.dimensions.widthCm} × ${book.dimensions.depthCm} cm` : book.dimensionsText,
      originalValue: copy.originalValuePaise === undefined ? undefined : copy.originalValuePaise / 100,
    },
    physical: copy.conditionNotes || copy.defects || copy.highlighting || copy.handwriting || copy.coverDamage || copy.missingPages
      ? { highlighting: !!copy.highlighting, handwriting: !!copy.handwriting, coverDamage: !!copy.coverDamage,
          missingPages: !!copy.missingPages, other: copy.defects ?? '', notes: copy.conditionNotes ?? '' } : undefined,
    terms: { blockedDates: copy.blockedDates, lateFee: copy.lateFeePaise / 100, extension: copy.extension ?? '',
      cancellation: copy.cancellation ?? '', handover: copy.handover ?? '',
      delivery: copy.delivery && { fee: copy.delivery.feePaise / 100, area: copy.delivery.area } },
    inspection: { front: photos.front, back: photos.back, spine: photos.spine, edges: photos.edges, thickness: copy.thickness,
      photos: Object.keys(slotLabels).flatMap(key => {
        const slot = key as PhotoSlot
        return photos[slot] ? [{ src: photos[slot], label: slotLabels[slot] }] : []
      }) },
  }
}

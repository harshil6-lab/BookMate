export const bookCategories = ['Fiction', 'Non-fiction', 'Self-development', 'Literature', 'Academics', 'Programming', 'Competitive Exams', 'Business'] as const
export const photoSlots = ['front', 'back', 'spine', 'edges', 'condition'] as const
export type PhotoSlot = typeof photoSlots[number]
export type ImageSlot = PhotoSlot | 'avatar'
export type ListingStatus = 'draft' | 'available' | 'unavailable' | 'reserved' | 'rented'
export type StatusFilter = 'published' | 'available' | 'reserved' | 'rented'
export type Page<T> = { items: T[]; cursor?: string }
export type Dimensions = { widthCm: number; heightCm: number; depthCm: number }
export type BookData = {
  title: string; authors: string[]; category: typeof bookCategories[number]; subtitle?: string; isbn?: string
  edition?: string; publisher?: string; language?: string; year?: number; pages?: number
  binding?: 'Paperback' | 'Hardcover'; dimensions?: Dimensions; dimensionsText?: string; description?: string
}
export type CopyData = {
  status: ListingStatus; condition?: string
  highlighting?: boolean; handwriting?: boolean; coverDamage?: boolean; missingPages?: boolean; defects?: string; conditionNotes?: string
  pricePaise: number; depositPaise: number; originalValuePaise?: number; minDays: number; maxDays: number
  city: string; institution?: string; pickup: string; blockedDates: string[]
  lateFeePaise: number; extension?: string; cancellation?: string; handover?: string
  delivery?: { feePaise: number; area: string }; thickness?: number
}
export type ProfileData = { name: string; city: string; institution?: string; interests?: string; categories: BookData['category'][] }
export type PublicProfile = ProfileData & { id: string; photo?: string }
export type ProfileRecord = { id: string; profile: ProfileData | null; imageKey?: string; version: number; createdAt?: string }
export type ListingRecord = {
  id: string; ownerId: string; bookId: string; book: BookData; copy: CopyData
  imageKeys: Partial<Record<PhotoSlot, string>>; createdAt: string; updatedAt: string; version: number; activeRentals?: number; creationHash?: string; moderated?: boolean
}
export type ListingView = Omit<ListingRecord, 'imageKeys' | 'activeRentals' | 'creationHash'> & {
  photos: Partial<Record<PhotoSlot, string>>; ownerName?: string; promoted?: boolean
}
export type BookRecord = BookData & { id: string }
export type Query = { limit: number; cursor?: string; category?: BookData['category']; status?: StatusFilter; isbn?: string; order: 'newest' | 'oldest'; city?: string; priceMax?: number }
export const published = (status: ListingStatus) => status === 'available' || status === 'reserved' || status === 'rented'
export const visibleListing = (listing: Pick<ListingRecord, 'moderated' | 'copy'>) => !listing.moderated && published(listing.copy.status)

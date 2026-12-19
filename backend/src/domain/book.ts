import type { BookData } from '../marketplace/model.ts'
import type { InspectionMedia, LenderTerms, ListingMetadata, PhysicalReport } from './listingDetails.ts'

export type Book = {
  id: string
  title: string
  author: string
  authors?: string[]
  category: BookData['category']
  city: string
  university: string
  price: number
  image?: string
  tint: string
  cover: string
  note: string
  workId: string
  isbn: string
  genre: string
  subject: string
  keywords: string
  edition: string
  language: string
  condition: string
  binding: 'Hardcover' | 'Paperback' | ''
  availability: 'Available' | 'On loan'
  paused?: boolean
  deposit: number
  minDays: number
  maxDays: number
  area: string
  distance: number
  rating: number | null
  popularity: number
  verified: boolean
  daysAgo: number
  coverInk: string
  design: number
  version?: number
  promoted?: boolean
  listingStatus?: 'draft' | 'available' | 'unavailable' | 'reserved' | 'rented'
  dimensions?: { widthCm: number; heightCm: number; depthCm: number }
  inspection?: InspectionMedia
  owner?: { name: string; photo?: string; id?: string }
  metadata?: ListingMetadata
  physical?: PhysicalReport
  terms?: LenderTerms
}

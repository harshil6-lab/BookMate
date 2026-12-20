import type { Book } from '../domain/book.ts'
import type { RentalQuote } from '../domain/listingDetails.ts'

export type Filters = { query?: string; category?: string; author?: string; language?: string; level?: 'beginner' | 'intermediate' | 'advanced'; city?: string; budgetPaise?: number; perDay?: boolean; days?: number; start?: string; lowMarks?: boolean; compare?: boolean; lowest?: boolean }
export type Preferences = { enabled: boolean; interests: string[]; authors: string[]; categories: string[]; city?: string; budgetPaise?: number; bookshelf: string[] }
export const defaultPreferences: Preferences = { enabled: false, interests: [], authors: [], categories: [], bookshelf: [] }
export type Match = { book: Book; quote: RentalQuote; reason?: string }
export type Result = { summary: string; matches: Match[]; compare?: boolean; bounded: true }
export type Turn = { id: string; prompt: string; filters: Filters; summary: string; ids: string[]; at: string }
export type VisionSlot = 'front' | 'spine' | 'back'
export const metadataKeys = ['title', 'author', 'isbn', 'language', 'publisher', 'genre', 'edition', 'condition', 'description'] as const
export type Metadata = Record<typeof metadataKeys[number], { value: string | null; confidence: 'low' | 'medium' | 'high' | 'unknown' }>
export const damageTypes = ['cover_damage', 'bent_corners', 'spine_wear', 'tears', 'stains', 'markings'] as const
export type Finding = { phase: 'before' | 'after'; type: typeof damageTypes[number]; visibility: 'visible' | 'uncertain'; image: number }
export type Price = { status: 'insufficient' } | { status: 'observed'; lowPaise: number; highPaise: number; count: number; explanation: string }
export const moderationCategories = ['harassment', 'hate', 'sexual', 'violence', 'spam', 'personal_information'] as const
export type Moderation = { classification: 'clear' | 'review'; reasons: (typeof moderationCategories[number])[]; advisory: true }

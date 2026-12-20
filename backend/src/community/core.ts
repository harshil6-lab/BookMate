import { createHash } from 'node:crypto'
import type { Club, ClubRole } from '../domain/community.ts'
import { clubKey } from '../domain/community.ts'
import type { MarketplaceStore } from '../marketplace/store.ts'
import { visibleListing } from '../marketplace/model.ts'
import type { MediaStore } from '../marketplace/images.ts'
import { HttpError } from '../utils/http.ts'
import { Stale, userKey, type Key, type Row, type RealtimeStore } from '../realtime/store.ts'

export type ClubRow = Row & Omit<Club, 'events' | 'roles'> & { roles: Record<string, ClubRole>; invited: string[]; reading: string[] }
export type CommunityOutbox = { id: string; audience: string[]; title: string; text: string; href: string; at: string; club?: string; post?: string; event?: string; comment?: string; invitations?: boolean; source?: string }
export const denied = () => new HttpError(403, 'COMMUNITY_FORBIDDEN', 'This community action is unavailable to your account.')
export const conflict = (message = 'This record changed. Refresh and try again.') => new HttpError(409, 'COMMUNITY_CONFLICT', message)
export const missing = () => new HttpError(404, 'NOT_FOUND', 'This community record is unavailable.')
export const row = (pk: string, sk = 'META'): Key => ({ pk, sk })
export const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const dateKey = (at: Date) => new Date(at.getTime() + 19800000).toISOString().slice(0, 10)
export const iso = (at: Date) => at.toISOString()
export const now = () => new Date()
export const clubReader = (club: ClubRow | undefined, user: string) => Boolean(club && (!club.private || club.members.includes(user)))
export const clubStaff = (club: ClubRow, user: string) => club.host === user || club.roles[user] === 'moderator'
export const membershipKey = (user: string, id: string) => userKey(user, `CLUB#${id}`)
export type CommunityStore = RealtimeStore
export type Context = { store: CommunityStore; market: Pick<MarketplaceStore, 'profile' | 'listing' | 'book'>; media: MediaStore; clock: () => Date; block?: (actor: string, other: string) => Promise<boolean> }
export async function retry<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 8; attempt++) {
    try { return await work() } catch (error) {
      if (!(error instanceof Stale)) throw error
      if (attempt < 7) await new Promise(resolve => setTimeout(resolve, 4 * (attempt + 1) + Math.random() * 10))
    }
  }
  throw conflict()
}
export const visibleClub = (context: Context, id: string) => context.store.get<ClubRow>(clubKey(id))
export async function requireClub(context: Context, id: string, actor: string, mode: 'member' | 'staff' | 'host') {
  const club = await visibleClub(context, id)
  if (!club || (mode === 'host' ? club.host !== actor : mode === 'staff' ? !clubStaff(club, actor) : !club.members.includes(actor))) throw denied()
  return club
}
export async function profile(context: Context, actor: string) {
  const user = await context.market.profile(actor)
  if (!user?.profile) throw denied()
  return user
}
export async function publicListing(context: Context, id: string) {
  const listing = await context.market.listing(id)
  if (!listing || !visibleListing(listing)) throw missing()
  return listing
}
export function notification(store: CommunityStore, event: CommunityOutbox) {
  return store.put({ ...row(`OUTBOX#${event.id}`, 'OUTBOX#COMMUNITY'), version: 1, notice: JSON.stringify(event),
    ttl: Math.floor(Date.parse(event.at) / 1000) + 14 * 86400 })
}
export function safeCommunityView(club: ClubRow, actor: string): Club {
  const inside = club.members.includes(actor)
  const staff = clubStaff(club, actor)
  const allowed = !club.private || inside
  return { id: club.id, name: club.name, text: allowed ? club.text : 'Private reading club', campus: allowed ? club.campus : '',
    cover: '/images/community-reading.webp', private: club.private, host: club.host,
    members: allowed ? club.members : [], pending: staff ? club.pending : club.pending.includes(actor) ? [actor] : [],
    bookId: allowed ? club.bookId : undefined, reading: allowed ? club.reading : [], schedule: allowed ? club.schedule : [],
    events: [], roles: allowed ? club.roles : {}, invitation: club.invited.includes(actor) }
}

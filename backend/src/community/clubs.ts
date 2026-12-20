import { clubKey, type ClubRole } from '../domain/community.ts'
import { clubStaff, conflict, denied, membershipKey, notification, profile, publicListing, requireClub, retry, row, safeCommunityView, visibleClub,
  type ClubRow, type Context } from './core.ts'
import type { Row, Writes } from '../realtime/store.ts'

type Membership = Row & { id: string; state: 'member' | 'requested' | 'invited' }
const maximum = 12
export function createClubs(context: Context) {
  const { store, clock } = context
  return {
    async list(actor: string, specific?: string) {
      const [index, owned] = await Promise.all([
        store.page<Row & { id: string }>(row('DISCOVERY#CLUB', 'CLUB#'), { limit: 40 }),
        store.page<Membership>(row(`USER#${actor}`, 'CLUB#'), { limit: 50 }),
      ])
      const ids = new Set([...index.items.map(item => item.id), ...owned.items.map(item => item.id), ...(specific ? [specific] : [])])
      const rows = await Promise.all([...ids].map(id => visibleClub(context, id)))
      return rows.flatMap(item => item ? [safeCommunityView(item, actor)] : [])
    },
    async create(actor: string, id: string, data: { name: string; text: string; campus: string; private: boolean; bookId?: string }) {
      await profile(context, actor)
      if (data.bookId) await publicListing(context, data.bookId)
      return retry(async () => {
        const current = await visibleClub(context, id)
        if (current) {
          if (current.host !== actor) throw conflict()
          return { id }
        }
        const at = clock().toISOString()
        const club: ClubRow = { ...clubKey(id), version: 1, ...data, id, host: actor, roles: { [actor]: 'host' },
          members: [actor], pending: [], invited: [], reading: data.bookId ? [data.bookId] : [],
          schedule: [], cover: '/images/community-reading.webp' }
        await store.transact([store.put(club),
          store.put({ ...row('DISCOVERY#CLUB', `CLUB#${at}#${id}`), version: 1, id }),
          store.put({ ...membershipKey(actor, id), version: 1, id, state: 'member' }),
        ])
        return { id }
      })
    },
    async membership(actor: string, id: string, action: 'join' | 'leave' | 'invite' | 'accept' | 'reject' | 'approve' | 'remove' | 'role' | 'transfer', target?: string, role?: 'moderator' | 'member') {
      if (action === 'join' || action === 'accept') await profile(context, actor)
      if (action === 'invite' && target) await profile(context, target)
      return retry(async () => {
        const club = await visibleClub(context, id)
        if (!club) throw denied()
        const person = target ?? actor
        const other = target && target !== actor
        const pointer = await store.get<Membership>(membershipKey(person, id))
        const state = pointer?.state
        const staff = clubStaff(club, actor)
        let next: Membership['state'] | undefined = state
        let newHost = club.host
        const roles = { ...club.roles }
        switch (action) {
          case 'join':
            if (other) throw denied()
            if (state) return { state }
            next = club.private ? 'requested' : 'member'
            break
          case 'leave':
            if (other || club.host === actor) throw denied()
            next = undefined
            break
          case 'invite':
            if (!staff || !other || state || await context.block?.(actor, person)) throw denied()
            next = 'invited'
            break
          case 'accept':
            if (other || state !== 'invited') throw denied()
            next = 'member'
            break
          case 'approve':
            if (!staff || !other || state !== 'requested') throw denied()
            next = 'member'
            break
          case 'reject':
            if (other ? !staff || state !== 'requested' : state !== 'invited') throw denied()
            next = undefined
            break
          case 'remove':
            if (!other || person === club.host || !staff || roles[person] === 'moderator' && club.host !== actor) throw denied()
            next = undefined
            break
          case 'role':
            if (!other || club.host !== actor || state !== 'member' || !role || !['member', 'moderator'].includes(role)) throw denied()
            roles[person] = role
            break
          case 'transfer':
            if (!other || club.host !== actor || state !== 'member') throw denied()
            roles[actor] = 'moderator'
            roles[person] = 'host'
            newHost = person
            break
        }
        if (next === 'member' && state !== next && club.members.length >= maximum) throw conflict('This club has reached its 12-reader limit.')
        if (next === 'member' && !roles[person]) roles[person] = 'member'
        if (next !== 'member') delete roles[person]
        const proposed = { ...club, version: club.version + 1, roles, host: newHost,
          members: Object.keys(roles), pending: [...club.pending.filter(item => item !== person), ...(next === 'requested' ? [person] : [])],
          invited: [...club.invited.filter(item => item !== person), ...(next === 'invited' ? [person] : [])] }
        if (proposed.pending.length + proposed.invited.length > 48) throw conflict('This club has reached its pending request limit.')
        const changes: Writes = [store.put(proposed)]
        if (next && next !== state) changes.push(store.put({ ...membershipKey(person, id), version: (pointer?.version ?? 0) + 1, id, state: next }))
        else if (!next && pointer) changes.push(store.remove(pointer, pointer.version))
        if (action === 'invite' || action === 'approve' || action === 'join' && next === 'requested') {
          const at = clock().toISOString()
          const requested = action === 'join'
          changes.push(notification(store, { id: `club-${id}-${proposed.version}`,
            audience: requested ? Object.keys(club.roles).filter(id => clubStaff(club, id)) : [person],
            title: requested ? 'New club membership request' : action === 'invite' ? 'Book club invitation' : 'Club membership approved',
            text: 'Open the club to see your membership options.', href: `#/community/club/${id}`, at, club: id,
            invitations: action === 'invite', source: actor }))
        }
        await store.transact(changes)
        return { state: next ?? 'none' }
      })
    },
    async reading(actor: string, id: string, listing: string, enabled: boolean) {
      if (enabled) await publicListing(context, listing)
      return retry(async () => {
        const club = await requireClub(context, id, actor, 'staff')
        const reading = [...club.reading.filter(item => item !== listing), ...(enabled ? [listing] : [])]
        if (reading.length > 20) throw conflict('The reading list is full.')
        await store.transact([store.put({ ...club, reading, version: club.version + 1 })])
        return { reading }
      })
    },
  }
}

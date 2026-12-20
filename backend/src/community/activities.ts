import { addDays } from '../domain/listingDetails.ts'
import type { Challenge, CommunityEvent } from '../domain/community.ts'
import { userKey, type Row } from '../realtime/store.ts'
import { clubReader, conflict, dateKey, denied, digest, missing, notification, profile, publicListing, requireClub, retry, row,
  visibleClub, type Context } from './core.ts'

type ChallengeRow = Row & { challenge: Challenge; start: string; owner: string; total: number }
type Progress = Row & { id: string; completed: { work: string; title: string; day: string }[] }
type EventRow = Row & { event: Omit<CommunityEvent, 'going' | 'attending'>; attendees: string[]; scheduledAt: string }
type Reminder = Row & { id: string; startsAt: string }
const challengeKey = (id: string) => row(`CHALLENGE#${id}`)
const participant = (id: string, actor: string) => row(`CHALLENGE#${id}`, `READER#${actor}`)
const eventKey = (id: string) => row(`EVENT#${id}`)
const privacyKey = (actor: string) => userKey(actor, 'PRIVACY')
const optedIn = async (context: Context, actor: string) => (await context.store.get<Row & { leaderboard: boolean }>(privacyKey(actor)))?.leaderboard === true
function streak(completed: Progress['completed'], today: string) {
  const days = new Set(completed.map(entry => entry.day))
  let day = days.has(today) ? today : addDays(today, -1)
  let count = 0
  while (days.has(day)) { count++; day = addDays(day, -1) }
  return count
}
export function reminderKey(event: EventRow['event']) {
  const at = new Date(Date.parse(event.startsAt) - 60 * 60_000).toISOString()
  return row(`REMINDER#${at.slice(0, 10)}`, `DUE#${at}#${event.id}`)
}
export function createActivities(context: Context) {
  const { store, market, clock } = context
  async function challenge(id: string, actor: string) {
    const data = await store.get<ChallengeRow>(challengeKey(id))
    if (!data || !data.challenge.community && data.owner !== actor) throw missing()
    return data
  }
  async function challengeView(actor: string, data: ChallengeRow, includeBoard: boolean) {
    const id = data.challenge.id
    const progress = await store.get<Progress>(participant(id, actor))
    const today = dateKey(clock())
    const completed = progress?.completed ?? []
    const entries = data.challenge.board && includeBoard ? (await store.page<Progress>(row(`CHALLENGE#${id}`, 'READER#'), { limit: 60 })).items : []
    const counts = (await Promise.all(entries.map(async entry => ({ id: entry.sk.slice(7), count: entry.completed.length,
      visible: entry.sk.slice(7) === actor || await optedIn(context, entry.sk.slice(7)) })))).filter(entry => entry.visible && entry.count > 0)
      .map(({ id, count }) => ({ id, count })).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)).slice(0, 15)
    return { ...data.challenge, owner: data.owner, participants: progress ? { [actor]: completed.map(entry => entry.title) } : {},
      counts, participantCount: data.total, streak: streak(completed, today),
      badges: [...(completed.length >= 1 ? ['First book'] : []), ...(completed.length >= data.challenge.goal ? ['Goal reached'] : []),
        ...(streak(completed, today) >= 3 ? ['Three-day streak'] : [])] }
  }
  async function event(actor: string, id: string, writing = false) {
    const item = await store.get<EventRow>(eventKey(id))
    const club = item && await visibleClub(context, item.event.club)
    if (!item || !club || (writing ? !club.members.includes(actor) : !clubReader(club, actor))) throw denied()
    return { item, club }
  }
  return {
    async listChallenges(actor: string, selected?: string) {
      const [discovery, own] = await Promise.all([store.page<Row & { id: string }>(row('DISCOVERY#CHALLENGE', 'CHALLENGE#'), { limit: 24 }),
        store.page<Row & { id: string }>(userKey(actor, 'CHALLENGE#'), { limit: 24 })])
      const keys = [...new Set([...discovery.items, ...own.items].map(row => row.id).concat(selected ? [selected] : []))]
      const all = await Promise.all(keys.map(async id => {
        const item = await store.get<ChallengeRow>(challengeKey(id))
        return item && (item.challenge.community || item.owner === actor) ? challengeView(actor, item, id === selected) : undefined
      }))
      return all.filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
    },
    async createChallenge(actor: string, id: string, input: { title: string; text: string; goal: number; end?: string; community: boolean; board: boolean; period: 'month' | 'year' | 'custom'; books: string[] }) {
      await profile(context, actor)
      await Promise.all(input.books.map(book => publicListing(context, book)))
      const at = clock()
      const today = dateKey(at)
      const [y, m] = today.split('-').map(Number)
      const end = input.period === 'month' ? new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
        : input.period === 'year' ? `${y}-12-31` : input.end!
      if (!end || end < today || end > addDays(today, 366)) throw conflict('Choose a deadline within the next year.')
      return retry(async () => {
        const current = await store.get<ChallengeRow>(challengeKey(id))
        if (current) { if (current.owner !== actor) throw denied(); return { id } }
        await store.transact([
          store.put({ ...challengeKey(id), version: 1, start: today, owner: actor, total: 1,
            challenge: { ...input, end, id, participants: {} } }),
          store.put({ ...participant(id, actor), version: 1, completed: [], id }),
          store.put({ ...userKey(actor, `CHALLENGE#${id}`), version: 1, id }),
          ...(input.community ? [store.put({ ...row('DISCOVERY#CHALLENGE', `CHALLENGE#${at.toISOString()}#${id}`), version: 1, id })] : []),
        ])
        return { id }
      })
    },
    async enroll(actor: string, id: string) {
      await profile(context, actor)
      return retry(async () => {
        const current = await challenge(id, actor)
        if (current.challenge.end < dateKey(clock())) throw conflict('This challenge has ended.')
        if (await store.get(participant(id, actor))) return { id }
        if (current.total >= 60) throw conflict('This challenge has reached its reader limit.')
        await store.transact([store.put({ ...current, version: current.version + 1, total: current.total + 1 }),
          store.put({ ...participant(id, actor), version: 1, id, completed: [] }),
          store.put({ ...userKey(actor, `CHALLENGE#${id}`), version: 1, id })])
        return { id }
      })
    },
    async complete(actor: string, id: string, listingId: string) {
      const listing = await publicListing(context, listingId)
      const book = await market.book(listing.bookId)
      if (!book) throw missing()
      const work = book.isbn ?? listing.bookId
      return retry(async () => {
        const [current, progress] = await Promise.all([challenge(id, actor), store.get<Progress>(participant(id, actor))])
        if (!progress) throw denied()
        const at = clock()
        const day = dateKey(at)
        if (progress.completed.some(entry => entry.work === work)) return { id, count: progress.completed.length }
        if (day < current.start || day > current.challenge.end || progress.completed.length >= current.challenge.goal) throw conflict('This challenge is closed or complete.')
        if (current.challenge.books?.length && !current.challenge.books.includes(listingId)) {
          const required = await Promise.all(current.challenge.books.map(id => market.listing(id)))
          if (!required.some(item => listing.bookId === item?.bookId || book.isbn && book.isbn === item?.book.isbn)) throw denied()
        }
        const completed = [...progress.completed, { work, title: book.title, day }]
        const count = completed.length
        const milestone = count === 1 || count === current.challenge.goal || count === Math.ceil(current.challenge.goal / 2)
        await store.transact([store.put({ ...progress, version: progress.version + 1, completed }),
          store.check(challengeKey(id), current.version),
          store.put({ ...row(`CHALLENGE#${id}`, `COMPLETION#${actor}#${digest(work)}`), version: 1, work, day, at: at.toISOString() }),
          ...(milestone ? [notification(store, { id: `challenge-${id}-${actor}-${count}`, audience: [actor],
            title: count === current.challenge.goal ? 'Reading goal reached' : 'Reading milestone',
            text: 'Open your challenge to see your recorded progress.', href: `#/community/challenge/${id}`, at: at.toISOString() })] : [])])
        return { id, count }
      })
    },
    leaderboard: (actor: string) => optedIn(context, actor),
    async changePrivacy(actor: string, enabled: boolean) {
      return retry(async () => {
        const key = privacyKey(actor)
        const current = await store.get<Row>(key)
        await store.transact([store.put({ ...key, version: (current?.version ?? 0) + 1, leaderboard: enabled })])
        return { enabled }
      })
    },
    async listEvents(actor: string, clubIds: string[]) {
      const entries = await Promise.all(clubIds.slice(0, 24).map(async club => {
        const group = await visibleClub(context, club)
        if (!clubReader(group, actor)) return []
        const member = group?.members.includes(actor) ?? false
        const page = await store.page<Row & { id: string }>(row(`EVENTS#${club}`, 'EVENT#'), { limit: 24 })
        const records = await Promise.all(page.items.map(item => store.get<EventRow>(eventKey(item.id))))
        return records.flatMap(item => item ? [{ ...item.event, place: member ? item.event.place : '', attending: item.attendees.filter(user => group?.members.includes(user)).length, going: member && item.attendees.includes(actor) }] : [])
      }))
      return entries.flat().sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    },
    async putEvent(actor: string, event: EventRow['event']) {
      const startsAt = Date.parse(event.startsAt)
      if (!Number.isFinite(startsAt) || startsAt < clock().getTime() + 5 * 60_000 || startsAt > clock().getTime() + 366 * 86400_000) throw conflict('Choose an upcoming event time.')
      return retry(async () => {
        const club = await requireClub(context, event.club, actor, 'staff')
        const old = await store.get<EventRow>(eventKey(event.id))
        const attendees = old?.attendees.filter(user => club.members.includes(user)) ?? []
        if (old && (old.event.club !== event.club || old.event.cancelled || old.event.startsAt <= clock().toISOString() || attendees.length > event.capacity)) throw conflict('This event cannot be edited.')
        const next = { ...eventKey(event.id), version: (old?.version ?? 0) + 1, event, attendees, scheduledAt: event.startsAt }
        const previousReminder = old && await store.get<Reminder>(reminderKey(old.event))
        const due = reminderKey(event)
        const sameReminder = previousReminder?.pk === due.pk && previousReminder.sk === due.sk
        const at = clock().toISOString()
        await store.transact([store.check({ pk: club.pk, sk: club.sk }, club.version), store.put(next),
          ...(!old ? [store.put({ ...row(`EVENTS#${club.id}`, `EVENT#${at}#${event.id}`), version: 1, id: event.id })] : []),
          ...(previousReminder && !sameReminder ? [store.remove(previousReminder, previousReminder.version)] : []),
          store.put({ ...due, version: sameReminder ? previousReminder!.version + 1 : 1, startsAt: event.startsAt, id: event.id, ttl: Math.floor(startsAt / 1000) + 86400 }),
          notification(store, { id: `event-${event.id}-${next.version}`, audience: (old ? old.attendees : club.members).filter(user => user !== actor),
            title: old ? 'Book club event updated' : 'New book club event', text: 'Open the club events list for details.',
            href: `#/community/club/${club.id}`, at, club: club.id, event: event.id, source: actor })])
        return { id: event.id }
      })
    },
    async rsvp(actor: string, id: string, enabled: boolean) {
      return retry(async () => {
        const { item, club } = await event(actor, id, true)
        if (item.event.cancelled || Date.parse(item.event.startsAt) <= clock().getTime()) throw conflict('This event is closed.')
        const current = item.attendees.filter(user => club.members.includes(user))
        if (current.includes(actor) === enabled) return { attending: current.length }
        if (enabled && current.length >= item.event.capacity) throw conflict('This event is full.')
        const attendees = [...current.filter(user => user !== actor), ...(enabled ? [actor] : [])]
        await store.transact([store.put({ ...item, attendees, version: item.version + 1 }), store.check({ pk: club.pk, sk: club.sk }, club.version)])
        return { attending: attendees.length }
      })
    },
    async cancel(actor: string, id: string) {
      return retry(async () => {
        const { item, club } = await event(actor, id, true)
        await requireClub(context, club.id, actor, 'staff')
        if (item.event.cancelled) return { id }
        const at = clock().toISOString()
        await store.transact([store.put({ ...item, version: item.version + 1, event: { ...item.event, cancelled: true } }),
          store.check({ pk: club.pk, sk: club.sk }, club.version),
          notification(store, { id: `event-cancel-${id}`, audience: item.attendees, title: 'Book club event cancelled',
            text: 'Check the club for new dates.', href: `#/community/club/${club.id}`, at, club: club.id, event: id, source: actor })])
        return { id }
      })
    },
    async remind() {
      const at = clock().toISOString()
      const today = at.slice(0, 10)
      const days = [addDays(today, -1), today]
      const pages = await Promise.all(days.map(day => store.page<Reminder>(row(`REMINDER#${day}`, 'DUE#'), { limit: 30, ascending: true })))
      for (const reminder of pages.flatMap(page => page.items).filter(item => item.sk.slice(4) < at)) {
        await retry(async () => {
          const current = await store.get<Reminder>({ pk: reminder.pk, sk: reminder.sk })
          if (!current || current.version !== reminder.version) return
          const item = await store.get<EventRow>(eventKey(reminder.id))
          const remove = store.remove(reminder, reminder.version)
          if (!item || item.event.cancelled || item.event.startsAt !== reminder.startsAt || item.event.startsAt <= at) {
            await store.transact([remove]); return
          }
          await store.transact([remove, store.check(eventKey(item.event.id), item.version),
            notification(store, { id: `event-reminder-${item.event.id}-${digest(reminder.startsAt).slice(0, 10)}`, audience: item.attendees,
              title: 'Book club event reminder', text: 'Your event starts soon.', href: `#/community/club/${item.event.club}`,
              at, club: item.event.club, event: item.event.id })])
        })
      }
    },
  }
}

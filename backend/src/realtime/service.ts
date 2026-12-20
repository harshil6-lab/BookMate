import { clubKey, type Club } from '../domain/community.ts'
import type { Row } from './store.ts'
import { createHash, randomUUID } from 'node:crypto'
import type { MediaStore } from '../marketplace/images.ts'
import { visibleListing, type ListingRecord, type ProfileRecord } from '../marketplace/model.ts'
import type { RentalRow } from '../rentals/records.ts'
import { rentalKey } from '../rentals/records.ts'
import { HttpError } from '../utils/http.ts'
import type { Connections } from './connections.ts'
import { defaults, type Category, type Conversation, type Member, type Message, type MessageInput, type MessageReceipt, type Notice, type NoticeRow, type Preferences, type PrefRow, type RealtimeEvent, type Report } from './model.ts'
import { seqKey, Stale, threadKey, userKey, type RealtimeStore } from './store.ts'

export const denied = () => new HttpError(403, 'FORBIDDEN', 'You do not have access to this conversation or action.')
const gone = () => new HttpError(404, 'NOT_FOUND', 'The requested record was not found.')
const conflict = () => new HttpError(409, 'CONFLICT', 'The conversation changed. Try again.')
const hash = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex')
const prefKey = (user: string) => userKey(user, 'PREFERENCES')
const memberKey = (user: string, id: string) => userKey(user, `CHAT#${id}`)
const noticeKey = (user: string, id: string) => userKey(user, `NOTICE#${id}`)
const scope = (thread: string, user: string) => `chat/${thread}/${user}`
const block = (a: string, b: string, prefs: Map<string, PrefRow | undefined>) =>
  prefs.get(a)?.settings.blocked.includes(b) || prefs.get(b)?.settings.blocked.includes(a)
const set = (items: string[], key: string, enabled: boolean) => [...items.filter(item => item !== key), ...(enabled ? [key] : [])]
export type ConversationInput = { kind: 'rental' | 'reader' | 'group' | 'club'; target?: string; name?: string; bookId?: string; id?: string }

export function createMessaging(store: RealtimeStore, connections: Connections, media: MediaStore,
  tables: { users: string; rentals: string; listings: string; community?: string }, clock = () => new Date(), allowNewActivity = async (_actor: string) => {}) {
  const name = async (user: string) => (await store.get<ProfileRecord>({ id: user }, tables.users))?.profile?.name
  const rental = (id: string) => store.get<RentalRow>(rentalKey(id), tables.rentals)
  const listing = (id: string) => store.get<ListingRecord>({ id }, tables.listings)
  const prefs = (user: string) => store.get<PrefRow>(prefKey(user))
  const prefMap = async (users: string[]) => new Map(await Promise.all(users.map(async user => [user, await prefs(user)] as const)))
  async function attempt<T>(fn: () => Promise<T>) {
    for (let i = 0; i < 6; i++) {
      try { return await fn() } catch (error) { if (!(error instanceof Stale)) throw error }
    }
    throw conflict()
  }
  const clubFor = (club: string) => tables.community ? store.get<Row & Club>(clubKey(club), tables.community) : undefined
  const memberView = async (chat: Conversation, actor: string) => {
    if (!chat.communityClub) return chat
    const club = await clubFor(chat.communityClub)
    if (!club?.members.includes(actor)) return undefined
    return { ...chat, owner: club.host, peers: chat.peers.filter(user => club.members.includes(user)),
      names: Object.fromEntries(Object.entries(chat.names).filter(([id]) => club.members.includes(id))) }
  }
  async function canSeeNotice(user: string, notice: Notice) {
    const scope = notice.community
    if (!scope) return true
    if (!tables.community) return false
    if (scope.club) {
      const club = await store.get<Row & Club & { invited: string[] }>(clubKey(scope.club), tables.community)
      if (!club || (scope.invitations ? !club.invited.includes(user) && !club.members.includes(user) : !club.members.includes(user))) return false
    }
    if (scope.post) {
      const post = await store.get<{ deleted?: boolean; post: { hidden?: boolean } }>({ pk: `POST#${scope.post}`, sk: 'META' }, tables.community)
      if (!post || post.deleted || post.post.hidden) return false
      if (scope.comment) {
        const index = await store.get<{ key: { pk: string; sk: string } }>({ pk: `POST#${scope.post}`, sk: `COMMENT-ID#${scope.comment}` }, tables.community)
        const comment = index && await store.get<{ hidden?: boolean }>(index.key, tables.community)
        if (!comment || comment.hidden) return false
      }
    }
    if (notice.source && block(user, notice.source, await prefMap([user, notice.source]))) return false
    return true
  }
  async function openClub(actor: string, clubId: string) {
    return attempt(async () => {
      const club = await clubFor(clubId)
      if (!club?.members.includes(actor)) throw denied()
      const id = hash(['community-club', clubId]).slice(0, 40)
      const existing = await store.get<Conversation>(threadKey(id))
      if (existing && existing.owner === club.host && existing.peers.length === club.members.length && existing.peers.every(user => club.members.includes(user))) return publicChat(existing)
      const now = clock().toISOString()
      const pairs = await Promise.all(club.members.map(async user => ({ user, name: await name(user), member: await store.get<Member>(memberKey(user, id)) })))
      const chat: Conversation = { ...threadKey(id), version: (existing?.version ?? 0) + 1, id, peers: club.members, name: club.name,
        kind: 'club', owner: club.host, communityClub: clubId, names: Object.fromEntries(pairs.map(value => [value.user, value.name ?? 'Reader'])),
        at: existing?.at ?? now, head: existing?.head ?? 0 }
      await store.transact([store.put(chat), store.check(clubKey(clubId), club.version, tables.community), ...pairs.filter(pair => !pair.member || !existing?.peers.includes(pair.user)).map(pair =>
        store.put({ ...memberKey(pair.user, id), version: (pair.member?.version ?? 0) + 1, unread: 0, read: chat.head, joined: chat.head, delivered: chat.head }))])
      return publicChat(chat)
    })
  }
  async function access(actor: string, id: string) {
    const [chat, member] = await Promise.all([store.get<Conversation>(threadKey(id)), store.get<Member>(memberKey(actor, id))])
    if (!chat || !member || member.invited || !chat.peers.includes(actor)) throw denied()
    const current = await memberView(chat, actor)
    if (!current) throw denied()
    return { chat: current, member }
  }
  async function viewers(actor: string, chat: Conversation) {
    const settings = await prefMap(chat.peers)
    return { settings, users: chat.peers.filter(user => user !== actor && !block(actor, user, settings)) }
  }
  const publicChat = ({ id, kind, name, peers, names, owner, bookId, rentalId, at }: Conversation, unread = 0) =>
    ({ id, kind, name, peers, names, owner, bookId, rentalId, at, unread })
  async function notify(user: string, notice: Notice) {
    if (!await canSeeNotice(user, notice)) return
    const settings = (await prefs(user))?.settings ?? defaults
    if (settings.disabled.includes(notice.category) || (notice.source && settings.blocked.includes(notice.source)) ||
      (notice.thread && settings.muted.includes(notice.thread))) return
    const row = { ...noticeKey(user, notice.id), version: 1, notice, read: false }
    if (await store.insert(row)) await connections.fanout(user, { type: 'notification.created', id: notice.id }).catch(() => undefined)
  }
  async function presence(actor: string) {
    const preferences = (await prefs(actor))?.settings
    const rows = await store.all<Member>(userKey(actor, 'CHAT#'))
    const chats = await Promise.all(rows.filter(row => !row.invited).map(async row => {
      const chat = await store.get<Conversation>(threadKey(row.sk.slice(5)))
      return chat && memberView(chat, actor)
    }))
    const peers = [...new Set(chats.flatMap(chat => chat?.peers ?? []).filter(user => user !== actor))]
    const settings = await prefMap([actor, ...peers])
    const online = !preferences?.hidePresence && (await connections.live(actor)).length > 0
    await Promise.all(peers.filter(user => !block(actor, user, settings)).map(user => connections.fanout(user, { type: 'presence.changed', user: actor, online })))
  }
  return {
    presence, notify, access,
    async create(actor: string, input: ConversationInput) {
      if (input.kind !== 'rental' && input.kind !== 'club') await allowNewActivity(actor)
      if (input.kind === 'club') return openClub(actor, input.target!)
      let peer: string | undefined
      let bookId: string | undefined
      let rentalId: string | undefined
      let title = input.name ?? 'Reader conversation'
      if (input.kind === 'rental') {
        const record = input.target && await rental(input.target)
        if (!record || (record.rental.borrower !== actor && record.rental.lender !== actor)) throw denied()
        peer = (record.rental.borrower === actor ? record.rental.lender : record.rental.borrower) ?? undefined
        title = record.rental.book.title
        rentalId = record.rental.id
        bookId = record.rental.book.id
      }
      if (input.kind === 'reader') {
        peer = input.target
        if (input.bookId) {
          const item = await listing(input.bookId)
          if (!item || !visibleListing(item) || item.ownerId !== peer) throw denied()
          title = item.book.title
          bookId = item.id
        }
      }
      if (input.kind !== 'group' && (!peer || peer === actor)) throw denied()
      const peers = peer ? [actor, peer] : [actor]
      const id = input.kind === 'group' ? hash([actor, input.id ?? randomUUID()]).slice(0, 40)
        : hash([input.kind, [...peers].sort(), rentalId ?? bookId ?? '']).slice(0, 40)
      return attempt(async () => {
        const existing = await store.get<Conversation>(threadKey(id))
        const settings = await prefMap(peers)
        if (peer && block(actor, peer, settings)) throw denied()
        if (existing) return publicChat((await access(actor, id)).chat)
        const names = await Promise.all(peers.map(name))
        if (names.some(value => !value)) throw denied()
        const chat: Conversation = { ...threadKey(id), version: 1, id, peers, name: title, kind: peer ? 'direct' : 'club',
          owner: actor, bookId, rentalId, names: Object.fromEntries(peers.map((user, i) => [user, names[i]!])),
          at: clock().toISOString(), head: 0 }
        await store.transact([store.put(chat), ...peers.flatMap(user => [
          store.put({ ...memberKey(user, id), version: 1, joined: 0, unread: 0, read: 0, delivered: 0 }),
          store.check(prefKey(user), settings.get(user)?.version ?? 0),
        ])])
        return publicChat(chat)
      })
    },
    async membership(actor: string, id: string, action: 'invite' | 'accept' | 'leave', target?: string) {
      await attempt(async () => {
        const user = action === 'invite' ? target! : actor
        const [chat, member] = await Promise.all([store.get<Conversation>(threadKey(id)), store.get<Member>(memberKey(user, id))])
        if (!chat || chat.kind !== 'club' || chat.communityClub) throw denied()
        if (action === 'invite') {
          if (chat.owner !== actor || !await name(user) || user === actor) throw denied()
          if (member) return
          const settings = await prefMap([actor, user])
          if (block(actor, user, settings)) throw denied()
          await store.transact([store.check(threadKey(id), chat.version),
            ...[actor, user].map(id => store.check(prefKey(id), settings.get(id)?.version ?? 0)),
            store.put({ ...memberKey(user, id), version: 1, invited: true, joined: chat.head, unread: 0, read: chat.head, delivered: chat.head })])
        } else if (action === 'accept') {
          if (!member?.invited || chat.peers.length >= 12) throw denied()
          const display = await name(actor)
          const settings = await prefMap([actor, chat.owner])
          if (!display || block(actor, chat.owner, settings)) throw denied()
          await store.transact([store.put({ ...chat, version: chat.version + 1, peers: [...chat.peers, actor], names: { ...chat.names, [actor]: display } }),
            ...[actor, chat.owner].map(id => store.check(prefKey(id), settings.get(id)?.version ?? 0)),
            store.put({ ...member, version: member.version + 1, invited: false, joined: chat.head, read: chat.head, delivered: chat.head })])
        } else {
          if (!member || chat.owner === actor) throw denied()
          if (member.invited) await store.transact([store.remove(member, member.version)])
          else await store.transact([store.remove(member, member.version), store.put({ ...chat, version: chat.version + 1,
            peers: chat.peers.filter(peer => peer !== actor), names: Object.fromEntries(Object.entries(chat.names).filter(([peer]) => peer !== actor)) })])
        }
      })
      await connections.fanout(action === 'invite' ? target! : actor, { type: 'conversation.updated', conversationId: id })
      return { updated: true }
    },
    async list(actor: string) {
      const memberships = await store.all<Member>(userKey(actor, 'CHAT#'))
      const pairs = await Promise.all(memberships.map(async member => {
        const chat = await store.get<Conversation>(threadKey(member.sk.slice(5)))
        return { member, chat: chat ? await memberView(chat, actor) : undefined }
      }))
      const threads = pairs.flatMap(({ chat, member }) => chat && !member.invited && chat.peers.includes(actor) ? [publicChat(chat, member.unread)] : [])
      const peers = [...new Set(threads.flatMap(chat => chat.peers))]
      const settings = await prefMap(peers.includes(actor) ? peers : [actor, ...peers])
      const own = settings.get(actor)?.settings ?? defaults
      const presence = Object.fromEntries(await Promise.all(peers.filter(user => user !== actor && !block(actor, user, settings) && !settings.get(user)?.settings.hidePresence)
        .map(async user => [user, (await connections.live(user)).length > 0] as const)))
      const reports = await store.all<Report>(userKey(actor, 'REPORT#'))
      return { threads, presence, settings: own, reports: reports.map(({ id, by, target, thread, reason, at, reviewed }) =>
        ({ id, by, target, thread, reason, at, reviewed, targetName: threads.find(t => t.id === thread)?.names[target] ?? 'Reader' })),
        invitations: pairs.flatMap(({ chat, member }) => chat && member.invited ? [{ id: chat.id, name: chat.name }] : []) }
    },
    async messages(actor: string, id: string, cursor?: string, limit?: number) {
      const { chat, member } = await access(actor, id)
      const page = await store.page<Message>(threadKey(id, 'MESSAGE#'), { cursor, limit })
      const settings = await prefMap([...new Set([...chat.peers, ...page.items.map(row => row.from)])])
      const others = new Map(await Promise.all(chat.peers.map(async peer => [peer, peer === actor ? member : await store.get<Member>(memberKey(peer, id))] as const)))
      const filtered = page.items.filter(row => row.seq > member.joined && (row.from === actor || row.recipients.includes(actor)) && !block(actor, row.from, settings))
      const items = await Promise.all(filtered.map(async row => ({
        id: row.id, from: row.from, text: row.text, at: row.at, seq: row.seq, bookId: row.bookId,
        image: row.image && { ...row.image, src: await media.read(row.image.src) },
        delivered: row.recipients.some(peer => !block(actor, peer, settings) && (others.get(peer)?.delivered ?? 0) >= row.seq),
        readBy: [row.from, ...row.recipients.filter(peer => (peer === actor || (!block(actor, peer, settings) && !settings.get(peer)?.settings.hideReadReceipts)) &&
          (others.get(peer)?.read ?? 0) >= row.seq)],
      })))
      return { items, cursor: page.cursor, head: chat.head, excluded: [...settings.keys()].filter(user => block(actor, user, settings)) }
    },
    async send(actor: string, id: string, message: MessageInput) {
      const existing = await store.get<Conversation>(threadKey(id))
      if (!existing?.rentalId) await allowNewActivity(actor)
      const result = await attempt(async () => {
        const { chat } = await access(actor, id)
        const { settings, users } = await viewers(actor, chat)
        if (chat.kind === 'direct' && !users.length) throw denied()
        const receiptKey = threadKey(id, `SEND#${actor}#${message.id}`)
        const fingerprint = hash(message)
        const receipt = await store.get<MessageReceipt>(receiptKey)
        if (receipt) {
          if (receipt.fingerprint !== fingerprint) throw conflict()
          return { seq: receipt.seq, notified: [], users, at: (await store.get<Message>(threadKey(id, seqKey(receipt.seq))))!.at }
        }
        if (message.bookId) {
          const item = await listing(message.bookId)
          if (!item || !visibleListing(item)) throw gone()
        }
        const image = message.image && { ...message.image, src: await media.publish(scope(id, actor), 'message', message.image.src) }
        const club = chat.communityClub && await clubFor(chat.communityClub)
        if (chat.communityClub && (!club || !club.members.includes(actor) || users.some(user => !club.members.includes(user)))) throw denied()
        const seq = chat.head + 1
        const at = clock().toISOString()
        const members = await Promise.all(users.map(user => store.get<Member>(memberKey(user, id))))
        const notice: Notice = { id: `message-${id}:${seq}`, category: 'Messages', title: 'New message', text: chat.communityClub ? 'Open your group conversation.' : chat.name,
          community: chat.communityClub ? { club: chat.communityClub } : undefined,
          href: `#/account/messages?chat=${id}`, at, thread: id, source: actor }
        const notified = users.filter(user => {
          const preferences = settings.get(user)?.settings
          return !preferences?.muted.includes(id) && !preferences?.disabled.includes('Messages')
        })
        if (members.some(member => !member || member.invited)) throw new Stale()
        await store.transact([
          store.put({ ...chat, version: chat.version + 1, head: seq, at }),
          store.put({ ...threadKey(id, seqKey(seq)), ...message, image, version: 1, from: actor, at, seq, recipients: users }),
          store.put({ ...receiptKey, version: 1, fingerprint, seq }),
          ...chat.peers.map(user => store.check(prefKey(user), settings.get(user)?.version ?? 0)),
          ...members.map(member => store.put({ ...member!, version: member!.version + 1, unread: member!.unread + 1 })),
          ...(club ? [store.check(clubKey(club.id), club.version, tables.community)] : []),
          ...notified.map(user => store.put({ ...noticeKey(user, notice.id), version: 1, notice, read: false })),
        ])
        return { seq, notified, users, at }
      })
      const eventId = `${id}:${result.seq}`
      await Promise.allSettled([...result.users, actor].map(user => connections.fanout(user, { id: eventId, type: 'message.created', conversationId: id, seq: result.seq })))
      await Promise.allSettled(result.notified.map(user => connections.fanout(user, { id: `message-${eventId}`, type: 'notification.created' })))
      return { id: message.id, seq: result.seq, at: result.at }
    },
    async acknowledge(actor: string, id: string, through: number, read: boolean) {
      const change = await attempt(async () => {
        const { chat, member } = await access(actor, id)
        const seq = Math.min(chat.head, through)
        if (seq <= member[read ? 'read' : 'delivered']) return undefined
        const { settings, users } = await viewers(actor, chat)
        const unread = !read ? member.unread : seq === chat.head ? 0 : (await store.all<Message>(threadKey(id, 'MESSAGE#')))
          .filter(message => message.seq > seq && message.recipients.includes(actor) && !block(actor, message.from, settings)).length
        await store.transact([store.put({ ...member, version: member.version + 1, delivered: Math.max(member.delivered, seq),
          read: read ? seq : member.read, unread }), store.check(threadKey(id), chat.version)])
        return { seq, users, hidden: read && settings.get(actor)?.settings.hideReadReceipts }
      })
      if (change && !change.hidden) await Promise.allSettled(change.users.map(user => connections.fanout(user, {
        type: read ? 'message.read' : 'message.delivered', conversationId: id, user: actor, seq: change.seq,
      })))
      return { updated: true }
    },
    async typing(actor: string, id: string, typing: boolean) {
      const { chat } = await access(actor, id)
      const { users } = await viewers(actor, chat)
      await Promise.allSettled(users.map(user => connections.fanout(user, { type: typing ? 'typing.started' : 'typing.stopped', conversationId: id, user: actor })))
    },
    async preferences(actor: string, mutate: (current: Preferences) => Preferences) {
      return attempt(async () => {
        const row = await prefs(actor)
        const settings = mutate(row?.settings ?? defaults)
        if ([settings.muted, settings.blocked, settings.watched].some(items => items.length > 200)) throw conflict()
        await store.transact([store.put({ ...prefKey(actor), version: (row?.version ?? 0) + 1, settings })])
        return { settings }
      })
    },
    async mute(actor: string, id: string, enabled: boolean) {
      await access(actor, id)
      return this.preferences(actor, current => ({ ...current, muted: set(current.muted, id, enabled) }))
    },
    async block(actor: string, target: string, enabled: boolean) {
      if (actor === target || !await name(target)) throw denied()
      return this.preferences(actor, current => ({ ...current, blocked: set(current.blocked, target, enabled) }))
    },
    async upload(actor: string, id: string, type: Parameters<MediaStore['authorize']>[2], size: number) {
      const { chat } = await access(actor, id)
      if (chat.kind === 'direct' && !(await viewers(actor, chat)).users.length) throw denied()
      return media.authorize(scope(id, actor), 'message', type, size)
    },
    async report(actor: string, id: string, target: string, reason: string) {
      const { chat } = await access(actor, id)
      if (actor === target || !chat.peers.includes(target)) throw denied()
      const ref = randomUUID()
      const report = { ...userKey(actor, `REPORT#${ref}`), version: 1, id: ref, by: actor, target, thread: id, reason,
        at: clock().toISOString(), reviewed: false }
      await store.transact([store.put(report), store.put({ ...report, pk: 'CHAT-REPORTS' })])
      return { id: ref }
    },
    async reports() {
      const reports = await store.all<Report>({ pk: 'CHAT-REPORTS', sk: 'REPORT#' })
      return { reports: await Promise.all(reports.map(async ({ id, by, target, thread, reason, at, reviewed }) =>
        ({ id, by, target, thread, reason, at, reviewed, targetName: await name(target) ?? 'Reader' }))) }
    },
    async review(id: string, reviewer: string) {
      return attempt(async () => {
        const row = await store.get<Report>({ pk: 'CHAT-REPORTS', sk: `REPORT#${id}` })
        if (!row) throw gone()
        if (row.by === reviewer || row.target === reviewer) throw denied()
        if (!row.reviewed) {
          const owner = await store.get<Report>(userKey(row.by, row.sk))
          if (!owner) throw gone()
          const review = { reviewed: true, reviewedBy: reviewer, reviewedAt: clock().toISOString() }
          await store.transact([store.put({ ...row, ...review, version: row.version + 1 }), store.put({ ...owner, ...review, version: owner.version + 1 })])
        }
        return { reviewed: true }
      })
    },
    async notices(user: string) {
      const settings = (await prefs(user))?.settings ?? defaults
      const rows = await store.all<NoticeRow>(userKey(user, 'NOTICE#'))
      const authorized = await Promise.all(rows.map(async row => await canSeeNotice(user, row.notice) ? row : undefined))
      const items = authorized.filter((row): row is NoticeRow => Boolean(row)).filter(({ notice: n }) => !settings.disabled.includes(n.category) &&
        !(n.thread && settings.muted.includes(n.thread)) && !(n.source && settings.blocked.includes(n.source)))
      return { items: items.map(row => row.notice).sort((a, b) => b.at.localeCompare(a.at)), read: items.filter(row => row.read).map(row => row.notice.id) }
    },
    async markNotice(user: string, id: string, read: boolean) {
      return attempt(async () => {
        const row = await store.get<NoticeRow>(noticeKey(user, id))
        if (!row) throw gone()
        if (row.read !== read) await store.transact([store.put({ ...row, version: row.version + 1, read })])
        return { read }
      })
    },
    async markAll(user: string) {
      const rows = await store.all<NoticeRow>(userKey(user, 'NOTICE#'))
      for (const row of rows) if (!row.read) await this.markNotice(user, row.notice.id, true)
      return { read: true }
    },
  }
}
export type Messaging = ReturnType<typeof createMessaging>
export const eventForRental = (id: string, rentalId: string): RealtimeEvent => ({ id, type: 'rental.updated', rentalId })
export const changeCategory = (items: Category[], key: Category, enabled: boolean) => set(items, key, enabled) as Category[]

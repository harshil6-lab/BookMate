import type { ReaderEvent } from './readerData'

export const categories = ['Messages', 'Rentals', 'Payments', 'Returns', 'Extensions', 'Availability', 'Community', 'Subscriptions'] as const
export type NoticeCategory = typeof categories[number]
export type Notice = ReaderEvent & { category: NoticeCategory; thread?: string; source?: string; post?: string; club?: string; priority?: boolean }
export type Attachment = { src: string; name: string }
export type ChatMessage = { id: string; from: string; text: string; at: string; image?: Attachment; bookId?: string; delivered: boolean; readBy: string[]; simulated?: boolean; seq?: number; pending?: boolean }
export type Thread = {
  id: string; name: string; kind: 'direct' | 'club'; peers: string[]; clubId?: string; bookId?: string; rentalId?: string; names?: Record<string, string>; messages: ChatMessage[]; at: string; unread?: number; owner?: string
}
export type ChatReport = { id: string; by: string; target: string; targetName: string; thread: string; reason: string; at: string; reviewed: boolean }
export type ContactSettings = { muted: string[]; blocked: string[]; read: string[]; disabled: NoticeCategory[]; watched: string[]; hidePresence?: boolean; hideReadReceipts?: boolean }
export const defaultSettings: ContactSettings = { muted: [], blocked: [], read: [], disabled: [], watched: [] }
export type RealtimeState = { threads: Thread[]; settings: Record<string, ContactSettings>; alerts: Record<string, Notice[]>; presence: Record<string, boolean>; typing: Record<string, string>; reports: ChatReport[] }
export type ChatCommand =
  | { action: 'thread.open'; thread: Omit<Thread, 'messages' | 'at'> }
  | { action: 'message.send'; thread: string; text: string; image?: Attachment; bookId?: string }
  | { action: 'thread.read' | 'thread.mute'; thread: string }
  | { action: 'reader.block'; target: string }
  | { action: 'privacy.update'; key: 'hidePresence' | 'hideReadReceipts'; hidden: boolean }
  | { action: 'reader.report'; thread: string; target: string; reason: string }
  | { action: 'report.review'; id: string }
  | { action: 'notice.read'; ids: string[] }
  | { action: 'notice.preference'; category: NoticeCategory }
  | { action: 'availability.watch'; id: string }

// Transport boundary for a future API Gateway adapter. Server-issued identity,
// access checks, acknowledgements and reconnect/resume belong in that adapter.
export type GatewayRequest = { version: 1; requestId: string; action: ChatCommand['action']; payload: ChatCommand }
export type GatewayEvent =
  | { version: 1; sequence: number; type: 'conversation.snapshot'; thread: Thread }
  | { version: 1; sequence: number; type: 'message.received'; threadId: string; message: ChatMessage }
  | { version: 1; sequence: number; type: 'message.receipt'; threadId: string; messageId: string; delivered: boolean; readBy: string[] }
  | { version: 1; sequence: number; type: 'presence.changed'; readerId: string; online: boolean }
  | { version: 1; sequence: number; type: 'typing.changed'; threadId: string; readerId: string; typing: boolean }
  | { version: 1; sequence: number; type: 'notification.received'; notice: Notice }
  | { version: 1; sequence: number; type: 'command.result'; requestId: string; error?: string }
export interface GatewayTransport {
  connect(session: { accessToken: string; resumeAfter?: number }): Promise<void>
  send(request: GatewayRequest): void
  listen(onEvent: (event: GatewayEvent) => void): () => void
  close(): void
}
export interface CommunicationService {
  getSnapshot(): RealtimeState
  subscribe(listener: () => void): () => void
  execute(actor: string, command: ChatCommand): string | undefined
  publishNotice(recipient: string, notice: Notice): void
  shutdown(): void
}
export type MemberLookup = (club: string) => readonly string[]
const now = () => new Date().toISOString()
export const chatHref = (id: string) => `#/account/messages?chat=${encodeURIComponent(id)}`
export const clubThread = (id: string) => `club:${id}`
export const privateThread = (a: string, b: string, book = '') => `direct:${[a, b].sort().join(':')}${book ? `:${book}` : ''}`
export const getSettings = (state: RealtimeState, actor: string) => state.settings[actor] ?? defaultSettings
export const participants = (thread: Thread, clubs: MemberLookup) => thread.clubId ? clubs(thread.clubId) : thread.peers
export const hasChatAccess = (thread: Thread, actor: string, clubs: MemberLookup) => Boolean(actor && participants(thread, clubs).includes(actor))
export const blockedBetween = (state: RealtimeState, a: string, b: string) => getSettings(state, a).blocked.includes(b) || getSettings(state, b).blocked.includes(a)
export const showsPresence = (state: RealtimeState, actor: string, viewer: string) => !blockedBetween(state, actor, viewer) && !getSettings(state, actor).hidePresence
export const showsReceipt = (state: RealtimeState, actor: string, viewer: string) => !blockedBetween(state, actor, viewer) && !getSettings(state, actor).hideReadReceipts
export const chatMessages = (state: RealtimeState, thread: Thread, actor: string) => thread.messages.filter(m => m.from === actor || !blockedBetween(state, actor, m.from))
export const unreadChat = (state: RealtimeState, thread: Thread, actor: string) => thread.unread ?? chatMessages(state, thread, actor).filter(m => m.from !== actor && !m.readBy.includes(actor)).length
const toggle = <T>(items: T[], key: T) => items.includes(key) ? items.filter(item => item !== key) : [...items, key]
const seedTime = (minute: number) => new Date(Date.now() - minute * 60_000).toISOString()
const seedThread = (info: Omit<Thread, 'messages' | 'at'>, messages: [string, string, number, boolean?, string?][]) => ({
  ...info, at: seedTime(messages[0][2]), messages: messages.map(([from, text, minute, unread, bookId], i): ChatMessage => ({
    id: `${info.id}:${i}`, from, text, at: seedTime(minute), bookId, delivered: true, readBy: unread ? [from] : [...new Set([...info.peers, 'aanya', from])], simulated: from !== 'aanya',
  })),
})
export const demoContactNames: Record<string, string> = { 'lender:midnight': 'Nisha Verma', arjun: 'Arjun Mehta', mira: 'Mira Menon', kavya: 'Kavya Iyer', dev: 'Dev Banerjee', aanya: 'Aanya Sharma' }
export const isMockPeer = (id: string) => ['arjun', 'mira', 'kavya', 'dev'].includes(id) || id.startsWith('lender:')
export function seedRealtime(): RealtimeState {
  const state: RealtimeState = {
    threads: [
      seedThread({ id: privateThread('aanya', 'lender:midnight', 'midnight'), name: 'The Midnight Library', kind: 'direct', peers: ['aanya', 'lender:midnight'], names: demoContactNames, bookId: 'midnight', rentalId: 'demo-midnight' }, [
        ['aanya', 'Hi Nisha! Would the library entrance work for returning the book this week?', 50],
        ['lender:midnight', 'Yes, that works. The benches outside the entrance are a good place to meet.', 35],
        ['aanya', 'Perfect. I’ll confirm the time here after class.', 25],
        ['lender:midnight', 'Sounds good! Let’s keep the return details in this chat.', 12, true, 'midnight'],
      ]),
      seedThread({ id: clubThread('sunday'), name: 'The Sunday Shelf', kind: 'club', peers: [], clubId: 'sunday', bookId: 'midnight' }, [
        ['mira', 'For Sunday, bring one passage you kept coming back to. Let’s keep the first half spoiler-free.', 132],
        ['kavya', 'I’m bringing the swimming chapter. It reads differently the second time.', 68, true],
        ['mira', 'Great choice. I’ve saved us a table by the window.', 37, true],
      ]),
      seedThread({ id: privateThread('aanya', 'arjun', 'algorithms'), name: 'Introduction to Algorithms', kind: 'direct', peers: ['aanya', 'arjun'], bookId: 'algorithms', rentalId: 'demo-algorithms' }, [
        ['arjun', 'Hi Aanya, I’ve requested CLRS for a week. Is this the fourth edition?', 160, true, 'algorithms'],
      ]),
      seedThread({ id: clubThread('lines'), name: 'Between the Lines', kind: 'club', peers: [], clubId: 'lines', bookId: 'malgudi' }, [
        ['kavya', 'I’ll bring my marked-up copy of Malgudi Days. Can we start with the first two stories?', 195],
      ]),
    ],
    settings: {},
    alerts: { aanya: [
      { id: 'demo-plan', category: 'Subscriptions', title: 'Explore BookMate memberships', text: 'Free includes borrowing and lending. Try Reader Plus or Lender Pro with simulated billing.', at: seedTime(65), href: '#/account/membership' },
      { id: 'demo-circle', category: 'Community', title: 'Mira followed you', text: 'See what Mira has been reading and discussing.', at: seedTime(58), href: '#/community/reader/mira', source: 'mira' },
    ] },
    presence: { 'lender:midnight': true, mira: true, arjun: true, kavya: false, dev: false },
    typing: {}, reports: [],
  }
  for (const thread of state.threads) for (const message of thread.messages) {
    if (message.readBy.includes('aanya')) continue
    state.alerts.aanya.push({ id: `chat:${message.id}`, thread: thread.id, source: message.from,
      title: thread.kind === 'club' ? 'New club message' : 'New private message', text: `${thread.name} · Open Messages to read it.`, at: message.at, href: chatHref(thread.id), category: 'Messages' })
  }
  return state
}

export function createMockRealtime(clubs: MemberLookup, seed = seedRealtime()): CommunicationService {
  let state = seed
  const listeners = new Set<() => void>()
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const set = (next: RealtimeState) => { state = next; listeners.forEach(listener => listener()) }
  const later = (ms: number, work: () => void) => {
    const timer = setTimeout(() => { timers.delete(timer); work() }, ms)
    timers.add(timer)
  }
  const settings = (actor: string, next: ContactSettings) => set({ ...state, settings: { ...state.settings, [actor]: next } })
  const changeThread = (id: string, update: (thread: Thread) => Thread) => set({ ...state, threads: state.threads.map(t => t.id === id ? update(t) : t) })
  const publishNotice = (recipient: string, notice: Notice) => {
    if (!recipient || (state.alerts[recipient] ?? []).some(n => n.id === notice.id)) return
    set({ ...state, alerts: { ...state.alerts, [recipient]: [notice, ...(state.alerts[recipient] ?? [])] } })
  }
  const live = (message: ChatMessage, thread: Thread) => {
    changeThread(thread.id, t => ({ ...t, messages: [...t.messages, message] }))
    participants(thread, clubs).filter(to => to !== message.from && !blockedBetween(state, to, message.from) && !getSettings(state, to).muted.includes(thread.id)).forEach(to => {
      publishNotice(to, { id: `chat:${message.id}`, thread: thread.id, source: message.from, title: thread.clubId ? 'New club message' : 'New private message', text: `${thread.name} · Open Messages to read it.`, at: message.at, href: chatHref(thread.id), category: 'Messages' })
    })
  }
  const deliver = (thread: Thread, message: ChatMessage) => {
    later(350, () => changeThread(thread.id, t => ({ ...t, messages: t.messages.map(m => m.id === message.id ? { ...m, delivered: true } : m) })))
    const peer = participants(thread, clubs).find(id => id !== message.from && isMockPeer(id) && !blockedBetween(state, message.from, id))
    if (!peer) return
    const available = () => hasChatAccess(thread, message.from, clubs) && hasChatAccess(thread, peer, clubs) && !blockedBetween(state, message.from, peer)
    later(850, () => {
      if (!available()) return
      set({ ...state, typing: { ...state.typing, [thread.id]: peer }, presence: { ...state.presence, [peer]: true } })
      changeThread(thread.id, t => ({ ...t, messages: t.messages.map(m => m.id === message.id ? { ...m, readBy: [...new Set([...m.readBy, peer])] } : m) }))
    })
    later(2400, () => {
      if (state.typing[thread.id] === peer) set({ ...state, typing: { ...state.typing, [thread.id]: '' } })
      if (!available()) return
      live({ id: crypto.randomUUID(), from: peer, at: now(), text: thread.clubId ? 'Thanks for sharing! I’ll keep that in mind for our next reading circle.' : thread.bookId ? 'Thanks for the update. We can confirm the details here in BookMate.' : 'Thanks for the note! See you around the reading room.', delivered: true, readBy: [peer], simulated: true }, thread)
    })
  }
  return {
    getSnapshot: () => state,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    publishNotice,
    shutdown() { timers.forEach(clearTimeout); timers.clear() },
    execute(actor, command) {
      if (!actor) return 'Sign in to use BookMate Messages.'
      const prefs = getSettings(state, actor)
      const thread = 'thread' in command && typeof command.thread === 'string' ? state.threads.find(t => t.id === command.thread) : undefined
      if ('thread' in command && typeof command.thread === 'string' && (!thread || !hasChatAccess(thread, actor, clubs))) return 'This conversation is not available to your account.'
      switch (command.action) {
        case 'thread.open': {
          const existing = state.threads.find(t => t.id === command.thread.id)
          if (existing) {
            if (!hasChatAccess(existing, actor, clubs)) return 'You do not have access to this conversation.'
            if (command.thread.rentalId && command.thread.rentalId !== existing.rentalId) changeThread(existing.id, t => ({ ...t, rentalId: command.thread.rentalId }))
            return
          }
          const offered = { ...command.thread, at: now(), messages: [] }
          if (offered.kind === 'club' && (!offered.clubId || offered.id !== clubThread(offered.clubId)) || offered.kind === 'direct' && (offered.clubId || offered.id !== privateThread(offered.peers[0], offered.peers[1], offered.bookId))) return 'Invalid conversation.'
          if (!hasChatAccess(offered, actor, clubs)) return 'This conversation is not available to your account.'
          if (offered.kind === 'direct' && (new Set(offered.peers).size !== 2 || offered.peers.some(id => id !== actor && blockedBetween(state, actor, id)))) return 'This reader is not available for a private conversation.'
          set({ ...state, threads: [...state.threads, offered] })
          return
        }
        case 'message.send': {
          if (!thread || (thread.kind === 'direct' && thread.peers.some(id => id !== actor && blockedBetween(state, actor, id)))) return 'Messaging is blocked in this conversation.'
          if (!command.text.trim() && !command.image && !command.bookId) return 'Write a message or add an attachment.'
          const message = { id: crypto.randomUUID(), from: actor, at: now(), text: command.text.trim().slice(0, 1500), image: command.image, bookId: command.bookId, delivered: false, readBy: [actor] }
          live(message, thread); deliver(thread, message)
          return
        }
        case 'thread.read': {
          if (!thread) return
          const unread = chatMessages(state, thread, actor).filter(m => m.from !== actor && !m.readBy.includes(actor))
          if (unread.length) {
            const ids = unread.map(m => m.id)
            changeThread(thread.id, t => ({ ...t, messages: t.messages.map(m => ids.includes(m.id) ? { ...m, readBy: [...m.readBy, actor] } : m) }))
          }
          const alerts = (state.alerts[actor] ?? []).filter(n => n.thread === thread.id).map(n => n.id)
          const latest = getSettings(state, actor)
          if (alerts.some(id => !latest.read.includes(id))) settings(actor, { ...latest, read: [...new Set([...latest.read, ...alerts])] })
          return
        }
        case 'thread.mute': settings(actor, { ...prefs, muted: toggle(prefs.muted, command.thread) }); return
        case 'reader.block':
          if (command.target === actor || !command.target) return 'Choose another reader.'
          settings(actor, { ...prefs, blocked: toggle(prefs.blocked, command.target) }); return
        case 'privacy.update': settings(actor, { ...prefs, [command.key]: command.hidden }); return
        case 'reader.report': {
          if (!thread || command.target === actor || !participants(thread, clubs).includes(command.target) || command.reason.trim().length < 8) return 'Choose a reader and describe the issue in at least eight characters.'
          if (state.reports.some(r => r.by === actor && r.target === command.target && r.thread === thread.id && !r.reviewed)) return 'You already have an open report for this reader in this conversation.'
          set({ ...state, reports: [{ id: crypto.randomUUID(), by: actor, target: command.target, targetName: thread.names?.[command.target] ?? demoContactNames[command.target] ?? 'BookMate reader', thread: thread.id, reason: command.reason.trim().slice(0, 600), at: now(), reviewed: false }, ...state.reports] })
          return
        }
        case 'report.review':
          if (actor !== 'aanya') return 'Demo moderator access required.'
          set({ ...state, reports: state.reports.map(r => r.id === command.id ? { ...r, reviewed: true } : r) }); return
        case 'notice.read': {
          const read = [...new Set([...prefs.read, ...command.ids])]
          if (read.length !== prefs.read.length) settings(actor, { ...prefs, read })
          return
        }
        case 'notice.preference': settings(actor, { ...prefs, disabled: toggle(prefs.disabled, command.category) }); return
        case 'availability.watch': settings(actor, { ...prefs, watched: toggle(prefs.watched, command.id) }); return
      }
    },
  }
}

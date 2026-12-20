import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { ApiError } from '../auth/apiClient'
import { requestForSubject } from '../auth/cognito'
import { prepareJpeg } from '../marketplace/upload'
import { defaultSettings, type ChatCommand, type ChatMessage, type ContactSettings, type Notice, type RealtimeState, type Thread } from '../realtime'
import { createSocket, type SocketStatus } from './socket'
import type { RealtimeEvent } from '../../backend/src/realtime/model'

type Path = `/${string}`
type Chat = Thread & { unread: number }
type History = { items: (ChatMessage & { seq: number })[]; head: number; cursor?: string; excluded?: string[] }
type List = { threads: Chat[]; presence: Record<string, boolean>; settings: ContactSettings; reports: RealtimeState['reports']; invitations: { id: string; name: string }[] }
type Notices = { items: Notice[]; read: string[] }
type Status = { status: SocketStatus; loading: boolean; error: string; invitations: List['invitations']; reports: RealtimeState['reports'] }
type Create = { kind: 'rental' | 'reader' | 'group' | 'club'; target?: string; bookId?: string; name?: string; id?: string }
const empty: RealtimeState = { alerts: {}, presence: {}, reports: [], settings: {}, threads: [], typing: {} }
const message = (error: unknown) => error instanceof Error ? error.message : 'The messaging service is unavailable.'
const wsUrl = import.meta.env.VITE_WS_URL?.trim()
const limit = 30

function createRealtime(subject: string, admin: boolean, onRental: () => void) {
  const authenticatedRequest = requestForSubject(subject)
  const request = <T,>(path: Path, method = 'GET', data?: object) => authenticatedRequest(path, { method,
    ...(data ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  }) as Promise<T>
  let state = empty
  let status: Status = { status: 'offline', error: '', loading: Boolean(subject), invitations: [], reports: [] }
  let snapshot = { state, ...status }
  let active: string | undefined
  let generation = 0
  let threadChange = 0
  let disposed = true
  let flushRunning = false
  let refreshTimer: ReturnType<typeof setTimeout> | undefined
  let presenceTimer: ReturnType<typeof setInterval> | undefined
  let typedAt = 0
  let transport: ReturnType<typeof createSocket> | undefined
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const listeners = new Set<() => void>()
  const seen = new Set<string>()
  const pending = new Map<string, { thread: string; message: ChatMessage; attachment?: ChatMessage['image'] }>()
  const history = new Map<string, History>()
  const lastRead = new Map<string, number>()
  const inFlight = new Map<string, Promise<void>>()
  const emit = () => { if (!disposed) { snapshot = { state, ...status }; listeners.forEach(fn => fn()) } }
  const changeStatus = (value: Partial<Status>) => { status = { ...status, ...value }; emit() }
  const path = (id: string) => `/conversations/${encodeURIComponent(id)}` as const
  const settings = () => state.settings[subject] ?? defaultSettings
  const show = (error: unknown) => changeStatus({ error: message(error) })
  const display = () => {
    state = { ...state, threads: state.threads.map(thread => {
      const persisted = history.get(thread.id)?.items ?? []
      const optimistic = [...pending.values()].filter(row => row.thread === thread.id && !persisted.some(item => item.id === row.message.id))
      return { ...thread, messages: [...persisted, ...optimistic.map(row => row.message)].sort((a, b) =>
        (a.seq ?? Number.MAX_SAFE_INTEGER) - (b.seq ?? Number.MAX_SAFE_INTEGER) || a.at.localeCompare(b.at)) }
    }) }
    emit()
  }
  async function loadHistory(id: string, older = false) {
    if (!subject || disposed) return
    const current = history.get(id)
    if (older && !current?.cursor) return
    const token = generation
    const url = `${path(id)}/messages?limit=${limit}${older && current?.cursor ? `&cursor=${encodeURIComponent(current.cursor)}` : ''}` as const
    const page = await request<History>(url)
    if (disposed || token !== generation || !state.threads.some(thread => thread.id === id)) return
    const latest = history.get(id)
    const cache = new Map(latest?.items.map(item => [item.id, item]))
    if (!older) for (const [key, row] of cache) if (row.seq <= page.head && row.seq >= (page.items.at(-1)?.seq ?? page.head)) cache.delete(key)
    for (const [key, row] of cache) if (page.excluded?.includes(row.from)) cache.delete(key)
    page.items.forEach(item => { cache.set(item.id, item); pending.delete(item.id) })
    history.set(id, { items: [...cache.values()].sort((a, b) => a.seq - b.seq), head: Math.max(page.head, latest?.head ?? 0),
      cursor: older || !latest?.items.length || (page.items.at(-1)?.seq ?? page.head) > latest.head + 1 ? page.cursor : latest.cursor })
    display()
    const delivered = page.items.find(item => item.from !== subject)?.seq
    if (delivered) transport?.send({ action: 'delivered', conversationId: id, through: delivered })
  }
  async function refresh() {
    if (!subject || disposed) return
    const token = ++threadChange
    const owner = generation
    try {
      const [list, notices, review] = await Promise.all([request<List>('/conversations'), request<Notices>('/notifications'),
        admin ? request<{ reports: RealtimeState['reports'] }>('/realtime-admin/reports') : undefined])
      if (disposed || owner !== generation || token !== threadChange) return
      state = { ...state, presence: list.presence, threads: list.threads.map(thread => ({ ...thread, messages: [] })),
        alerts: { [subject]: notices.items }, settings: { [subject]: { ...list.settings, read: notices.read } }, reports: list.reports }
      const ids = new Set(list.threads.map(thread => thread.id))
      for (const id of history.keys()) if (!ids.has(id)) history.delete(id)
      changeStatus({ loading: false, error: '', invitations: list.invitations, reports: review?.reports ?? [] })
      display()
      const selected = active === '' ? [...list.threads].sort((a, b) => b.at.localeCompare(a.at))[0]?.id : active
      if (selected && ids.has(selected)) await loadHistory(selected)
    } catch (error) { if (!disposed && owner === generation && token === threadChange) changeStatus({ loading: false, error: message(error) }) }
  }
  function scheduleRefresh() {
    if (disposed || refreshTimer) return
    refreshTimer = setTimeout(() => { refreshTimer = undefined; void refresh() }, 150)
  }
  function receive(value: unknown) {
    if (!value || typeof value !== 'object') return
    const event = value as RealtimeEvent
    if (typeof event.type !== 'string' || typeof event.id !== 'string') return
    const id = `${event.type}:${event.id}`
    if (seen.has(id)) return
    seen.add(id)
    if (seen.size > 512) seen.delete(seen.values().next().value!)
    if (event.type === 'notification.created') window.dispatchEvent(new Event('bookmate:notification'))
    if (event.type === 'rental.updated') { onRental(); return }
    if (event.type === 'presence.changed' && event.user && typeof event.online === 'boolean') {
      state = { ...state, presence: { ...state.presence, [event.user]: event.online } }
      emit()
    } else if ((event.type === 'typing.started' || event.type === 'typing.stopped') && event.conversationId && event.user) {
      const thread = event.conversationId
      const existing = timers.get(thread)
      if (existing) clearTimeout(existing)
      const typing = event.type === 'typing.started' ? event.user : ''
      state = { ...state, typing: { ...state.typing, [thread]: typing } }
      emit()
      if (typing) timers.set(thread, setTimeout(() => { timers.delete(thread); state = { ...state, typing: { ...state.typing, [thread]: '' } }; emit() }, 5000))
    } else scheduleRefresh()
  }
  async function upload(id: string, photo: NonNullable<ChatMessage['image']>) {
    const blob = await prepareJpeg(photo.src)
    const ticket = await request<{ key: string; url: string; fields: Record<string, string> }>(`${path(id)}/uploads`, 'POST', { contentType: blob.type, size: blob.size })
    const form = new FormData()
    for (const [key, value] of Object.entries(ticket.fields)) form.append(key, value)
    form.append('file', blob)
    const result = await fetch(ticket.url, { method: 'POST', body: form, credentials: 'omit', redirect: 'error' })
    if (!result.ok) throw new Error('The photo could not be uploaded.')
    return { name: photo.name, src: ticket.key }
  }
  async function deliver(id: string) {
    const existing = inFlight.get(id)
    if (existing) return existing
    const row = pending.get(id)
    if (!row || disposed) return
    const token = generation
    const operation = (async () => {
      try {
        row.attachment ??= row.message.image && await upload(row.thread, row.message.image)
        if (disposed || token !== generation) return
        const { seq, at } = await request<{ seq: number; at: string }>(`${path(row.thread)}/messages`, 'POST', {
          id, text: row.message.text, image: row.attachment, bookId: row.message.bookId,
        })
        if (disposed || token !== generation) return
        const page = history.get(row.thread) ?? { items: [], head: 0 }
        history.set(row.thread, { ...page, head: Math.max(page.head, seq),
          items: [...page.items.filter(item => item.id !== id), { ...row.message, seq, at, pending: false }] })
        pending.delete(id)
        display()
        scheduleRefresh()
      } catch (error) {
        if (disposed || token !== generation) return
        if (error instanceof ApiError && [400, 403, 404, 409].includes(error.status)) {
          pending.delete(id)
          show(error)
        } else {
          show(new Error('Message queued. It will retry when the connection returns.'))
        }
        display()
      }
    })()
    inFlight.set(id, operation)
    try { await operation } finally { inFlight.delete(id) }
  }
  async function flush() {
    if (flushRunning || disposed) return
    flushRunning = true
    try { for (const id of pending.keys()) { if (disposed) break; await deliver(id) } }
    finally { flushRunning = false }
  }
  const online = () => { void transport?.open(); void refresh(); void flush() }
  function start() {
    disposed = false
    if (!subject) return
    const onOpen = () => {
      transport?.send({ action: 'presence' })
      void refresh()
      void flush()
    }
    if (wsUrl) {
      transport = createSocket({ url: wsUrl,
        async ticket() {
          return authenticatedRequest('/realtime/ticket', { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() } }) as Promise<{ ticket: string; connectionExpiresAt?: number }>
        },
        onStatus: value => changeStatus({ status: value }), onEvent: receive, onOpen,
      })
      void transport.open()
    }
    presenceTimer = setInterval(() => { transport?.send({ action: 'presence' }); if (!document.hidden) void refresh(); void flush() }, 20_000)
    window.addEventListener('online', online)
    window.addEventListener('focus', online)
    void refresh()
  }
  function stop() {
    disposed = true; generation++; threadChange++
    transport?.close()
    transport = undefined
    if (refreshTimer) clearTimeout(refreshTimer)
    refreshTimer = undefined
    if (presenceTimer) clearInterval(presenceTimer)
    timers.forEach(timer => clearTimeout(timer))
    timers.clear()
    window.removeEventListener('online', online)
    window.removeEventListener('focus', online)
  }
  const preference = (kind: string, target: string | undefined, enabled: boolean) => request('/realtime/preferences', 'PATCH', { kind, target, enabled })
  async function change(command: ChatCommand) {
    const preferences = settings()
    switch (command.action) {
      case 'thread.read': {
        const head = history.get(command.thread)?.items.at(-1)?.seq ?? 0
        if (!head || head <= (lastRead.get(command.thread) ?? 0)) return
        lastRead.set(command.thread, head)
        try { await request(`${path(command.thread)}/read`, 'POST', { through: head }) }
        catch (error) { lastRead.delete(command.thread); throw error }
        break
      }
      case 'thread.mute': await preference('mute', command.thread, !preferences.muted.includes(command.thread)); break
      case 'reader.block': await preference('block', command.target, !preferences.blocked.includes(command.target)); history.clear(); break
      case 'privacy.update': await preference(command.key, undefined, command.hidden); break
      case 'reader.report': await request(`${path(command.thread)}/report`, 'POST', { target: command.target, reason: command.reason }); break
      case 'notice.read':
        if (command.ids.length && command.ids.length === state.alerts[subject]?.filter(n => !preferences.read.includes(n.id)).length) await request('/notifications/read-all', 'POST')
        else await Promise.all(command.ids.map(id => request(`/notifications/${encodeURIComponent(id)}`, 'PATCH', { read: true })))
        break
      case 'notice.preference': await preference('notice', command.category, !preferences.disabled.includes(command.category)); break
      case 'availability.watch': await preference('watch', command.id, !preferences.watched.includes(command.id)); break
      case 'report.review': case 'thread.open': throw new Error('This action is unavailable.')
      default: return
    }
    scheduleRefresh()
  }
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    getSnapshot: () => snapshot,
    start, stop, refresh,
    select(id?: string) {
      active = id
      const target = id === '' ? [...state.threads].sort((a, b) => b.at.localeCompare(a.at))[0]?.id : id
      if (target && state.threads.some(thread => thread.id === target)) void loadHistory(target).catch(show)
    },
    loaded(id: string) { return history.has(id) },
    older(id: string) { void loadHistory(id, true).catch(show) },
    hasMore(id: string) { return Boolean(history.get(id)?.cursor) },
    typing(id: string, typing: boolean) {
      if (typing && Date.now() - typedAt < 2000) return
      typedAt = typing ? Date.now() : 0
      transport?.send({ action: 'typing', conversationId: id, typing })
    },
    async reviewReport(id: string) { await request(`/realtime-admin/reports/${encodeURIComponent(id)}/review`, 'POST'); await refresh() },
    async create(input: Create) {
      const current = generation
      const chat = await request<Chat>('/conversations', 'POST', input)
      if (disposed || current !== generation) throw new ApiError(401, 'Sign in to continue.')
      return chat
    },
    async members(id: string, action: 'invite' | 'accept' | 'leave', target?: string) {
      await request(`${path(id)}/members`, 'POST', { action, target })
      await refresh()
    },
    send(command: ChatCommand) {
      if (!subject) return 'Sign in to use messaging and notifications.'
      if (command.action === 'message.send') {
        if (pending.size >= 30) return 'Wait for queued messages to send before adding more.'
        const id = crypto.randomUUID()
        pending.set(id, { thread: command.thread, message: { id, from: subject, text: command.text,
          image: command.image, at: new Date().toISOString(), bookId: command.bookId, readBy: [subject], delivered: false, pending: true } })
        display()
        void deliver(id)
      } else void change(command).catch(show)
      return undefined
    },
  }
}

export function useRealtime(subject: string, selected: string | undefined, admin: boolean, onRental: () => void) {
  const listener = useRef(onRental)
  listener.current = onRental
  const api = useMemo(() => createRealtime(subject, admin, () => listener.current()), [subject, admin])
  const snapshot = useSyncExternalStore(api.subscribe, api.getSnapshot)
  useEffect(() => { api.start(); return api.stop }, [api])
  useEffect(() => { api.select(selected) }, [api, selected])
  return { ...snapshot, api }
}

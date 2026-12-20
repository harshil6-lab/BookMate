import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { HttpError } from '../utils/http.ts'
import type { Connection, RealtimeEvent, Ticket } from './model.ts'
import { Stale, userKey, type RealtimeStore } from './store.ts'

const key = (id: string) => ({ pk: `CONNECTION#${id}`, sk: 'STATE' })
const ticketKey = (ticket: string) => ({ pk: `TICKET#${createHash('sha256').update(ticket).digest('hex')}`, sk: 'STATE' })
const forbidden = () => new HttpError(403, 'INVALID_TICKET', 'A fresh connection ticket is required.')
export const epoch = () => Math.floor(Date.now() / 1000)

export function createConnections(store: RealtimeStore, send: (id: string, event: RealtimeEvent) => Promise<void>, now = epoch) {
  async function remove(id: string) {
    const connection = await store.get<Connection>(key(id))
    if (!connection) return
    const mirror = userKey(connection.user, `CONNECTION#${id}`)
    await Promise.all([store.drop(key(id)), store.drop(mirror)])
    return connection
  }
  async function live(user: string) {
    return (await store.all<Connection>(userKey(user, 'CONNECTION#'))).filter(row => row.active && row.ttl > now() && (row.seenUntil ?? 0) > now())
  }
  return {
    async issue(user: string, origin: string, sessionUntil: number) {
      const at = now()
      if (sessionUntil <= at + 10) throw new HttpError(401, 'EXPIRED_SESSION', 'Refresh your session before connecting.')
      const ticket = randomBytes(32).toString('base64url')
      const expiresIn = Math.min(45, sessionUntil - at)
      const row: Ticket = { ...ticketKey(ticket), version: 1, user, origin, ttl: at + expiresIn, sessionUntil }
      const window = Math.floor(at / 60)
      const budget = userKey(user, `TICKET-RATE#${window}`)
      for (let retry = 0; retry < 8; retry++) {
        const current = await store.get<{ count: number; version: number }>(budget)
        if ((current?.count ?? 0) >= 12) throw new HttpError(429, 'TICKET_RATE', 'Wait briefly before reconnecting.')
        try {
          await store.transact([store.put(row), store.put({ ...budget, version: (current?.version ?? 0) + 1,
            count: (current?.count ?? 0) + 1, ttl: (window + 2) * 60 })])
          return { ticket, expiresIn, connectionExpiresAt: Math.min(sessionUntil, at + 5400) }
        } catch (error) { if (!(error instanceof Stale)) throw error }
      }
      throw new HttpError(429, 'TICKET_RATE', 'Wait briefly before reconnecting.')
    },
    async consume(ticket: string | undefined, origin: string | undefined, id: string) {
      if (!ticket || !/^[\w-]{43}$/.test(ticket) || !origin || !id || id.length > 128) throw forbidden()
      const target = ticketKey(ticket)
      const row = await store.get<Ticket>(target)
      const at = now()
      if (!row || row.origin !== origin || row.ttl <= at || row.sessionUntil <= at) throw forbidden()
      try {
        await store.transact([store.remove(target, row.version), store.put({ ...key(id), id, version: 1, user: row.user, ttl: Math.min(row.sessionUntil, at + 5400), active: false })])
      } catch (error) { if (error instanceof Stale) throw forbidden(); throw error }
      return row.user
    },
    async connect(id: string, subject: string) {
      const row = await store.get<Connection>(key(id))
      if (!row || row.user !== subject || row.ttl <= now()) throw forbidden()
      if (row.active) return row
      const next = { ...row, active: true, version: row.version + 1, seenUntil: now() + 55 }
      await store.transact([store.put(next), store.put({ ...next, ...userKey(row.user, `CONNECTION#${id}`), version: 1 })])
      return next
    },
    async heartbeat(id: string, actor: string) {
      const row = await store.get<Connection>(key(id))
      if (!row || row.user !== actor || row.ttl <= now() || !row.active) throw forbidden()
      if ((row.seenUntil ?? 0) - now() > 35) return
      const pointer = await store.get<Connection>(userKey(actor, `CONNECTION#${id}`))
      if (!pointer) throw forbidden()
      const seenUntil = now() + 55
      try {
        await store.transact([store.put({ ...row, version: row.version + 1, seenUntil }),
          store.put({ ...pointer, version: pointer.version + 1, seenUntil })])
      } catch (error) { if (!(error instanceof Stale)) throw error }
    },
    async principal(id: string) {
      const row = await store.get<Connection>(key(id))
      if (!row || !row.active || row.ttl <= now()) {
        if (row) await remove(id)
        throw forbidden()
      }
      return row.user
    },
    remove, live,
    async fanout(user: string, event: Omit<RealtimeEvent, 'id'> & { id?: string }) {
      const packet = { id: randomUUID(), ...event }
      const connections = await live(user)
      const results = await Promise.allSettled(connections.map(async connection => {
        try { await send(connection.id, packet) }
        catch (error) {
          if (error instanceof Error && error.name === 'GoneException') await remove(connection.id)
          else throw error
        }
      }))
      const failures = results.filter(result => result.status === 'rejected').length
      if (failures) console.warn('realtime_delivery_failed', { failures, eventType: event.type })
    },
  }
}
export type Connections = ReturnType<typeof createConnections>

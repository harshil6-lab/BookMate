import type { Row } from './store.ts'

export const categories = ['Messages', 'Rentals', 'Payments', 'Returns', 'Extensions', 'Availability', 'Community', 'Subscriptions'] as const
export type Category = typeof categories[number]
export type Notice = { id: string; title: string; text: string; href: string; category: Category; at: string; thread?: string; source?: string; community?: { club?: string; post?: string; event?: string; comment?: string; invitations?: boolean } }
export type NoticeRow = Row & { notice: Notice; read: boolean }
export type Preferences = { blocked: string[]; muted: string[]; disabled: Category[]; watched: string[]; hidePresence?: boolean; hideReadReceipts?: boolean }
export const defaults: Preferences = { blocked: [], muted: [], disabled: [], watched: [] }
export type PrefRow = Row & { settings: Preferences }
export type Member = Row & { joined: number; read: number; delivered: number; unread: number; invited?: boolean }
export type Conversation = Row & {
  id: string; name: string; kind: 'direct' | 'club'; owner: string; peers: string[]; names: Record<string, string>
  rentalId?: string; bookId?: string; communityClub?: string; head: number; at: string
}
export type Attachment = { src: string; name: string }
export type MessageInput = { id: string; text: string; image?: Attachment; bookId?: string }
export type Message = Row & MessageInput & { from: string; seq: number; at: string; recipients: string[] }
export type MessageReceipt = Row & { fingerprint: string; seq: number }
export type Ticket = Row & { user: string; origin: string; ttl: number; sessionUntil: number }
export type Connection = Row & { id: string; user: string; ttl: number; active: boolean; seenUntil?: number }
export type Report = Row & { id: string; by: string; target: string; thread: string; reason: string; at: string; reviewed: boolean }
export type RealtimeEvent = {
  id: string; type: 'message.created' | 'message.delivered' | 'message.read' | 'typing.started' | 'typing.stopped' | 'presence.changed' | 'rental.updated' | 'notification.created' | 'conversation.updated' | 'command.error'
  conversationId?: string; user?: string; seq?: number; online?: boolean; rentalId?: string; message?: string
}

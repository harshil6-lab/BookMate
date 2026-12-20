import type { DisputeStatus } from './trustModel.ts'
import type { PaidPlan } from './finance.ts'

export const adminSections = ['overview', 'users', 'listings', 'rentals', 'payments', 'settlements', 'memberships', 'communities', 'reports', 'disputes', 'verification', 'configuration', 'audit', 'notifications'] as const
export type AdminSection = typeof adminSections[number]
export type AdminSettings = { registrationOpen: boolean; rentalsOpen: boolean; remindersEnabled: boolean }
export const adminDefaults: AdminSettings = { registrationOpen: true, rentalsOpen: true, remindersEnabled: true }

export type AdminCommand =
  | { kind: 'user.status'; id: string; suspended: boolean }
  | { kind: 'listing.remove'; id: string }
  | { kind: 'listing.resolve'; id: string }
  | { kind: 'post.moderate'; id: string; decision: 'Hidden' | 'Dismissed' | 'Restored' | 'Upheld' | 'analysis' }
  | { kind: 'chat.review'; id: string }
  | { kind: 'dispute.review'; id: string; rentalId?: string; status: DisputeStatus }
  | { kind: 'verification.review'; id: string; status: 'Approved' | 'Declined' }
  | { kind: 'config.update'; id: keyof AdminSettings; enabled: boolean }
  | { kind: 'payout.complete'; id: string; owner: string }
  | { kind: 'membership.update'; id: string; plan: PaidPlan; action: 'renew' | 'cancel' | 'resume' }

export type AdminRow = {
  id: string; name: string; sub: string; status: string; value: string; at?: string; details: [string, string][]; evidence?: { src: string; name: string }[]
  actions?: { label: string; effect: string; command: AdminCommand; destructive?: boolean }[]
}
export type MetricSet = Record<string, number>
export type MetricDay = { day: string; values: MetricSet }
export type AdminOverview = {
  sandbox: true; from: string; to: string; bucket: 'day' | 'week' | 'month'; freshAt?: string; complete: boolean
  series: MetricDay[]; total: MetricSet; inventory?: MetricSet; inventoryAt?: string; retention?: number; activeReaders?: number
}
export type AdminPage = { items: AdminRow[]; cursor?: string }
export type Verification = { id: string; subject: string; at: string; status: 'Pending' | 'Approved' | 'Declined'; reviewedAt?: string }
export const settingsKey = { pk: 'POLICY#SETTINGS', sk: 'META' }
export const restrictionKey = (subject: string) => ({ pk: `POLICY#USER#${subject}`, sk: 'META' })

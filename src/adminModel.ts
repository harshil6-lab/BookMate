import type { AdminCommand } from '../backend/src/domain/admin'
export type { AdminCommand } from '../backend/src/domain/admin'
import type { Book } from './catalog'
import type { Community } from './communityState'
import type { AdminAccountRecord } from './authService'
import { borrowerLedger, dayOf, hasPlan, pendingSettlement, plans, settlementAt, settlementItems, type FinanceAccount, type PaidPlan } from './finance'
import { addDays, dateText, lenderName } from './listingDetails'
import { freeRates, money, paidPlanRates, percent, sumPaise, toPaise } from './money'
import { labels, type Rental } from './rentalLifecycle'
import { caseStatus, reviewerActions, terminalCase, type Dispute, type DisputeStatus, type Evidence } from './trustModel'
import type { ChatReport } from './realtime'

export const adminPages = {
  overview: 'Platform overview', users: 'Users', listings: 'Book listings', rentals: 'Rental transactions', payments: 'Payments & refunds',
  settlements: 'Lender settlements', memberships: 'Memberships', communities: 'Communities', reports: 'Reported posts',
  disputes: 'Disputes', verification: 'Verification requests', configuration: 'Platform configuration', audit: 'Audit logs', notifications: 'Notification operations',
} as const
export type AdminPageKey = keyof typeof adminPages
export const adminPath = (page: AdminPageKey = 'overview') => page === 'overview' ? '/admin' : `/admin/${page}`
export const getAdminPage = (path: string) => (Object.keys(adminPages) as AdminPageKey[]).find(page => adminPath(page) === path)
export type AdminRole = 'operator' | 'moderator' | 'finance' | 'auditor'
export type AdminPrincipal = { id: string; label: string; roles: readonly AdminRole[] }
export const demoOperator: AdminPrincipal = { id: 'demo-operator', label: 'Demo operator', roles: ['operator'] }

const allowedPages: Record<AdminRole, AdminPageKey[]> = {
  operator: Object.keys(adminPages) as AdminPageKey[], moderator: ['overview', 'users', 'listings', 'communities', 'reports', 'disputes', 'verification'],
  finance: ['overview', 'rentals', 'payments', 'settlements', 'memberships'], auditor: ['audit'],
}
const commandPages: Record<AdminCommand['kind'], AdminPageKey> = { 'user.status': 'users', 'listing.remove': 'listings', 'post.moderate': 'reports', 'chat.review': 'reports', 'dispute.review': 'disputes', 'verification.review': 'verification', 'config.update': 'configuration', 'listing.resolve': 'reports', 'membership.update': 'memberships', 'payout.complete': 'settlements' }
export const canViewAdmin = (actor: AdminPrincipal | null, page: AdminPageKey) => Boolean(actor?.roles.some(role => allowedPages[role].includes(page)))
export const canRunAdmin = (actor: AdminPrincipal | null, command: AdminCommand) => Boolean(actor?.roles.some(role => role === 'operator' || (role === 'moderator' && ['listing.remove', 'post.moderate', 'chat.review', 'dispute.review', 'verification.review'].includes(command.kind) && allowedPages[role].includes(commandPages[command.kind]))))
export type AdminConfig = { registrationOpen: boolean; rentalsOpen: boolean }
export const defaultAdminConfig: AdminConfig = { registrationOpen: true, rentalsOpen: true }
export type AuditEntry = { id: string; actor: string; action: string; target: string; reason: string; at: string }
// A future server implementation resolves the actor from its authenticated session, checks permissions per read/action, and writes the audit record atomically.
export interface AdminAuthorizationService {
  getPrincipal(signal?: AbortSignal): Promise<AdminPrincipal | null>
  execute(input: { command: AdminCommand; reason: string; requestId: string }, signal?: AbortSignal): Promise<{ auditId: string }>
}
export type VerificationRequest = { id: string; email: string; at: string; status: 'Pending' | 'Approved' | 'Declined'; reviewedAt?: string; note?: string }
export type AdminData = { today: string; books: Book[]; removed: Book[]; rentals: Rental[]; finance: Record<string, FinanceAccount>; community: Community; accounts: AdminAccountRecord[];
  profiles: Readonly<Record<string, string>>; suspendedPeers: readonly string[]; cases: Dispute[]; verification: VerificationRequest[]; config: AdminConfig; audit: AuditEntry[];
  listingReports: { book: Book; text: string }[]; chatReports: ChatReport[] }
export type AdminAction = { label: string; effect: string; command: AdminCommand; destructive?: boolean }
export type RecordRow = { id: string; name: string; sub: string; status: string; value: string; details: [string, string][]; actions?: AdminAction[]; evidence?: Evidence[] }
const stamp = (at?: string) => at ? new Date(at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded'
const activeStages = ['ACCEPTED', 'AWAITING_PAYMENT', 'PAID', 'READY_FOR_HANDOVER', 'ACTIVE', 'OVERDUE', 'RETURN_REQUESTED', 'RETURNED', 'DISPUTED']
const paidPlans: PaidPlan[] = ['reader', 'lender']
const configCopy: Record<keyof AdminConfig, [string, string]> = {
  registrationOpen: ['New registrations', 'Controls new reader sign-ups in this tab. Existing accounts are unaffected.'],
  rentalsOpen: ['New rental requests', 'Controls new marketplace rental requests. Existing rentals continue.'],
}
const labelConfig = (id: keyof AdminConfig | 'remindersEnabled') => id === 'remindersEnabled' ? 'Automated reminders' : configCopy[id][0]
export const describeCommand = (command: AdminCommand) => {
  switch (command.kind) {
    case 'user.status': return command.suspended ? 'Suspend user' : 'Restore user'
    case 'listing.remove': return 'Remove listing'
    case 'post.moderate': return { Hidden: 'Hide reported post', Dismissed: 'Dismiss report', Restored: 'Restore post', Upheld: 'Uphold decision', analysis: 'Request AI advice' }[command.decision]
    case 'chat.review': return 'Mark chat report reviewed'
    case 'listing.resolve': return 'Mark listing report reviewed'
    case 'membership.update': return 'Update sandbox membership'
    case 'payout.complete': return 'Complete sandbox payout'
    case 'dispute.review': return `Dispute → ${command.status}`
    case 'verification.review': return `${command.status === 'Approved' ? 'Approve' : 'Decline'} verification`
    case 'config.update': return `${command.enabled ? 'Enable' : 'Pause'} ${labelConfig(command.id).toLowerCase()}`
  }
}
const action = (command: AdminCommand, effect: string, destructive = false, label = describeCommand(command)): AdminAction => ({ label, effect, command, destructive })
const reportState = (item: Dispute) => caseStatus(item)
const requestAt = (r: Rental) => r.events[0]?.at
const belongsTo = (r: Rental, id: string) => r.borrower === id || r.lender === id
export function directory(d: AdminData) {
  const linked = new Set(Object.values(d.profiles))
  return [...d.accounts.map(a => ({ ...a, id: a.email, type: 'Registered account', person: d.profiles[a.email] })),
    ...d.community.people.filter(p => !linked.has(p.id)).map(p => ({
      id: p.id, name: p.name, email: '', person: p.id, verified: false, suspended: d.suspendedPeers.includes(p.id),
      lastSeen: '', type: 'Seeded community profile',
    }))].map(a => {
      const key = a.id === 'arjun' ? 'demo-borrower' : a.id
      const times = [a.lastSeen, ...d.rentals.filter(r => belongsTo(r, key)).flatMap(r => r.events.map(e => e.at)),
        ...d.community.posts.flatMap(p => [...(p.author === a.person ? [p.at] : []), ...p.comments.filter(c => c.author === a.person).map(c => c.at)])].filter(at => at && dayOf(at) <= d.today).sort()
      const last = times.at(-1)
      const active = !a.suspended && Boolean(last && dayOf(last) >= addDays(d.today, -29))
      return { ...a, key, last, active, rentals: d.rentals.filter(r => belongsTo(r, key)).length }
    })
}
export function overview(d: AdminData) {
  const members = directory(d)
  const recorded = d.rentals.flatMap(r => r.payments.filter(p => p.success).flatMap(p => p.items.filter(line => ['Rental subtotal', 'Additional rental'].includes(line.label))))
  const settled = d.rentals.filter(r => r.settlement !== undefined)
  const charges = Object.values(d.finance).flatMap(f => f.charges)
  const rentalRevenue = sumPaise(settled, r => r.quote.fee + r.quote.commission - r.discount)
  const subscriptionRevenue = sumPaise(charges, c => c.amount)
  const registered = members.filter(a => a.type === 'Registered account')
  return { registered: registered.length, active: registered.filter(a => a.active).length, listings: d.books.length,
    activeRentals: d.rentals.filter(r => activeStages.includes(r.status)).length, completed: d.rentals.filter(r => r.status === 'COMPLETED').length,
    gross: sumPaise(recorded, line => line.amount), revenue: rentalRevenue + subscriptionRevenue, rentalRevenue, subscriptionRevenue,
    disputes: d.cases.filter(c => !terminalCase(c)).length, reports: d.community.reports.filter(r => r.state === 'Open').length,
    verification: d.verification.filter(v => v.status === 'Pending').length,
    paidUsers: Object.values(d.finance).filter(f => paidPlans.some(p => hasPlan(f, p, d.today))).length,
    subscriptions: paidPlans.map(key => ({ key, name: plans[key].name, count: Object.values(d.finance).filter(f => hasPlan(f, key, d.today)).length,
      cancelling: Object.values(d.finance).filter(f => hasPlan(f, key, d.today) && f.memberships[key]?.cancelling).length,
      billed: sumPaise(charges.filter(c => c.plan === key), c => c.amount), price: plans[key].price })),
  }
}

export function analytics(d: AdminData, days: number) {
  const from = addDays(d.today, 1 - days)
  const inRange = (at?: string) => Boolean(at && dayOf(at) >= from && dayOf(at) <= d.today)
  const count = (items: (string | undefined)[], match: (at?: string) => boolean) => items.filter(match).length
  const requests = d.rentals.filter(r => inRange(requestAt(r)))
  const completed = d.rentals.filter(r => r.status === 'COMPLETED')
  const posts = d.community.posts.filter(p => !p.hidden)
  const charges = Object.values(d.finance).flatMap(f => f.charges)
  const step = Math.ceil(days / 7)
  const category = new Map<string, number>()
  for (const r of requests) category.set(r.book.category, (category.get(r.book.category) ?? 0) + 1)
  const categories = Array.from(category, ([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
  const series = Array.from({ length: Math.ceil(days / step) }, (_, i) => {
    const start = addDays(from, i * step)
    const end = addDays(start, Math.min(step - 1, days - i * step - 1))
    const inside = (at?: string) => Boolean(at && dayOf(at) >= start && dayOf(at) <= end)
    return { name: start, label: dateText(start).replace(/ \d{4}$/, ''), end,
      requested: count(requests.map(requestAt), inside), completed: count(completed.map(settlementAt), inside),
      fees: sumPaise(d.rentals.filter(r => r.settlement !== undefined && inside(settlementAt(r))), r => r.quote.fee + r.quote.commission - r.discount),
      subs: sumPaise(charges.filter(c => inside(c.at)), c => c.amount), posts: count(posts.map(p => p.at), inside), replies: count(posts.flatMap(p => p.comments.map(c => c.at)), inside) }
  })
  return { series, categories }
}

export function adminRows(page: AdminPageKey, d: AdminData): RecordRow[] {
  const members = directory(d)
  const who = (id: string | null) => members.find(a => a.id === id || a.key === id || a.person === id)?.name ?? id ?? 'Marketplace demo lender'
  const rentalFor = (id: string) => d.rentals.find(r => r.id === id)
  switch (page) {
    case 'notifications': return []
    case 'users': return members.map(a => ({
      id: a.id, name: a.name, sub: a.email || a.type, status: a.suspended ? 'Suspended' : a.active ? 'Active' : a.type !== 'Registered account' ? 'Demo profile' : a.verified ? 'Inactive' : 'Unverified email',
      value: `${a.rentals} rentals`, details: [['Account type', a.type], ['Email', a.email || 'No sign-in account'], ['Last observed activity', stamp(a.last)], ['Mock email verification', a.verified ? 'Verified' : 'Not verified']],
      actions: [action({ kind: 'user.status', id: a.id, suspended: !a.suspended }, a.suspended ? 'Restore access to the demo account or community contact.' : 'Block demo sign-in or new private contact. Rental and audit history are retained.', !a.suspended)],
    }))
    case 'listings': return [...d.books, ...d.removed].map(b => {
      const removed = d.removed.some(book => book.id === b.id)
      const reports = d.listingReports.filter(r => r.book.id === b.id)
      return { id: b.id, name: b.title, sub: `${b.author} · ${b.category}`, status: removed ? 'Removed' : b.paused ? 'Paused' : b.availability, value: `${money(toPaise(b.price))}/day`, details: [['Lender', lenderName(b)], ['Location', `${b.city} · ${b.area}`], ['Condition', b.condition], ['Refundable deposit', money(toPaise(b.deposit))], ['Description', b.note], ...reports.map((r, i): [string, string] => [`Listing report ${i + 1}`, r.text])],
        actions: removed ? [] : [action({ kind: 'listing.remove', id: b.id }, 'Take this copy off the marketplace. Existing rental records are preserved.', true)] }
    })
    case 'rentals': return d.rentals.map(r => ({
      id: r.id, name: r.book.title, sub: `${r.id} · ${r.borrowerName}`, status: labels[r.status], value: money(r.quote.rent), details: [['Borrower', r.borrowerName], ['Lender', r.lenderName], ['Rental window', `${r.quote.start} → ${r.quote.end}`], ['Borrower fee', money(r.quote.fee)], ['Refundable deposit', money(r.quote.deposit)], ['Latest event', r.events.at(-1)?.note ?? 'None']],
    }))
    case 'payments': return [...new Set([...d.rentals.map(r => r.borrower), ...Object.keys(d.finance)])].flatMap(id => borrowerLedger(d.rentals, id, d.finance[id]?.charges ?? []).rows.map(r => ({
      id: `${id}:${r.id}`, name: r.title, sub: `${r.kind} · ${r.id}`, status: r.status, value: money(r.amount), details: [['Payer', who(id)], ['Date', stamp(r.at)], ['Method', r.method ?? 'Not applicable'], ['Rental reference', r.rental?.id ?? 'Not applicable'], ...r.items.map((line): [string, string] => [line.label, money(line.amount)])],
    })))
    case 'settlements': return [
      ...d.rentals.filter(r => r.payments.some(p => p.success) && !['REJECTED', 'CANCELLED'].includes(r.status)).map(r => ({
        id: r.id, name: r.book.title, sub: `${r.lenderName} · ${r.id}`, status: r.settlement !== undefined ? 'Settled' : r.status === 'DISPUTED' ? 'On hold' : 'Pending', value: money(r.settlement ?? pendingSettlement(r)),
        details: [['Lender', r.lenderName], ['Rental status', labels[r.status]], ...settlementItems(r).map((line): [string, string] => [line.label, money(line.amount)])] as [string, string][],
      })),
      ...Object.entries(d.finance).flatMap(([id, f]) => f.payouts.map(p => ({ id: p.id, name: 'Lender payout', sub: `${who(id)} · ${p.id}`, status: p.completed ? 'Payout recorded' : 'Payout pending', value: money(p.amount),
        details: [['Requested', stamp(p.requested)], ['Completed', stamp(p.completed)], ...p.settlements.map((s): [string, string] => [s.title, money(s.amount)])] as [string, string][] }))),
    ]
    case 'memberships': return [...new Set([...d.accounts.map(a => a.email), ...Object.keys(d.finance)])].flatMap((id): RecordRow[] => {
      const f = d.finance[id]
      const rows = paidPlans.flatMap((plan): RecordRow[] => {
        const m = f?.memberships[plan]
        return m && f ? [{ id: `${id}:${plan}`, name: who(id), sub: plans[plan].name, status: hasPlan(f, plan, d.today) ? m.cancelling ? 'Cancelling' : 'Active' : 'Expired', value: `${money(plans[plan].price)}/month`, details: [['Plan', plans[plan].name], ['Term ends', m.end], ['Recorded charges', money(sumPaise(f.charges.filter(c => c.plan === plan), c => c.amount))]] }] : []
      })
      return [...rows, ...(!f || !paidPlans.some(p => hasPlan(f, p, d.today)) ? [{ id: `${id}:free`, name: who(id), sub: 'Free', status: 'Free', value: money(0), details: [['Plan', 'Free'], ['Billing', 'No subscription charges for this plan']] } satisfies RecordRow] : [])]
    })
    case 'communities': return d.community.clubs.map(c => ({
      id: c.id, name: c.name, sub: c.campus || 'Online circle', status: c.private ? 'Private' : 'Public', value: `${c.members.length} members`, details: [['Host', who(c.host)], ['Description', c.text], ['Join requests', String(c.pending.length)], ['Visible discussions', String(d.community.posts.filter(p => p.club === c.id && !p.hidden).length)], ['Scheduled events', String(c.events.length)]],
    }))
    case 'reports': return [...d.community.reports.map((r): RecordRow => {
      const post = d.community.posts.find(p => p.id === r.post)
      return { id: r.id, name: post ? `Post by ${who(post.author)}` : 'Unavailable post', sub: `Reported by ${who(r.from)} · ${r.id}`, status: r.state, value: post?.hidden ? 'Not visible' : post ? 'Visible' : 'Unavailable', details: [['Report reason', r.reason], ['Post', post?.text ?? 'No longer available'], ['Community', d.community.clubs.find(c => c.id === post?.club)?.name ?? 'Community feed']],
        actions: r.state === 'Open' ? [action({ kind: 'post.moderate', id: r.id, decision: 'Hidden' }, 'Hide the post in the reader community. The source and report remain available here.', true), action({ kind: 'post.moderate', id: r.id, decision: 'Dismissed' }, 'Close the report without changing post visibility.')] :
          r.state === 'Hidden' ? [action({ kind: 'post.moderate', id: r.id, decision: 'Restored' }, 'Restore visibility unless another report still keeps the post hidden.')] : [] }
    }), ...d.chatReports.map((r): RecordRow => ({
      id: r.id, name: `Chat report: ${r.targetName}`, sub: `Reported by ${who(r.by)}`, status: r.reviewed ? 'Reviewed' : 'Open', value: 'Private report',
      details: [['Report reason', r.reason], ['Conversation reference', r.thread], ['Submitted', stamp(r.at)]],
      actions: r.reviewed ? [] : [action({ kind: 'chat.review', id: r.id }, 'Mark the report reviewed without changing the conversation or its participants.')],
    }))]
    case 'disputes': return d.cases.map(c => ({
      id: c.id, name: c.category, sub: `${rentalFor(c.rentalId)?.book.title ?? 'Rental'} · ${c.rentalId}`, status: reportState(c), value: `${c.evidence.length} attachments`, evidence: c.evidence, details: [['Reporter', who(c.reporter || null)], ['Description', c.description],
        ...c.timeline.map((e): [string, string] => [`${e.status} · ${stamp(e.at)}`, e.note])],
      actions: reviewerActions[reportState(c)].map(status => action({ kind: 'dispute.review', id: c.id, status }, status === 'Resolved' ? 'Resolve the case and resume any held rental. No funds are moved.' : `Update the shared timeline to ${status.toLowerCase()}.`, status === 'Closed')),
    }))
    case 'verification': return d.verification.map(v => ({
      id: v.id, name: who(v.email), sub: `Account check · ${v.id}`, status: v.status, value: stamp(v.at), details: [['Account', v.email], ['Submitted', stamp(v.at)], ['Reviewed', stamp(v.reviewedAt)], ['Decision note', v.note ?? 'Not reviewed'], ['Evidence', 'No sensitive documents collected']],
      actions: v.status !== 'Pending' ? [] : (['Approved', 'Declined'] as const).map(status => action({ kind: 'verification.review', id: v.id, status }, `Mark this document-free mock check as ${status.toLowerCase()}. This is not identity verification.`, status === 'Declined')),
    }))
    case 'configuration': return [
      ...(Object.keys(configCopy) as (keyof AdminConfig)[]).map(id => ({
        id, name: labelConfig(id), sub: 'Platform control', status: d.config[id] ? 'Enabled' : 'Paused', value: d.config[id] ? 'Allow' : 'Block',
        details: [['Scope', configCopy[id][1]]], actions: [action({ kind: 'config.update', id, enabled: !d.config[id] }, configCopy[id][1], d.config[id])],
      } satisfies RecordRow)),
      { id: 'fees', name: 'Rental pricing policy', sub: 'Finance defaults', status: 'Read-only', value: 'INR', details: [['Standard borrower fee', percent(freeRates.borrowerBps)], ['Standard lender commission', percent(freeRates.lenderBps)], ['Reader Plus fee', percent(paidPlanRates.borrowerBps)], ['Lender Pro commission', percent(paidPlanRates.lenderBps)], ['Existing rentals', 'Rates are locked on their original quote.']] },
    ]
    case 'audit': return d.audit.map(a => ({ id: a.id, name: a.action, sub: a.target, status: 'Recorded', value: stamp(a.at), details: [['Operator', a.actor], ['Reason', a.reason], ['Target reference', a.target], ['Date', stamp(a.at)]] }))
    case 'overview': return []
  }
}

export function filterAdminRows(rows: RecordRow[], term: string, status = '') {
  const query = term.trim().toLocaleLowerCase()
  return rows.filter(r => (!status || r.status === status) && (!query || [r.id, r.name, r.sub, r.status, r.value, ...r.details.flat()].join(' ').toLocaleLowerCase().includes(query)))
}

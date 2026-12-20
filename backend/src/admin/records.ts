import { addDays, businessDay } from '../domain/listingDetails.ts'
import { borrowerLedger, depositHeld, hasPlan, plans, type FinanceAccount } from '../domain/finance.ts'
import { money } from '../domain/money.ts'
import { labels, type Rental } from '../domain/rentalLifecycle.ts'
import { caseStatus, reviewerActions, type Dispute } from '../domain/trustModel.ts'
import { adminDefaults, restrictionKey, settingsKey, type AdminCommand, type AdminPage, type AdminRow, type AdminSection, type AdminSettings, type Verification } from '../domain/admin.ts'
import type { Club, Report } from '../domain/community.ts'
import type { ProfileRecord, ListingRecord } from '../marketplace/model.ts'
import type { AccountRow, RentalRow } from '../rentals/records.ts'
import type { Report as ChatReport } from '../realtime/model.ts'
import type { Row as Versioned } from '../realtime/store.ts'
import { decode, encode, type AdminStore } from './store.ts'

export type Audit = Versioned & { id: string; actor: string; action: string; target: string; reason: string; at: string; correlation: string; outcome: string }
export type ListingReport = Versioned & { id: string; target: string; subject: string; reason: string; at: string; resolvedAt?: string }
type VerificationRow = Versioned & Verification
const action = (label: string, command: AdminCommand, effect: string, destructive = false) => ({ label, command, effect, destructive })
const row = (id: string, name: string, status: string, value: string, details: AdminRow['details'] = [], options: Partial<AdminRow> = {}): AdminRow =>
  ({ id, name, status, value, details, sub: id, ...options })
const date = (at?: string) => at ?? 'Unavailable'
const payoutRows = (owner: string, account: FinanceAccount) => account.payouts.map(payout =>
  row(payout.id, 'Sandbox payout', payout.completed ? 'Completed' : 'Pending', money(payout.amount),
    [['Requested', payout.requested], ['Completed', date(payout.completed)], ['Settlements', String(payout.settlements.length)]], {
      at: payout.completed ?? payout.requested, actions: payout.completed ? [] : [action('Complete sandbox payout', { kind: 'payout.complete', id: payout.id, owner },
        'Record completion of this pending sandbox payout.', true)],
    }))
const disputeRows = (rental: Rental, cases: Dispute[]) => cases.map(record => {
  const status = caseStatus(record)
  return row(record.id, rental.book.title, status, money(depositHeld(rental)), [['Category', record.category], ['Rental', rental.id], ['Case summary', record.description],
    ...record.timeline.map((event): [string, string] => [`${event.status} · ${event.at}`, event.note])], {
    at: record.timeline[0]?.at, actions: reviewerActions[status].map(next => action(`Move to ${next}`,
      { kind: 'dispute.review', id: record.id, rentalId: rental.id, status: next },
      'Apply the authorized case transition and retain its decision history.', next === 'Resolved')),
  })
})
export function createAdminRecords(store: AdminStore, clock = () => new Date(), readEvidence?: (key: string) => Promise<string>) {
  const settings = async () => (await store.records.get<{ settings: AdminSettings }>(settingsKey))?.settings ?? adminDefaults
  async function list(section: AdminSection, raw?: string, limit = 50, from?: string, to?: string): Promise<AdminPage> {
    const today = businessDay(clock())
    const inRange = (item: AdminRow) => !from || !to || item.at && businessDay(new Date(item.at)) >= from && businessDay(new Date(item.at)) <= to
    const page = (items: AdminRow[], cursor?: string) => ({ items: items.filter(inRange), cursor })
    switch (section) {
      case 'configuration': {
        const flags = await settings()
        return page((Object.keys(flags) as (keyof AdminSettings)[]).map(id => row(id, {
          registrationOpen: 'New registrations', rentalsOpen: 'New rental requests', remindersEnabled: 'Rental and renewal reminders',
        }[id], flags[id] ? 'Enabled' : 'Paused', '', [], { actions: [action(flags[id] ? 'Pause' : 'Enable',
          { kind: 'config.update', id, enabled: !flags[id] }, 'Apply this setting platform-wide.')] })))
      }
      case 'audit': {
        const result = await store.query<Audit>('admin', 'ADMIN-AUDIT', 'EVENT#', decode(raw, ['sk'])?.sk, limit)
        return page(result.items.map(item => row(item.id, item.action, item.outcome, item.target,
          [['Actor reference', item.actor], ['Reason', item.reason], ['Recorded', item.at], ['Correlation ID', item.correlation]], { at: item.at })), encode(result.cursor && { sk: result.cursor } || undefined))
      }
      case 'verification': {
        const result = await store.query<VerificationRow>('admin', 'VERIFICATION', 'RECORD#', decode(raw, ['sk'])?.sk, limit)
        return page(result.items.map(item => row(item.id, 'Reader verification', item.status, item.subject, [['Requested', item.at],
          ['Reviewed', date(item.reviewedAt)]], { at: item.at, actions: item.status === 'Pending' ? (['Approved', 'Declined'] as const)
            .map(status => action(status === 'Approved' ? 'Approve verification' : 'Decline verification',
              { kind: 'verification.review', id: item.id, status }, 'Record this verification review with a reason.')) : [] })), encode(result.cursor && { sk: result.cursor } || undefined))
      }
      case 'users': {
        const result = await store.scan<ProfileRecord>('users', decode(raw, ['id']), limit)
        return page(await Promise.all(result.items.map(async user => {
          const restricted = (await store.records.get<{ restricted: boolean }>(restrictionKey(user.id)))?.restricted ?? false
          return row(user.id, user.profile?.name ?? 'Reader', restricted ? 'Restricted' : user.profile ? 'Enabled' : 'Onboarding',
            user.profile ? 'Profile complete' : 'Profile pending', [['Created', date(user.createdAt)]], {
              at: user.createdAt, actions: [action(restricted ? 'Restore participation' : 'Restrict new activity',
                { kind: 'user.status', id: user.id, suspended: !restricted }, 'Existing readers can fulfil rentals already in progress.', !restricted)],
            })
        })), encode(result.cursor))
      }
      case 'listings': {
        const result = await store.scan<ListingRecord>('listings', decode(raw, ['id']), limit)
        return page(result.items.map(item => row(item.id, item.book.title, item.moderated ? 'Removed' : item.copy.status, money(item.copy.pricePaise),
          [['Author', item.book.authors.join(', ')], ['Category', item.book.category], ['Active reservations', String(item.activeRentals ?? 0)]], {
            at: item.createdAt, actions: item.moderated ? [] : [action('Remove from marketplace', { kind: 'listing.remove', id: item.id },
              'Hide this listing and block new rentals while keeping existing reservations and custody.', true)],
          })), encode(result.cursor))
      }
      case 'communities': {
        const result = await store.query<Versioned & { id: string }>('community', 'DISCOVERY#CLUB', 'CLUB#', decode(raw, ['sk'])?.sk, limit)
        const groups = await Promise.all(result.items.map(item => store.get<Club>('community', { pk: `CLUB#${item.id}`, sk: 'META' })))
        return page(groups.flatMap(club => club ? [row(club.id, club.name, club.private ? 'Private' : 'Public', `${club.members.length} members`)] : []),
          encode(result.cursor && { sk: result.cursor } || undefined))
      }
      case 'reports': {
        const next = decode(raw, ['source', 'sk'])
        const source = next?.source ?? 'community'
        const mark = next?.sk === '-' ? undefined : next?.sk
        if (source === 'community') {
          const result = await store.query<Versioned & { report: Report; reportedText?: string }>('community', 'MODERATION', 'REPORT#', mark, limit)
          return page(result.items.map(({ report, reportedText }) => row(report.id, report.comment ? 'Comment report' : 'Post report', report.state,
            report.appealResolution ?? (report.appeal ? 'Appeal submitted' : 'Community'), [['Report reason', report.reason], ...(reportedText ? [['Reported content', reportedText] as [string, string]] : []),
              ...(report.appeal ? [['Appeal', report.appeal] as [string, string]] : []),
              ...(report.advisory?.length ? [['AI advice', report.advisory.join(' · ')] as [string, string]] : []),
              ...((report.audit ?? []).map((entry): [string, string] => [`${entry.decision} · ${entry.at}`, entry.reason]))], {
              at: report.at, actions: report.from === report.author ? [] : [
                ...(report.state === 'Open' ? [action('Hide content', { kind: 'post.moderate', id: report.id, decision: 'Hidden' }, 'Hide the reported content after review.', true),
                  action('Dismiss report', { kind: 'post.moderate', id: report.id, decision: 'Dismissed' }, 'Close the review without hiding content.')] : []),
                ...(report.state === 'Hidden' ? [action('Restore content', { kind: 'post.moderate', id: report.id, decision: 'Restored' }, 'Restore the reported content.'),
                  ...(report.appeal && !report.appealResolution ? [action('Uphold decision', { kind: 'post.moderate', id: report.id, decision: 'Upheld' }, 'Record the outcome of the appeal.')] : [])] : []),
                action('Request AI advice', { kind: 'post.moderate', id: report.id, decision: 'analysis' }, 'Get advisory analysis for the human reviewer.'),
              ],
            })), encode({ source: result.cursor ? 'community' : 'listing', sk: result.cursor ?? '-' }))
        }
        if (source === 'listing') {
          const result = await store.query<ListingReport>('admin', 'LISTING-REPORTS', 'REPORT#', mark, limit)
          return page(result.items.map(item => row(item.id, 'Listing report', item.resolvedAt ? 'Reviewed' : 'Open', item.target,
            [['Reason', item.reason]], { at: item.at, actions: item.resolvedAt ? [] : [action('Mark reviewed', { kind: 'listing.resolve', id: item.id }, 'Close this report after a human review.')] })),
            encode({ source: result.cursor ? 'listing' : 'reader', sk: result.cursor ?? '-' }))
        }
        const result = await store.query<ChatReport>('realtime', 'CHAT-REPORTS', 'REPORT#', mark, limit)
        return page(result.items.map(item => row(item.id, 'Reader safety report', item.reviewed ? 'Reviewed' : 'Open', item.target,
          [['Reason', item.reason]], { at: item.at, actions: item.reviewed ? [] : [action('Mark reviewed', { kind: 'chat.review', id: item.id }, 'Record a review of the submitted report.')] })),
          encode(result.cursor && { source: 'reader', sk: result.cursor } || undefined))
      }
      case 'notifications': {
        const run = await store.records.get<{ at: string; failed?: boolean; outboxRetries?: number }>({ pk: 'OPERATIONS', sk: 'LATEST' })
        const signals = await store.query<{ id: string; rentalId: string; at: string; signal: string }>('admin', 'OPERATIONS-SIGNALS', 'SIGNAL#', decode(raw, ['sk'])?.sk, limit)
        const items = signals.items.map(item => row(item.id, item.signal, 'Needs review', item.rentalId,
          [['Rental reference', item.rentalId], ['Observed', item.at]], { at: item.at }))
        if (run && !raw) items.unshift(row('operations', 'Scheduled operations', run.failed ? 'Failed' : 'Recorded', date(run.at),
          [['Outbox records retried', String(run.outboxRetries ?? 0)]], { at: run.at }))
        return page(items, encode(signals.cursor && { sk: signals.cursor } || undefined))
      }
      case 'rentals': case 'payments': case 'settlements': case 'memberships': case 'disputes': {
        const result = await store.scan<RentalRow | AccountRow>('engine', decode(raw, ['pk', 'sk']), Math.min(limit, 40))
        const items: AdminRow[] = []
        for (const record of result.items) {
          if ('rental' in record && record.sk === 'STATE') {
            const r = record.rental
            if (section === 'rentals') items.push(row(r.id, r.book.title, labels[r.status], money(r.quote.rent), [
              ['Rental window', `${r.quote.start} to ${r.quote.end}`], ['Borrower fee', money(r.quote.fee)], ['Refundable deposit', money(r.quote.deposit)],
            ], { at: r.events[0]?.at }))
            if (section === 'disputes') {
              const cases = disputeRows(r, record.cases)
              for (const [i, entry] of cases.entries()) {
                const evidence = record.cases[i].evidence.filter(item => item.src.startsWith(`images/rentals/${r.id}/`))
                if (readEvidence) entry.evidence = await Promise.all(evidence.map(async item => ({ name: item.name, src: await readEvidence(item.src) })))
                items.push(entry)
              }
            }
            if (section === 'payments') items.push(...borrowerLedger([r], r.borrower, []).rows.map(entry => row(entry.id, entry.title, entry.status,
              money(entry.amount), [['Kind', entry.kind], ['Rental', r.id], ...entry.items.map((line): [string, string] => [line.label, money(line.amount)])], { at: entry.at })))
            if (section === 'settlements' && r.settlement !== undefined) items.push(row(r.id, r.book.title, 'Settled', money(r.settlement),
              [['Lender settlement', money(r.settlement)]], { at: r.events.find(event => event.status === 'COMPLETED')?.at }))
          }
          if ('account' in record && record.sk === 'ACCOUNT') {
            const owner = record.pk.slice(5)
            if (section === 'settlements') items.push(...payoutRows(owner, record.account))
            if (section === 'payments') items.push(...record.account.charges.map(charge => row(charge.id, plans[charge.plan].name,
              'Recorded', money(charge.amount), [['Kind', charge.kind]], { at: charge.at })))
            if (section === 'memberships') for (const plan of ['reader', 'lender'] as const) {
              const member = record.account.memberships[plan]
              if (!member) continue
              const active = hasPlan(record.account, plan, today)
              const mostRecent = record.account.charges.find(charge => charge.plan === plan)
              items.push(row(`${owner}:${plan}`, plans[plan].name, active ? member.cancelling ? 'Ending at term' : 'Active' : 'Expired', money(plans[plan].price),
                [['Reader reference', owner], ['Benefit ends', member.end],
                  ['Last sandbox charge', date(mostRecent?.at)]], { at: mostRecent?.at, actions: [
                    ...(!member.cancelling && member.end <= addDays(today, 7) ? [action('Renew sandbox membership', { kind: 'membership.update', id: owner, plan, action: 'renew' }, 'Record one sandbox renewal at the server price.')] : []),
                    ...(active ? [action(member.cancelling ? 'Resume' : 'Cancel at term end', { kind: 'membership.update', id: owner, plan,
                      action: member.cancelling ? 'resume' : 'cancel' }, 'Apply the change for this membership only.')] : []),
                  ] }))
            }
          }
        }
        return page(items, encode(result.cursor))
      }
      default: return page([])
    }
  }
  return { list, settings }
}

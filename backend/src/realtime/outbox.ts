import type { CommunityOutbox } from '../community/core.ts'
import type { DynamoDBStreamEvent } from 'aws-lambda'
import type { Rental } from '../domain/rentalLifecycle.ts'
import type { Category } from './model.ts'
import type { Connections } from './connections.ts'
import type { Messaging } from './service.ts'

const rentalEvents: Record<string, [Category, string]> = {
  requestExpired: ['Rentals', 'Rental request expired'], reservationExpired: ['Rentals', 'Unpaid reservation expired'],
  extensionExpired: ['Extensions', 'Extension request expired'],
  request: ['Rentals', 'Rental requested'], accept: ['Rentals', 'Rental accepted'], reject: ['Rentals', 'Rental declined'],
  verify: ['Rentals', 'Handover verified'], extend: ['Extensions', 'Extension requested'], inspect: ['Returns', 'Book returned'],
  refund: ['Payments', 'Deposit refunded'], settle: ['Payments', 'Lender settlement recorded'],
  fileCase: ['Rentals', 'Dispute opened'], case: ['Rentals', 'Dispute updated'], cancel: ['Rentals', 'Rental cancelled'],
  return: ['Returns', 'Return requested'], overdue: ['Returns', 'Rental overdue'],
}
export type DomainNotice = { id: string; category: Category; title: string; text: string; at: string; audience: string[]; rentalId?: string; borrower?: string; group?: 'payout' | 'plan' }
export function domainNotice(action: string, id: string, version: number, at: string, rental?: Rental, caseLabel?: string): DomainNotice | undefined {
  const base = { id: `domain-${id}-${version}`, at }
  if (!rental) {
    if (action === 'plan' || action === 'payout' || action === 'completePayout') return {
      ...base, audience: [id], category: action === 'plan' ? 'Subscriptions' : 'Payments', group: action === 'plan' ? 'plan' : 'payout',
      title: action === 'plan' ? 'Membership updated' : action === 'payout' ? 'Sandbox payout requested' : 'Sandbox payout completed', text: 'View your sandbox account history.',
    }
    return undefined
  }
  const specific = action === 'pay' ? ['Payments', rental.payments.at(-1)?.success ? 'Sandbox payment recorded' : 'Sandbox payment declined'] as const
    : action === 'decideExtension' ? ['Extensions', caseLabel === 'yes' ? 'Extension approved' : 'Extension declined'] as const : rentalEvents[action]
  const fallback = action !== 'issueOtp' ? ['Rentals', 'Rental updated'] as const : undefined
  const selected = specific ?? fallback
  if (!selected) return undefined
  return { ...base, category: selected[0], title: selected[1], ...(specific ? {} : { title: '' }),
    text: rental.book.title, audience: [...new Set([rental.borrower, rental.lender].filter((user): user is string => Boolean(user)))],
    borrower: rental.borrower, rentalId: rental.id }
}

export function createOutboxHandler(messages: Pick<Messaging, 'notify'>, connections: Pick<Connections, 'fanout'>,
  completed?: (table: string, pk: string, sk: string) => Promise<void>) {
  return async (event: DynamoDBStreamEvent) => {
    const batchItemFailures: { itemIdentifier: string }[] = []
    for (const record of event.Records) {
      if (record.eventName !== 'INSERT' || !record.dynamodb?.Keys?.sk?.S?.startsWith('OUTBOX#')) continue
      try {
        const done = async () => {
          const table = record.eventSourceARN?.split('/')[1]
          const pk = record.dynamodb?.Keys?.pk?.S
          const sk = record.dynamodb?.Keys?.sk?.S
          if (table && pk && sk) await completed?.(table, pk, sk)
        }
        if (record.dynamodb.Keys.sk.S === 'OUTBOX#COMMUNITY') {
          const update = JSON.parse(record.dynamodb.NewImage?.notice?.S ?? '') as CommunityOutbox
          for (const user of update.audience) await messages.notify(user, { id: update.id, title: update.title, text: update.text,
            href: update.href, category: 'Community', at: update.at, source: update.source,
            community: { club: update.club, post: update.post, event: update.event, comment: update.comment, invitations: update.invitations } })
          await done()
          continue
        }
        const data = JSON.parse(record.dynamodb.NewImage?.notice?.S ?? '') as DomainNotice
        for (const user of data.audience) {
          if (data.title) await messages.notify(user, { id: data.id, category: data.category, title: data.title,
            text: data.text, at: data.at,
            href: data.rentalId ? `#/account/rentals?id=${encodeURIComponent(data.rentalId)}&view=${user === data.borrower ? 'borrower' : 'lender'}`
              : data.group === 'plan' ? '#/account/membership' : '#/account/earnings' })
          if (data.rentalId) await connections.fanout(user, { id: data.id, type: 'rental.updated', rentalId: data.rentalId }).catch(() => undefined)
        }
        await done()
      } catch {
        const itemIdentifier = record.dynamodb?.SequenceNumber
        if (itemIdentifier) batchItemFailures.push({ itemIdentifier })
        console.warn('outbox_record_failed')
      }
    }
    return { batchItemFailures }
  }
}

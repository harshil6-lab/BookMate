import type { FinanceAccount } from '../domain/finance.ts'
import type { Rental, Reservation } from '../domain/rentalLifecycle.ts'
import type { Dispute } from '../domain/trustModel.ts'
import type { ListingRecord } from '../marketplace/model.ts'

export type Key = { pk: string; sk: string }
export type Versioned = Key & { version: number }
export type Otp = { code: string; expiresAt: number; attempts: number }
export type RentalRow = Versioned & { rental: Rental; otp?: Otp; releaseAt?: number; cases: Dispute[] }
export type CalendarRow = Versioned & { reservations: Reservation[] }
export type AccountRow = Versioned & { account: FinanceAccount }
export type Acknowledgement = { sandbox: true; id: string; version: number }
export type Receipt = Key & { fingerprint: string; result: Acknowledgement; at: string }
export type Audit = Key & { actor: string; action: string; at: string; sandbox: true; changes: object }
export type Profile = { name: string }
export const rentalKey = (id: string): Key => ({ pk: `RENTAL#${id}`, sk: 'STATE' })
export const accountKey = (id: string): Key => ({ pk: `USER#${id}`, sk: 'ACCOUNT' })
export const calendarKey = (id: string): Key => ({ pk: `LISTING#${id}`, sk: 'CALENDAR' })
export const pointer = (user: string, id: string): Key => ({ pk: `USER#${user}`, sk: `RENTAL#${id}` })

export type Commit = {
  state: Versioned
  calendar?: CalendarRow
  listing?: { item: ListingRecord; activeRentals: number; status: ListingRecord['copy']['status'] }
  listingVersion?: ListingRecord
  memberships?: { key: Key; version: number }[]
  pointers?: Key[]
  receipt?: Receipt
  audit?: Audit
  outbox?: Key & { notice: string }
}

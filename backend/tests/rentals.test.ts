import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCommand, rentalIntent } from '../src/rentals/input.ts'
import { businessDay } from '../src/rentals/service.ts'
import { HttpError } from '../src/utils/http.ts'

const invalid = (error: unknown) => error instanceof HttpError && error.statusCode === 400

test('rental intents reject client-supplied actors, fees, amounts, dates and outcomes', () => {
  const input = { listingId: 'test-listing', start: '2028-02-29', end: '2028-03-02', method: 'Pickup' }
  assert.deepEqual(rentalIntent(input), input)
  for (const field of ['borrower', 'lender', 'role', 'borrowerBps', 'amount', 'status']) {
    assert.throws(() => rentalIntent({ ...input, [field]: 1 }), invalid)
  }
  assert.throws(() => rentalIntent({ ...input, start: '2027-02-29' }), invalid)
})

test('sandbox checkout accepts only supported scenarios and rejects pricing or payment credentials', () => {
  const payment = { kind: 'pay', method: 'Card' }
  assert.deepEqual(parseCommand(payment, 'test'), { ...payment, success: true })
  assert.deepEqual(parseCommand({ ...payment, scenario: 'decline' }, 'test'), { ...payment, success: false })
  for (const field of ['success', 'amount', 'cardNumber', 'cvv', 'role', 'status']) {
    assert.throws(() => parseCommand({ ...payment, [field]: 1 }, 'test'), invalid)
  }
  assert.throws(() => parseCommand({ kind: 'resolve' }, 'test'), invalid)
  assert.throws(() => parseCommand({ kind: 'verify', code: '12345' }, 'test'), invalid)
})

test('rental and subscription dates roll over at midnight in India', () => {
  assert.equal(businessDay(new Date('2026-12-19T18:29:59Z')), '2026-12-19')
  assert.equal(businessDay(new Date('2026-12-19T18:30:00Z')), '2026-12-20')
})

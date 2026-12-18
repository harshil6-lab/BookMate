const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const load = name => require(join(process.env.RENTAL_TEST_BUILD, `${name}.js`))
const { advanceCase, canReadCase, caseStatus, conditionChecks, fileCase, mutualReviewsPublished, recordCondition, trustSummary } = load('trustModel')
const { transition } = load('rentalLifecycle')
const { seedRentals } = load('rentalScenarios')
const { dateKey } = load('listingDetails')
const { createMockRealtime, seedRealtime, showsPresence, showsReceipt, blockedBetween } = load('realtime')

const rentals = seedRentals()
const done = rentals.find(r => r.id === 'demo-lean')
const today = dateKey(new Date())
const photos = [{ src: 'data:image/webp;base64,AAAA', name: 'cover.webp' }]
const report = { notes: 'Small crease at the corner.', checklist: Object.fromEntries(conditionChecks.map(key => [key, 'No issue seen'])), photos }

test('trust score withholds judgment for thin history and ignores other accounts', () => {
  const email = done.borrower
  assert.equal(trustSummary([], email).score, null)
  assert.equal(trustSummary([done, { ...done, borrower: 'other' }], email).score, null)
  const peerRating = { lender: { rating: 4, text: 'Returned as arranged' }, borrower: { rating: 5, text: 'Great copy' } }
  const records = [{ ...done, reviews: peerRating }, { ...done, id: 'late', returnedOn: today }, { ...done, id: 'on-time' }]
  const summary = trustSummary(records, email)
  assert.deepEqual([summary.completed, summary.onTime, summary.borrowerRating, summary.lenderRating, summary.score], [3, 2, 4, null, 72])
})

test('mutual reviews are once per role and only published together', () => {
  const first = transition(done, { kind: 'review', text: 'Clear communication', rating: 5 }, 'borrower', [], today)
  assert.equal(mutualReviewsPublished(first), false)
  assert.throws(() => transition(first, { kind: 'review', text: 'Second review', rating: 3 }, 'borrower', [], today))
  const second = transition(first, { kind: 'review', text: 'Returned it clean', rating: 4 }, 'lender', [], today)
  assert.equal(mutualReviewsPublished(second), true)
  assert.equal(trustSummary([second], done.borrower).borrowerRating, 4)
})

test('lender condition reports are stage-bound snapshots, and mock OTP is single-use', () => {
  const paid = { ...done, status: 'PAID', quote: { ...done.quote, start: today, end: '2099-01-01' } }
  assert.throws(() => transition(paid, { kind: 'condition.before', report }, 'borrower', [], today))
  const before = transition(paid, { kind: 'condition.before', report }, 'lender', [], today)
  assert.throws(() => transition(before, { kind: 'condition.before', report }, 'lender', [], today))
  assert.throws(() => recordCondition({ ...report, photos: [{ name: 'bad', src: 'https://example.com/sample.jpg' }] }))
  const scheduled = transition(before, { kind: 'schedule', day: today, time: '16:00', place: 'Library' }, 'lender', [], today)
  assert.throws(() => transition(scheduled, { kind: 'verify', code: '000000' }, 'lender', [], today))
  const active = transition(scheduled, { kind: 'verify', code: scheduled.handoff.code }, 'lender', [], today)
  assert.ok(active.handoffVerifiedAt)
  assert.equal(active.handoff.code, '')
  assert.throws(() => transition(active, { kind: 'verify', code: scheduled.handoff.code }, 'lender', [], today))
  const pending = transition(active, { kind: 'return' }, 'borrower', [], today)
  const returned = transition(pending, { kind: 'inspect', note: 'Received without new wear', report, damage: 0 }, 'lender', [], today)
  assert.equal(returned.condition.before.notes, report.notes)
  assert.equal(returned.condition.after.notes, 'Received without new wear')
  assert.deepEqual(returned.condition.after.photos, photos)
})

test('cases validate rental access and timeline transitions without mutating prior records', () => {
  const rental = rentals.find(r => r.id === 'demo-python')
  const input = { rentalId: rental.id, category: 'Missing pages', description: 'Two interior pages are missing.', evidence: photos }
  const submit = fileCase(input, rental, rental.borrower, [], true, 'x')
  assert.equal(caseStatus(submit), 'Submitted')
  assert.equal(canReadCase(submit, rental, 'unrelated'), false)
  assert.equal(canReadCase(submit, rental, rental.lender), true)
  assert.throws(() => fileCase(input, rental, 'unrelated', [], true, 'y'))
  assert.throws(() => fileCase(input, rental, rental.lender, [submit], true, 'y'))
  assert.throws(() => advanceCase(submit, 'Resolved', 'Skip the review', 'Demo reviewer'))
  const underReview = advanceCase(submit, 'Under review', 'Evidence checked', 'Demo reviewer')
  const awaiting = advanceCase(underReview, 'Awaiting response', 'Please describe the handoff', 'Demo reviewer')
  assert.throws(() => advanceCase(awaiting, 'Under review', 'I am the reviewer', 'Demo reviewer'))
  const response = advanceCase(awaiting, 'Under review', 'Handoff was at the library', 'Participant')
  const resolved = advanceCase(response, 'Resolved', 'Resume this sandbox rental', 'Demo reviewer')
  const closed = advanceCase(resolved, 'Closed', 'No further actions', 'Demo reviewer')
  assert.deepEqual(closed.timeline.map(e => e.status), ['Submitted', 'Under review', 'Awaiting response', 'Under review', 'Resolved', 'Closed'])
  assert.equal(submit.timeline.length, 1)
  const held = transition(rental, { kind: 'dispute', reason: 'Missing pages in demo' }, 'borrower', rentals, today)
  assert.throws(() => transition(held, { kind: 'return' }, 'borrower', rentals, today))
  assert.equal(transition(held, { kind: 'resolve' }, 'lender', [held], today).status, rental.status)
})

test('privacy and block preferences affect chat visibility without changing other accounts', () => {
  const transport = createMockRealtime(() => [], seedRealtime())
  transport.execute('aanya', { action: 'privacy.update', key: 'hidePresence', hidden: true })
  transport.execute('aanya', { action: 'privacy.update', key: 'hideReadReceipts', hidden: true })
  assert.equal(showsPresence(transport.getSnapshot(), 'aanya', 'mira'), false)
  assert.equal(showsPresence(transport.getSnapshot(), 'mira', 'aanya'), true)
  assert.equal(showsReceipt(transport.getSnapshot(), 'aanya', 'mira'), false)
  transport.execute('aanya', { action: 'reader.block', target: 'mira' })
  assert.equal(blockedBetween(transport.getSnapshot(), 'mira', 'aanya'), true)
  transport.execute('aanya', { action: 'reader.block', target: 'mira' })
  assert.equal(blockedBetween(transport.getSnapshot(), 'mira', 'aanya'), false)
})

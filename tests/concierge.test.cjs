const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const load = name => require(join(process.env.RENTAL_TEST_BUILD, `${name}.js`))
const { catalog } = load('catalog')
const { createMockConciergeService, discoverBooks, highlightingEvidence, interpretPrompt, suggestListingCopy, suggestListingRate } = load('conciergeService')
const inventory = catalog.list()
const context = { inventory, today: '2026-02-01', city: 'Delhi', rates: () => ({ borrowerBps: 200, lenderBps: 500 }), reserved: () => false }
const search = (prompt, overrides = {}) => {
  const ctx = { ...context, ...overrides }
  return discoverBooks(interpretPrompt(prompt, ctx.inventory), ctx)
}

test('unstocked topics and undocumented highlighting never produce invented substitutes', () => {
  for (const prompt of ['Find operating systems books under ₹200 for 2 weeks', 'Recommend Java backend books', 'Find beginner-friendly machine learning books', 'Find copies with minimal highlighting']) {
    assert.equal(search(prompt).status, 'no-match')
  }
  const book = inventory.find(item => item.id === 'network')
  assert.equal(highlightingEvidence(book), 'Highlighting not documented')
  assert.equal(search('Find copies with minimal highlighting', { inventory: [{ ...book, physical: { highlighting: true, notes: 'Light highlighting in chapter 3' } }] }).matches[0].book.id, book.id)
})

test('nearby uses the explicit city or profile and excludes loans, blocked dates, and reservations', () => {
  assert.equal(search('Find novels near me', { city: '' }).status, 'needs-city')
  const response = search('Find novels near me')
  assert.ok(response.matches.some(m => m.book.id === 'midnight'))
  assert.ok(response.matches.every(m => m.book.city === 'Delhi' && m.book.availability === 'Available'))
  assert.equal(search('Find The Midnight Library in Bengaluru').status, 'unavailable')
  assert.equal(search('Find novels near me', { reserved: () => true }).status, 'unavailable')
  assert.equal(search('Find The Psychology of Money in Bengaluru for 14 days').status, 'unavailable')
})

test('comparison preserves listing IDs and itemizes paise using borrower rates', () => {
  const prompt = 'Compare Clean Code and Python Crash Course for 7 days'
  const response = search(prompt)
  assert.deepEqual(response.matches.map(m => m.book.id).sort(), ['clean', 'python'])
  const { quote } = response.matches.find(m => m.book.id === 'clean')
  assert.deepEqual([quote.days, quote.rent, quote.fee, quote.deposit, quote.delivery, quote.total], [7, 7700, 154, 16000, 0, 23854])
  assert.equal(search('Clean Code under ₹78 for 7 days').status, 'no-match')
  assert.equal(search('Clean Code under ₹79 for 7 days').status, 'matches')
  assert.equal(search('Clean Code under ₹12/day for a week').status, 'matches')
  assert.equal(search('Compare Clean Code and an unknown book').status, 'clarify')
  const initial = interpretPrompt(prompt, inventory)
  const next = interpretPrompt('What about for 2 weeks?', inventory, initial.criteria)
  assert.deepEqual(next.criteria.titleIds, initial.criteria.titleIds)
  assert.equal(next.criteria.days, 14)
})

test('listing suggestions use observed comparable rates and supplied facts only', () => {
  const draft = { title: 'The Psychology of Money', author: 'Morgan Housel', isbn: '978-0857197689', category: 'Business', city: 'Pune' }
  assert.deepEqual(suggestListingRate(draft, inventory), { rupees: 6, basis: 'same title or ISBN', count: 2, low: 500, high: 700 })
  assert.equal(suggestListingRate({ ...draft, title: 'A new listing', isbn: '', city: 'Unknown' }, inventory), null)
  const info = { ...draft, edition: '', language: '', binding: 'Paperback', description: '' }
  const copy = suggestListingCopy(info)
  assert.equal(copy, 'Community rental copy of The Psychology of Money by Morgan Housel. Paperback.')
  assert.equal(suggestListingCopy({ ...info, description: copy }), copy)
})

test('simulated service supports interruption, retry, progressive text, and cancellation', async () => {
  let fail = true
  const service = createMockConciergeService(() => fail)
  const request = interpretPrompt('Clean Code', inventory)
  await assert.rejects(service.respond(request, context, new AbortController().signal, () => {}), /interruption/)
  fail = false
  const parts = []
  const result = await service.respond(request, context, new AbortController().signal, text => parts.push(text))
  assert.ok(parts.length > 1)
  assert.equal(parts.at(-1), result.message)
  const abort = new AbortController()
  const cancelled = service.respond(request, context, abort.signal, () => assert.fail('cancelled stream emitted text'))
  abort.abort()
  await assert.rejects(cancelled, { name: 'AbortError' })
})

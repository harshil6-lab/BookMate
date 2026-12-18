const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const load = name => require(join(process.env.RENTAL_TEST_BUILD, `${name}.js`))
const { adminPages, adminPath, adminRows, analytics, canRunAdmin, canViewAdmin, demoOperator, defaultAdminConfig, filterAdminRows, getAdminPage, overview } = load('adminModel')
const { catalog } = load('catalog')
const { demoCredentials, mockAccountAdministration, authService } = load('authService')
const { seedCommunity } = load('communityState')
const { seedRentals } = load('rentalScenarios')
const { dateKey } = load('listingDetails')
const { emptyFinance, changePlan } = load('finance')

function snapshot() {
  return {
    today: dateKey(new Date()), books: catalog.list(), removed: [], rentals: seedRentals(), community: seedCommunity(),
    finance: {}, accounts: mockAccountAdministration.list(), profiles: { [demoCredentials.email]: 'aanya' },
    suspendedPeers: [], cases: [], verification: [], config: defaultAdminConfig, audit: [], listingReports: [], chatReports: [],
  }
}

test('admin routes and role matrix separate reads from privileged mutations', () => {
  for (const page of Object.keys(adminPages)) assert.equal(getAdminPage(adminPath(page)), page)
  assert.equal(getAdminPage('/admin/not-a-section'), undefined)
  const finance = { id: 'f', roles: ['finance'] }
  const moderator = { id: 'm', roles: ['moderator'] }
  assert.equal(canViewAdmin(null, 'overview'), false)
  assert.equal(canViewAdmin(finance, 'payments'), true)
  assert.equal(canViewAdmin(finance, 'disputes'), false)
  assert.equal(canRunAdmin(finance, { kind: 'listing.remove', id: 'money' }), false)
  assert.equal(canRunAdmin(moderator, { kind: 'post.moderate', id: 'p', decision: 'Hidden' }), true)
  assert.equal(canRunAdmin(moderator, { kind: 'config.update', id: 'rentalsOpen', enabled: false }), false)
  assert.equal(canRunAdmin(demoOperator, { kind: 'user.status', id: 'reader', suspended: true }), true)
})

test('financial overview uses successful rent lines, excludes deposits, and recognizes only settled fees', () => {
  const data = snapshot()
  const settled = data.rentals.find(r => r.settlement !== undefined)
  data.rentals = [{
    ...settled, discount: 150,
    payments: [{ ...settled.payments[0], items: [{ label: 'Rental subtotal', amount: 1000 }, { label: 'Refundable security deposit', amount: 20000 }] },
      { ...settled.payments[0], success: false, items: [{ label: 'Additional rental', amount: 9999 }] }],
  }]
  data.finance = { [settled.borrower]: changePlan(emptyFinance, 'reader', 'upgrade', data.today) }
  const totals = overview(data)
  assert.equal(totals.gross, 1000)
  assert.equal(totals.revenue, settled.quote.fee + settled.quote.commission - 150 + 4900)
  assert.equal(totals.completed, 1)
  assert.equal(totals.paidUsers, 1)
  assert.equal(totals.registered, 1)
})

test('tables project the shared dataset and combine detail search with status filters', () => {
  const data = snapshot()
  assert.equal(adminRows('rentals', data).length, data.rentals.length)
  const ratings = adminRows('communities', data)
  assert.equal(filterAdminRows(ratings, 'campus', 'Private').every(row => row.status === 'Private'), true)
  const initial = data.books[0]
  data.removed = [initial]
  data.books = data.books.slice(1)
  assert.equal(overview(data).listings, catalog.list().length - 1)
  assert.equal(filterAdminRows(adminRows('listings', data), initial.title, 'Removed')[0].id, initial.id)
  const range = analytics(data, 30)
  assert.equal(range.series.at(-1).end, data.today)
  assert.equal(range.categories.reduce((n, c) => n + c.value, 0), range.series.reduce((n, r) => n + r.requested, 0))
  assert.ok(!mockAccountAdministration.list().some(row => 'digest' in row || 'code' in row))
})

test('session configuration pauses new registrations', async () => {
  const original = global.window
  global.window = { setTimeout: (callback, _delay) => setTimeout(callback, 0) }
  mockAccountAdministration.registration(false)
  try { await assert.rejects(authService.signUp('paused@example.com', 'Goodpass123'), /paused/) }
  finally { mockAccountAdministration.registration(true); global.window = original }
})

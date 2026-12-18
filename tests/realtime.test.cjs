const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')
const fromBuild = name => require(join(process.env.RENTAL_TEST_BUILD, `${name}.js`))
const { createMockRealtime, privateThread, clubThread, getSettings, hasChatAccess, chatMessages, unreadChat } = fromBuild('realtime')
const { filterNotices, rentalNotices } = fromBuild('notificationModel')
const { seedRentals } = fromBuild('rentalScenarios')
const { dateKey } = fromBuild('listingDetails')

const makeService = () => {
  const rooms = { lines: ['aanya', 'kavya'], sunday: ['aanya', 'mira'] }
  const members = id => rooms[id] ?? []
  return { rooms, members, service: createMockRealtime(members) }
}
const midnight = privateThread('aanya', 'lender:midnight', 'midnight')
const byId = (service, id) => service.getSnapshot().threads.find(t => t.id === id)

test('direct conversations and club history require current participation', () => {
  const { service, rooms, members } = makeService()
  const lines = clubThread('lines')
  const direct = byId(service, midnight)
  assert.equal(hasChatAccess(direct, 'dev', members), false)
  assert.match(service.execute('dev', { action: 'thread.read', thread: midnight }), /not available/)
  assert.match(service.execute('dev', { action: 'thread.open', thread: direct }), /access/)
  assert.match(service.execute('dev', { action: 'message.send', thread: lines, text: 'Can I join?' }), /not available/)
  rooms.lines.push('dev')
  assert.equal(hasChatAccess(byId(service, lines), 'dev', members), true)
  rooms.lines.pop()
  assert.equal(hasChatAccess(byId(service, lines), 'dev', members), false)
})

test('opening and reading a thread updates both surfaces; preferences are per reader', () => {
  const { service } = makeService()
  const notices = actor => filterNotices(service.getSnapshot(), actor, [], () => true)
  const unread = () => notices('aanya').filter(n => !getSettings(service.getSnapshot(), 'aanya').read.includes(n.id))
  assert.equal(unreadChat(service.getSnapshot(), byId(service, midnight), 'aanya'), 1)
  assert.ok(unread().some(n => n.thread === midnight))
  service.execute('aanya', { action: 'thread.read', thread: midnight })
  assert.equal(unreadChat(service.getSnapshot(), byId(service, midnight), 'aanya'), 0)
  assert.ok(!unread().some(n => n.thread === midnight))
  service.execute('aanya', { action: 'notice.preference', category: 'Messages' })
  assert.ok(!notices('aanya').some(n => n.category === 'Messages'))
  assert.deepEqual(getSettings(service.getSnapshot(), 'mira').disabled, [])
})

test('muting preserves inbox unread counts; blocks and reports respect reader boundaries', () => {
  const { service } = makeService()
  try {
    service.execute('aanya', { action: 'thread.mute', thread: midnight })
    assert.equal(service.execute('lender:midnight', { action: 'message.send', thread: midnight, text: 'The copy is ready.' }), undefined)
    assert.equal(unreadChat(service.getSnapshot(), byId(service, midnight), 'aanya'), 2)
    assert.ok(!filterNotices(service.getSnapshot(), 'aanya', [], () => true).some(n => n.thread === midnight))
    const report = { action: 'reader.report', thread: midnight, target: 'lender:midnight', reason: 'This is a demo report.' }
    assert.equal(service.execute('aanya', report), undefined)
    assert.match(service.execute('aanya', report), /already/)
    const saved = service.getSnapshot().reports[0]
    assert.equal('messages' in saved, false)
    assert.match(service.execute('dev', { action: 'report.review', id: saved.id }), /moderator/)
    service.execute('aanya', { action: 'reader.block', target: 'lender:midnight' })
    assert.match(service.execute('lender:midnight', { action: 'message.send', thread: midnight, text: 'Another update' }), /blocked/)
    assert.ok(chatMessages(service.getSnapshot(), byId(service, midnight), 'aanya').every(m => m.from === 'aanya'))
  } finally { service.shutdown() }
})

test('local attachments and listing references travel with simulated receipts and replies', async () => {
  const { service } = makeService()
  const image = { src: 'data:image/webp;base64,AA==', name: 'cover.webp' }
  const seen = []
  const unsubscribe = service.subscribe(() => { seen.push(service.getSnapshot().typing[midnight]) })
  try {
    service.execute('aanya', { action: 'message.send', thread: midnight, text: 'Here is the cover.', image, bookId: 'midnight' })
    const sent = byId(service, midnight).messages.at(-1)
    assert.deepEqual(sent.image, image)
    assert.equal(sent.bookId, 'midnight')
    assert.equal(sent.delivered, false)
    await wait(2550)
    const messages = byId(service, midnight).messages
    const receipt = messages.find(m => m.id === sent.id)
    assert.ok(receipt.delivered && receipt.readBy.includes('lender:midnight'))
    assert.ok(seen.includes('lender:midnight'))
    assert.equal(messages.at(-1).simulated, true)
    assert.ok(service.getSnapshot().alerts.aanya.some(n => n.id === `chat:${messages.at(-1).id}`))
  } finally { unsubscribe(); service.shutdown() }
})

test('rental notices are role-scoped and include payments, refunds, settlements and return reminders', () => {
  const rentals = seedRentals()
  const today = dateKey(new Date())
  assert.deepEqual(rentalNotices(rentals, 'outsider@example.com', today), [])
  const notices = rentalNotices(rentals, 'reader@bookloop.example', today)
  for (const title of ['New rental request', 'Sandbox payment declined', 'Sandbox cancellation refund recorded', 'Sandbox deposit refund recorded', 'Sandbox lender settlement recorded', 'Return overdue']) {
    assert.ok(notices.some(n => n.title === title), title)
  }
  assert.ok(notices.some(n => n.category === 'Returns' && n.title.startsWith('Return due in ')))
  assert.equal(new Set(notices.map(n => n.id)).size, notices.length)
})

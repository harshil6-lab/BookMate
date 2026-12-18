const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { seedCommunity, communityChange, matchingCopies, postVisible } = require(join(process.env.RENTAL_TEST_BUILD, 'communityState.js'))
const { catalog } = require(join(process.env.RENTAL_TEST_BUILD, 'catalog.js'))

test('private club requests do not reveal posts until the host approves', () => {
  let s = seedCommunity()
  const post = s.posts.find(p => p.id === 'private-notes')
  assert.equal(postVisible(s, post, ''), false)
  assert.equal(postVisible(s, post, 'dev'), false)
  assert.equal(communityChange(s, 'dev', { kind: 'like', id: post.id }), s)
  assert.equal(communityChange(s, 'mira', { kind: 'approve', id: 'lines', person: 'dev', yes: true }), s)
  s = communityChange(s, 'aanya', { kind: 'approve', id: 'lines', person: 'dev', yes: true })
  assert.equal(postVisible(s, post, 'dev'), true)
  s = communityChange(s, 'dev', { kind: 'membership', id: 'lines' })
  assert.equal(postVisible(s, post, 'dev'), false)
})

test('likes, saves, edits, and replies modify one canonical post', () => {
  let s = seedCommunity()
  const post = s.posts.find(p => p.id === 'midnight-thought')
  const fields = { text: 'Bring a question to Sunday.', bookId: 'midnight-copy', workId: 'midnight' }
  assert.equal(communityChange(s, 'aanya', { kind: 'edit', id: post.id, fields }), s)
  s = communityChange(s, 'mira', { kind: 'edit', id: post.id, fields })
  s = communityChange(s, 'aanya', { kind: 'like', id: post.id })
  s = communityChange(s, 'aanya', { kind: 'save', id: post.id })
  s = communityChange(s, 'aanya', { kind: 'comment', id: post.id, entry: { id: 'test', author: 'aanya', text: 'Same here.', parent: 'm1', at: post.at } })
  const result = s.posts.find(p => p.id === post.id)
  assert.equal(result.text, fields.text)
  assert.equal(result.likes.includes('aanya'), true)
  assert.equal(result.comments.at(-1).parent, 'm1')
  assert.equal(s.saves.aanya.includes(post.id), true)
  assert.ok(catalog.list().some(book => book.id === result.bookId))
})

test('moderation requires the designated demo moderator and hides a post everywhere', () => {
  let s = seedCommunity()
  const decision = { kind: 'moderate', id: 'seed-report', decision: 'Hidden' }
  assert.equal(communityChange(s, 'mira', decision), s)
  s = communityChange(s, 'aanya', decision)
  assert.equal(postVisible(s, s.posts.find(p => p.id === 'off-topic'), 'dev'), false)
  s = communityChange(s, 'aanya', { ...decision, decision: 'Restored' })
  assert.equal(postVisible(s, s.posts.find(p => p.id === 'off-topic'), 'dev'), true)
})

test('challenges log unique titles and marketplace matching uses physical listings', () => {
  let s = seedCommunity()
  const action = { kind: 'log', id: 'three', title: 'The Midnight Library' }
  assert.equal(communityChange(s, 'dev', action), s)
  s = communityChange(s, 'dev', { kind: 'enroll', id: 'three' })
  s = communityChange(s, 'dev', action)
  assert.deepEqual(s.challenges[0].participants.dev, [action.title])
  assert.equal(communityChange(s, 'dev', { ...action, title: 'the midnight library ' }), s)
  assert.equal(matchingCopies(catalog.list(), 'The Midnight Library', 'Matt Haig').length, 2)
  assert.equal(matchingCopies(catalog.list(), 'The Memory Police').length, 0)
})

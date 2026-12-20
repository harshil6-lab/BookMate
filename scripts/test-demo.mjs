import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { demoApi, demoPlan, seedDemo } from './seed-demo.mjs'

const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const options = { owner, token: 'test-token', report() {} }
const photos = new Map(demoPlan(owner).listings.map(({ image }) => [image, Uint8Array.of(255, 216, 255, 217)]))

function fixture({ roles = ['reader'], subject = owner, wrongScope = false } = {}) {
  const listings = new Map()
  const community = new Map()
  let uploads = 0
  const request = async (url, init) => {
    if (url instanceof URL) {
      assert.equal(init.headers, undefined)
      assert.equal(init.redirect, 'error')
      assert.equal(init.body.get('file').type, 'image/jpeg')
      uploads++
      return new Response(null, { status: 204 })
    }
    assert.ok(url.startsWith(demoApi + '/'))
    assert.equal(init.headers.Authorization, 'Bearer test-token')
    const path = url.slice(demoApi.length).split('?')[0]
    const data = init.body && JSON.parse(init.body)
    if (path === '/me') return Response.json({ sub: subject, roles, profile: { city: 'Pune' } })
    if (path === '/me/listings') return Response.json({ items: [...listings.values()] })
    if (path === '/me/uploads') {
      assert.deepEqual(data, { slot: 'front', contentType: 'image/jpeg', size: 4 })
      const key = `uploads/${wrongScope ? 'another-reader' : owner}/front/image.jpg`
      return Response.json({ url: 'https://demo-photos.s3.ap-south-1.amazonaws.com/', key, fields: { key, 'Content-Type': 'image/jpeg' } })
    }
    if (path === '/listings') {
      assert.ok(!listings.has(data.id), 'an existing listing must be skipped before requesting a new upload')
      assert.equal(data.copy.status, 'available')
      assert.ok(data.book.description.includes('Hackathon Demo'))
      assert.ok(Number.isInteger(data.copy.pricePaise))
      listings.set(data.id, { ...data, ownerId: owner })
      return Response.json({ id: data.id }, { status: 201 })
    }
    if (path === '/community/commands') {
      if (community.has(data.id)) assert.deepEqual(data, community.get(data.id))
      community.set(data.id, data)
      return Response.json({ id: data.id })
    }
    throw new Error('Unexpected fixture route')
  }
  return { request, listings, community, uploads: () => uploads }
}

test('demo seed is an offline dry-run by default', () => {
  const preview = JSON.parse(execFileSync(process.execPath, ['scripts/seed-demo.mjs'], { encoding: 'utf8' }))
  assert.equal(preview.mode, 'dry-run')
  assert.equal(preview.networkRequests, 0)
  assert.equal(preview.listings.length, 3)
  assert.throws(() => execFileSync(process.execPath, ['scripts/seed-demo.mjs', '--apply'], { stdio: 'pipe' }),
    error => error.stderr.toString().includes('explicit publication approval'))
})

test('same lender and batch reuse listing and community IDs after a successful run', async () => {
  const fake = fixture()
  await seedDemo({ ...options, photos, request: fake.request })
  await seedDemo({ ...options, photos, request: fake.request })
  assert.equal(fake.listings.size, 3)
  assert.equal(fake.uploads(), 3)
  assert.deepEqual([...fake.community.values()].map(record => record.kind), ['club', 'post', 'challenge'])
  assert.notEqual(demoPlan(owner, 'other-batch').listings[0].id, demoPlan(owner).listings[0].id)
})

test('deny admin and mismatched lender identities before publishing', async () => {
  for (const settings of [{ roles: ['reader', 'admin'] }, { subject: 'another-reader' }]) {
    const fake = fixture(settings)
    await assert.rejects(seedDemo({ ...options, photos, request: fake.request }), /approved non-admin demo lender/)
    assert.equal(fake.uploads(), 0)
    assert.equal(fake.listings.size + fake.community.size, 0)
  }
})

test('deny missing photos or an upload scope for another owner', async () => {
  const fake = fixture({ wrongScope: true })
  await assert.rejects(seedDemo({ ...options, photos: new Map(), request: fake.request }), /photos are required/)
  await assert.rejects(seedDemo({ ...options, photos, request: fake.request }), /unexpected upload destination or owner scope/)
  assert.equal(fake.uploads(), 0)
  assert.equal(fake.listings.size + fake.community.size, 0)
})

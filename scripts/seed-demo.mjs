import { createHash } from 'node:crypto'
import { open } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

export const demoApi = 'https://89cwqtqej8.execute-api.ap-south-1.amazonaws.com/dev'
export const demoOrigin = 'https://d1lgxn99okjsj5.cloudfront.net'
const titles = [
  { slug: 'blue-umbrella', title: 'The Blue Umbrella', authors: ['Ruskin Bond'], category: 'Fiction', pricePaise: 1200, depositPaise: 2000 },
  { slug: 'jungle-book', title: 'The Jungle Book', authors: ['Rudyard Kipling'], category: 'Literature', pricePaise: 1500, depositPaise: 2500 },
  { slug: 'letters-from-a-stoic', title: 'Letters from a Stoic', authors: ['Seneca'], category: 'Non-fiction', pricePaise: 1800, depositPaise: 3000 },
]
const label = '[BookMate Hackathon Demo]'

function stableId(owner, batch, key) {
  const digest = createHash('sha256').update(JSON.stringify([owner, batch, key])).digest('hex')
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`
}

export function demoPlan(owner = 'preview', batch = 'hackathon-v1') {
  if (!/^[a-zA-Z0-9-]{1,40}$/.test(batch)) throw new Error('Use a batch name containing up to 40 letters, digits or hyphens.')
  const listings = titles.map(({ slug, pricePaise, depositPaise, ...book }) => ({
    id: stableId(owner, batch, slug), image: slug + '.jpg', pricePaise, depositPaise,
    book: { ...book, binding: 'Paperback', language: 'English', description: `${label} Example physical copy for a supervised sandbox rental.` },
  }))
  const club = stableId(owner, batch, 'club')
  return {
    listings,
    community: [
      { kind: 'club', id: club, name: `${label} Campus Reading Circle`, text: 'Discuss one chapter at a time during the demonstration.', campus: 'Demo reading room', private: false, bookId: listings[0].id },
      { kind: 'post', id: stableId(owner, batch, 'post'), club, bookId: listings[0].id, text: `${label} What small act of kindness stood out in The Blue Umbrella?` },
      { kind: 'challenge', id: stableId(owner, batch, 'challenge'), title: `${label} Two Books This Month`, text: 'Finish two short books and record your progress.', goal: 2, period: 'month', community: true, board: false, books: listings.slice(0, 2).map(book => book.id) },
    ],
  }
}

async function readPhotos(plan, directory) {
  const entries = await Promise.all(plan.listings.map(async ({ image }) => {
    const file = await open(resolve(directory, image), 'r')
    const invalid = () => new Error(`Provide an authorized JPEG up to 2 MiB named ${image}.`)
    try {
      const { size } = await file.stat()
      if (size < 4 || size > 2 * 1024 * 1024) throw invalid()
      const bytes = Buffer.alloc(size)
      const { bytesRead } = await file.read(bytes)
      if (bytesRead !== size || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) throw invalid()
      return [image, bytes]
    } finally {
      await file.close()
    }
  }))
  return new Map(entries)
}

export async function seedDemo({ token, owner, batch, photos, request = fetch, report = console.log }) {
  if (!/^[a-f0-9-]{36}$/i.test(owner)) throw new Error('Specify the approved lender Cognito subject.')
  if (!token) throw new Error('An authenticated lender session is required.')
  const plan = demoPlan(owner, batch)
  if (plan.listings.some(({ image }) => !photos?.has(image))) throw new Error('All listing photos are required before publishing.')
  async function api(path, data) {
    const headers = { Authorization: 'Bearer ' + token, Accept: 'application/json' }
    if (data) headers['Content-Type'] = 'application/json'
    const response = await request(demoApi + path, {
      headers, method: data ? 'POST' : 'GET', body: data && JSON.stringify(data), redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) {
      const error = new Error(`BookMate API returned HTTP ${response.status} for ${path.split('?')[0]}.`)
      error.status = response.status
      throw error
    }
    return response.json()
  }

  const identity = await api('/me')
  if (identity.sub !== owner || typeof identity.profile?.city !== 'string' || !identity.profile.city ||
      !Array.isArray(identity.roles) || !identity.roles.includes('reader') || identity.roles.includes('admin')) {
    throw new Error('Sign in as the approved non-admin demo lender with a completed profile.')
  }
  async function ownedListings() {
    const owned = new Map()
    let cursor
    for (let page = 0; page < 25; page++) {
      const data = await api('/me/listings?limit=40' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''))
      if (!Array.isArray(data.items)) throw new Error('Unable to verify owned listings.')
      for (const listing of data.items) {
        if (listing.ownerId === owner) owned.set(listing.id, listing)
      }
      cursor = data.cursor
      if (!cursor) return owned
    }
    throw new Error('Listing scan reached its safe page limit before completing.')
  }
  const existing = await ownedListings()
  for (const item of plan.listings) {
    if (existing.has(item.id)) {
      report(`Kept existing listing ${item.book.title}.`)
      continue
    }
    const image = photos.get(item.image)
    const upload = await api('/me/uploads', { slot: 'front', contentType: 'image/jpeg', size: image.length })
    const destination = new URL(upload.url)
    if (destination.protocol !== 'https:' || destination.username || destination.password ||
        !/^(?:[a-z0-9.-]+\.)?s3(?:\.ap-south-1)?\.amazonaws\.com$/.test(destination.hostname) ||
        !upload.key?.startsWith(`uploads/${owner}/front/`) || upload.fields?.key !== upload.key) {
      throw new Error('The API returned an unexpected upload destination or owner scope.')
    }
    const body = new FormData()
    for (const [name, value] of Object.entries(upload.fields)) body.append(name, value)
    body.append('file', new Blob([image], { type: 'image/jpeg' }), item.image)
    const sent = await request(destination, { method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(30_000) })
    if (!sent.ok) throw new Error(`The private image upload returned HTTP ${sent.status}.`)
    try {
      await api('/listings', {
        id: item.id, book: item.book, uploads: { front: upload.key },
        copy: { status: 'available', condition: 'Good', conditionNotes: 'Example demo copy.',
          pricePaise: item.pricePaise, depositPaise: item.depositPaise, minDays: 1, maxDays: 14,
          city: identity.profile.city, pickup: 'Supervised hackathon demo handover only' },
      })
      report(`Published ${item.book.title}.`)
    } catch (error) {
      if (error.status !== 409 || !(await ownedListings()).has(item.id)) throw error
      report(`Kept concurrently created listing ${item.book.title}.`)
    }
  }
  for (const record of plan.community) {
    await api('/community/commands', record)
    report(`Confirmed demo ${record.kind}.`)
  }
}

async function credentialFromStdin() {
  if (process.stdin.isTTY) throw new Error('Use the PowerShell launcher for masked authentication.')
  process.stdin.setEncoding('utf8')
  let secret = ''
  for await (const chunk of process.stdin) {
    if (secret.length + chunk.length > 4096) throw new Error('Unexpected credential size.')
    secret += chunk
  }
  return secret.replace(/\r?\n$/, '')
}

async function main() {
  const { values } = parseArgs({ options: {
    'dry-run': { type: 'boolean' }, apply: { type: 'boolean' }, 'approve-publish': { type: 'boolean' },
    owner: { type: 'string' }, email: { type: 'string' }, 'image-dir': { type: 'string' }, batch: { type: 'string', default: 'hackathon-v1' },
  } })
  if (values.apply && values['dry-run']) throw new Error('Choose either dry-run or apply.')
  const plan = demoPlan(values.owner, values.batch)
  if (!values.apply) {
    if (values['image-dir']) await readPhotos(plan, values['image-dir'])
    console.log(JSON.stringify({ mode: 'dry-run', target: demoApi, networkRequests: 0, ...plan }, null, 2))
    return
  }
  if (!values['approve-publish'] || !values.owner || !values.email || !values['image-dir']) {
    throw new Error('Apply requires explicit publication approval, lender email and subject, and an authorized image directory.')
  }
  const pool = process.env.VITE_COGNITO_USER_POOL_ID
  const client = process.env.VITE_COGNITO_CLIENT_ID
  if (process.env.VITE_API_BASE_URL !== demoApi || !/^ap-south-1_[a-zA-Z0-9]+$/.test(pool || '') || !/^[a-z0-9]{5,128}$/.test(client || '')) {
    throw new Error('Load the approved public BookMate stack configuration before applying.')
  }
  const photos = await readPhotos(plan, values['image-dir'])
  const { Amplify } = await import('aws-amplify')
  const { fetchAuthSession, signIn, signOut } = await import('aws-amplify/auth')
  Amplify.configure({ Auth: { Cognito: { userPoolId: pool, userPoolClientId: client } } })
  const login = await signIn({ username: values.email, password: await credentialFromStdin(), options: { authFlowType: 'USER_SRP_AUTH' } })
    .catch(() => { throw new Error('Cognito sign-in failed. Check the approved lender account and credentials.') })
  if (!login.isSignedIn) throw new Error('The lender must be verified and ready for standard SRP sign-in.')
  try {
    const accessToken = (await fetchAuthSession()).tokens?.accessToken
    if (accessToken?.payload.sub !== values.owner) throw new Error('The Cognito session belongs to a different reader.')
    await seedDemo({ token: accessToken.toString(), owner: values.owner, batch: values.batch, photos })
  } finally {
    await signOut()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}

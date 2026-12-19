import { createHash } from 'node:crypto'
import { bookId, createStore } from '../src/marketplace/store.ts'
import { HttpError } from '../src/utils/http.ts'
import { bookData, copyData, id } from '../src/marketplace/validation.ts'

const examples = [
  { title: 'The Midnight Library', authors: ['Matt Haig'], category: 'Fiction' },
  { title: 'Atomic Habits', authors: ['James Clear'], category: 'Self-development' },
  { title: 'The Psychology of Money', authors: ['Morgan Housel'], category: 'Business' },
]

function required(name: string) {
  const value = process.env[name]
  if (!value) throw new Error(`Set ${name} first.`)
  return value
}

if (!process.argv.includes('--apply')) {
  console.log('Dry run. The following clearly labeled sample listings would be added as private drafts:')
  examples.forEach(book => console.log(book.title))
} else {
  const ownerId = id(required('BOOKMATE_SEED_OWNER'))
  const store = createStore({
    users: required('USERS_TABLE'), books: required('BOOKS_TABLE'), listings: required('LISTINGS_TABLE'), wishlists: required('WISHLISTS_TABLE'),
  })
  const owner = await store.profile(ownerId)
  if (!owner?.profile) throw new Error('Complete the seed owner’s BookMate profile first.')
  const now = new Date().toISOString()
  for (const example of examples) {
    const book = bookData({ ...example, description: 'Seeded demonstration listing. Confirm the copy details before publishing.' })
    const recordId = 'demo-' + createHash('sha256').update(ownerId + ':' + book.title).digest('hex').slice(0, 24)
    const copy = copyData({ status: 'draft', pricePaise: 500, depositPaise: 0, minDays: 1, maxDays: 14,
      city: owner.profile.city, pickup: '' })
    try {
      await store.saveListing({ id: recordId, ownerId, bookId: bookId(book), book, copy, version: 1, imageKeys: {}, createdAt: now, updatedAt: now })
      console.log(`Added private demo draft ${book.title}.`)
    } catch (error) {
      if (error instanceof HttpError && error.statusCode === 409) console.log(`Kept existing listing ${book.title}.`)
      else throw error
    }
  }
}

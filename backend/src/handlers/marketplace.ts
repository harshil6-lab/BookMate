import { createMediaStore } from '../marketplace/images.ts'
import { createMarketplaceHandler } from '../marketplace/router.ts'
import { createStore } from '../marketplace/store.ts'

function env(name: string) {
  const value = process.env[name]
  if (!value) throw new Error(`Missing ${name}`)
  return value
}

export const handler = createMarketplaceHandler(
  createStore({
    users: env('USERS_TABLE'),
    books: env('BOOKS_TABLE'),
    listings: env('LISTINGS_TABLE'),
    wishlists: env('WISHLISTS_TABLE'),
  }),
  createMediaStore(env('BOOK_IMAGES_BUCKET')),
)

import { createPolicy } from '../admin/policy.ts'
import { createMediaStore } from '../marketplace/images.ts'
import { createRentalHandler } from '../rentals/router.ts'
import { createRentalService } from '../rentals/service.ts'
import { createRentalStore } from '../rentals/store.ts'

function required(variable: string) {
  const value = process.env[variable]
  if (!value) throw new Error(`Missing ${variable}`)
  return value
}

export const handler = createRentalHandler(
  createRentalService(createRentalStore({
    engine: required('RENTAL_ENGINE_TABLE'), listings: required('LISTINGS_TABLE'), users: required('USERS_TABLE'),
  }), undefined, actor => createPolicy(process.env.ADMIN_TABLE).check(actor, 'rentalsOpen')),
  createMediaStore(required('BOOK_IMAGES_BUCKET')),
)

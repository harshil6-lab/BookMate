import { createBedrock } from '../ai/bedrock.ts'
import { createAiHandler } from '../ai/http.ts'
import { createAiPhotos } from '../ai/photos.ts'
import { createAiService } from '../ai/service.ts'
import { createAiStore } from '../ai/store.ts'
import { createStore } from '../marketplace/store.ts'

function required(key: string) {
  const value = process.env[key]
  if (!value) throw new Error(`Missing ${key}`)
  return value
}
function integer(key: string, minimum: number, maximum: number) {
  const value = Number(required(key))
  if (!Number.isInteger(value) || value < minimum || value > maximum) throw new Error(`Invalid ${key}`)
  return value
}
export const handler = createAiHandler(createAiService(
  createAiStore(required('AI_TABLE'), required('RENTAL_ENGINE_TABLE')),
  createStore({ users: required('USERS_TABLE'), listings: required('LISTINGS_TABLE'), wishlists: required('WISHLISTS_TABLE'),
    books: required('BOOKS_TABLE') }),
  createBedrock({ text: required('AI_TEXT_MODEL'), vision: required('AI_VISION_MODEL'),
    maxTokens: integer('AI_MAX_OUTPUT_TOKENS', 128, 1500), maxInputBytes: integer('AI_MAX_INPUT_BYTES', 3000, 16000), timeoutMs: 13500 }),
  createAiPhotos(required('BOOK_IMAGES_BUCKET')),
  { text: integer('AI_TEXT_DAILY', 1, 100), vision: integer('AI_VISION_DAILY', 1, 20) },
))

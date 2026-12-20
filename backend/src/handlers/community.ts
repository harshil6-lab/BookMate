import { createCommunityHandler } from '../community/http.ts'
import { createBedrock, redact } from '../ai/bedrock.ts'
import { moderation } from '../ai/validation.ts'
import { createAiStore } from '../ai/store.ts'
import { createStore } from '../marketplace/store.ts'
import { createMediaStore } from '../marketplace/images.ts'
import { createRealtimeStore, userKey } from '../realtime/store.ts'
import type { PrefRow } from '../realtime/model.ts'

function required(key: string) {
  const value = process.env[key]
  if (!value) throw new Error(`Missing ${key}`)
  return value
}
const realtime = createRealtimeStore(required('REALTIME_TABLE'))
const market = createStore({ users: required('USERS_TABLE'), listings: required('LISTINGS_TABLE'), books: required('BOOKS_TABLE'), wishlists: required('WISHLISTS_TABLE') })
const ai = createAiStore(required('AI_TABLE'), required('RENTAL_ENGINE_TABLE'))
const model = createBedrock({ text: required('AI_TEXT_MODEL'), vision: required('AI_TEXT_MODEL'), maxTokens: 250, maxInputBytes: 4000, timeoutMs: 12000 })
const community = createCommunityHandler({ store: createRealtimeStore(required('COMMUNITY_TABLE')), market,
  media: createMediaStore(required('BOOK_IMAGES_BUCKET')), clock: () => new Date(),
  async block(a, b) {
    if (!a || a === b) return false
    const [one, two] = await Promise.all([realtime.get<PrefRow>(userKey(a, 'PREFERENCES')), realtime.get<PrefRow>(userKey(b, 'PREFERENCES'))])
    return Boolean(one?.settings.blocked.includes(b) || two?.settings.blocked.includes(a))
  },
}, async (actor, text) => {
  const at = new Date()
  await ai.reserve(actor, at, 6, 'moderation')
  await ai.reserve(actor, at, Number(required('AI_TEXT_DAILY')), 'text')
  return moderation(await model('moderate', { surface: 'community', text: redact(text) }))
})

export const handler = (event: Parameters<typeof community.http>[0] | { source: 'aws.events' }) =>
  'source' in event && event.source === 'aws.events' ? community.remind() : community.http(event as Parameters<typeof community.http>[0])

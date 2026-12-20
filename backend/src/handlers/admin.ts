import type { APIGatewayProxyEventV2WithJWTAuthorizer, DynamoDBStreamEvent } from 'aws-lambda'
import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi'
import { createAdminHandler } from '../admin/http.ts'
import { createAdminStore } from '../admin/store.ts'
import { createAnalytics } from '../admin/analytics.ts'
import { createAdminRecords } from '../admin/records.ts'
import { createDelivery, createOperations } from '../admin/operations.ts'
import { createBedrock, redact } from '../ai/bedrock.ts'
import { createAiStore } from '../ai/store.ts'
import { moderation } from '../ai/validation.ts'
import { createPosts } from '../community/posts.ts'
import { createStore } from '../marketplace/store.ts'
import { createMediaStore } from '../marketplace/images.ts'
import { createRentalStore } from '../rentals/store.ts'
import { createRentalService } from '../rentals/service.ts'
import { createRealtimeStore } from '../realtime/store.ts'
import { createConnections } from '../realtime/connections.ts'
import { createOutboxHandler } from '../realtime/outbox.ts'
import { createMessaging } from '../realtime/service.ts'
import { HttpError } from '../utils/http.ts'

const env = (name: string) => {
  const value = process.env[name]
  if (!value) throw new Error(`Missing ${name}`)
  return value
}
const clock = () => new Date()
const tables = {
  admin: env('ADMIN_TABLE'), engine: env('RENTAL_ENGINE_TABLE'), users: env('USERS_TABLE'), listings: env('LISTINGS_TABLE'),
  realtime: env('REALTIME_TABLE'), community: env('COMMUNITY_TABLE'), ai: env('AI_TABLE'),
}
const media = createMediaStore(env('BOOK_IMAGES_BUCKET'))
const store = createAdminStore(tables)
const market = createStore({ users: tables.users, listings: tables.listings, books: env('BOOKS_TABLE'), wishlists: env('WISHLISTS_TABLE') })
const rentals = createRentalService(createRentalStore({ engine: tables.engine, users: tables.users, listings: tables.listings }))
const community = createPosts({ store: createRealtimeStore(tables.community), media, market, clock })
const ai = createAiStore(tables.ai, tables.engine)
const bedrock = createBedrock({ text: env('AI_TEXT_MODEL'), vision: env('AI_TEXT_MODEL'), maxTokens: 250, maxInputBytes: 4000, timeoutMs: 12000 })
const realtime = createRealtimeStore(tables.realtime)
const api = new ApiGatewayManagementApiClient({ endpoint: env('REALTIME_MANAGEMENT_URL'), maxAttempts: 2, requestHandler: { requestTimeout: 1500 } })
const connections = createConnections(realtime, async (id, event) => {
  await api.send(new PostToConnectionCommand({ ConnectionId: id, Data: Buffer.from(JSON.stringify(event)) }))
})
const messages = createMessaging(realtime, connections, media, { users: tables.users, rentals: tables.engine, listings: tables.listings, community: tables.community })
const outbox = createOutboxHandler(messages, connections, createDelivery(tables.admin))
const analytics = createAnalytics(store)
const operations = createOperations(store, analytics, rentals, createAdminRecords(store).settings, outbox)
const http = createAdminHandler({ store, rentals, reviewChat: messages.review, readEvidence: media.read,
  async reviewPost(command, actor, reason, key) {
    let advice: string[] | undefined
    if (command.decision === 'analysis') {
      const text = await community.moderationText(actor, true, command.id)
      if (!text) throw new HttpError(404, 'CONTENT_UNAVAILABLE', 'Reported content is unavailable.')
      const now = clock()
      await ai.reserve(actor, now, 6, 'moderation')
      await ai.reserve(actor, now, Number(env('AI_TEXT_DAILY')), 'text')
      const result = moderation(await bedrock('moderate', { surface: 'community', text: redact(text) }))
      advice = [result.classification, ...result.reasons]
    }
    const result = await community.moderate(actor, true, command.id, command.decision, reason, advice, key)
    return { ...result, advice }
  },
})

export function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer | DynamoDBStreamEvent | { source: 'aws.events' }) {
  if ('Records' in event) return analytics.stream(event)
  if ('source' in event && event.source === 'aws.events') return operations()
  return http(event as APIGatewayProxyEventV2WithJWTAuthorizer)
}

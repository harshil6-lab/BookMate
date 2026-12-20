import { createDelivery } from '../admin/operations.ts'
import { createPolicy } from '../admin/policy.ts'
import { ApiGatewayManagementApiClient, DeleteConnectionCommand, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi'
import { createMediaStore } from '../marketplace/images.ts'
import { createConnections } from '../realtime/connections.ts'
import { createMessagingHttp } from '../realtime/http.ts'
import { createOutboxHandler } from '../realtime/outbox.ts'
import { createMessaging } from '../realtime/service.ts'
import { createSocketHandler } from '../realtime/socket.ts'
import { createRealtimeStore } from '../realtime/store.ts'

function required(key: string) {
  const value = process.env[key]
  if (!value) throw new Error(`Missing ${key}`)
  return value
}
const endpoint = required('REALTIME_MANAGEMENT_URL')
const api = new ApiGatewayManagementApiClient({ endpoint, maxAttempts: 2, requestHandler: { requestTimeout: 1500 } })
const store = createRealtimeStore(required('REALTIME_TABLE'))
const connections = createConnections(store, async (id, event) => {
  await api.send(new PostToConnectionCommand({ ConnectionId: id, Data: Buffer.from(JSON.stringify(event)) }))
})
const messaging = createMessaging(store, connections, createMediaStore(required('BOOK_IMAGES_BUCKET')), {
  users: required('USERS_TABLE'), rentals: required('RENTAL_ENGINE_TABLE'), listings: required('LISTINGS_TABLE'), community: process.env.COMMUNITY_TABLE,
}, undefined, subject => createPolicy(process.env.ADMIN_TABLE).check(subject))

export const http = createMessagingHttp(messaging, connections)
export const socket = createSocketHandler(messaging, connections, async id => { await api.send(new DeleteConnectionCommand({ ConnectionId: id })) })
export const outbox = createOutboxHandler(messaging, connections, process.env.ADMIN_TABLE ? createDelivery(process.env.ADMIN_TABLE) : undefined)

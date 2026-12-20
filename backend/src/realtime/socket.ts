import type { APIGatewayProxyWebsocketEventV2 } from 'aws-lambda'
import { readConfig } from '../config/environment.ts'
import { fields, invalid } from '../marketplace/validation.ts'
import { HttpError } from '../utils/http.ts'
import { logRequest } from '../utils/logging.ts'
import type { Connections } from './connections.ts'
import { chatId, messageInput, sequence } from './http.ts'
import type { Messaging } from './service.ts'

type Authorizer = { methodArn: string; headers?: Record<string, string>; queryStringParameters?: Record<string, string>; requestContext: { connectionId: string; routeKey: string } }
function origin(headers?: Record<string, string>) { return Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === 'origin')?.[1] }

export function createConnectAuthorizer(connections: Connections, env = process.env) {
  return async (event: Authorizer) => {
    const value = origin(event.headers)
    let principalId = 'unauthorized'
    if (value && readConfig(env).allowedOrigins.has(value) && event.requestContext.routeKey === '$connect' && event.methodArn.endsWith('/$connect')) {
      try { principalId = await connections.consume(event.queryStringParameters?.ticket, value, event.requestContext.connectionId) }
      catch (error) { if (!(error instanceof HttpError)) throw error }
    }
    return { principalId, policyDocument: { Version: '2012-10-17', Statement: [{
      Action: 'execute-api:Invoke', Effect: principalId === 'unauthorized' ? 'Deny' : 'Allow', Resource: event.methodArn,
    }] } }
  }
}

export function createSocketHandler(service: Messaging, connections: Connections, close: (id: string) => Promise<void>) {
  return async (event: APIGatewayProxyWebsocketEventV2) => {
    const { connectionId, routeKey, requestId } = event.requestContext
    const auth = event.requestContext as typeof event.requestContext & { authorizer?: { principalId?: string } }
    try {
      if (routeKey === '$connect') {
        await connections.connect(connectionId, auth.authorizer?.principalId ?? '')
        return { statusCode: 200, body: '' }
      }
      if (routeKey === '$disconnect') {
        const old = await connections.remove(connectionId)
        if (old) await service.presence(old.user).catch(() => undefined)
        return { statusCode: 200, body: '' }
      }
      const actor = await connections.principal(connectionId)
      if (!event.body || Buffer.byteLength(event.body) > 8000 || event.isBase64Encoded) return invalid('Invalid WebSocket payload.')
      let incoming: unknown
      try { incoming = JSON.parse(event.body) } catch { return invalid('Invalid WebSocket payload.') }
      switch (routeKey) {
        case 'presence': {
          fields(incoming, ['action'])
          await connections.heartbeat(connectionId, actor)
          await service.presence(actor)
          break
        }
        case 'typing': {
          const input = fields(incoming, ['action', 'conversationId', 'typing'])
          if (typeof input.typing !== 'boolean') return invalid('Invalid typing status.')
          await service.typing(actor, chatId(input.conversationId), input.typing)
          break
        }
        case 'send': {
          const input = fields(incoming, ['action', 'conversationId', 'message'])
          await service.send(actor, chatId(input.conversationId), messageInput(input.message))
          break
        }
        case 'delivered': {
          const input = fields(incoming, ['action', 'conversationId', 'through'])
          await service.acknowledge(actor, chatId(input.conversationId), sequence(input.through), false)
          break
        }
        default: throw new HttpError(400, 'UNKNOWN_ACTION', 'Unsupported WebSocket action.')
      }
      return { statusCode: 200, body: '' }
    } catch (error) {
      const status = error instanceof HttpError ? error.statusCode : 500
      if (error instanceof HttpError && error.code === 'INVALID_TICKET') await close(connectionId).catch(() => undefined)
      logRequest(requestId, routeKey, status)
      return { statusCode: status, body: '' }
    }
  }
}

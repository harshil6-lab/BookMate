import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { readConfig } from '../config/environment.ts'
import { maxImageBytes, uploadType } from '../marketplace/images.ts'
import { fields, id, invalid, number, text } from '../marketplace/validation.ts'
import { requirePrincipal, requireRole, type Principal } from '../middleware/authorization.ts'
import { corsHeaders } from '../middleware/cors.ts'
import { errorResponse, HttpError, json } from '../utils/http.ts'
import { logRequest } from '../utils/logging.ts'
import { body, choose, required } from '../rentals/input.ts'
import type { Connections } from './connections.ts'
import { categories, type MessageInput } from './model.ts'
import { changeCategory, denied, type Messaging } from './service.ts'

export const chatId = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value) ? value : invalid('Invalid conversation ID.')
const checkedBool = (input: unknown) => typeof input === 'boolean' ? input : invalid('Expected a boolean.')
const toggle = (values: string[], id: string, enabled: boolean) => [...values.filter(value => value !== id), ...(enabled ? [id] : [])]
export const sequence = (input: unknown) => number(input, 'message sequence', 0, Number.MAX_SAFE_INTEGER)

export function messageInput(input: unknown): MessageInput {
  const data = fields(input, ['id', 'text', 'image', 'bookId'])
  const key = id(data.id)
  if (key.length < 16) return invalid('Supply a unique message ID.')
  const message = text(data.text, 'message', 1500) ?? ''
  const image = data.image === undefined ? undefined : fields(data.image, ['src', 'name'])
  const bookId = data.bookId === undefined ? undefined : id(data.bookId)
  if (!message && !image && !bookId) return invalid('Add a message, photograph, or published listing.')
  return { id: key, text: message, bookId, image: image && { src: required(image.src, 'upload key', 300), name: required(image.name, 'image name', 150) } }
}

type Event = APIGatewayProxyEventV2WithJWTAuthorizer
export function createMessagingHttp(service: Messaging, connections: Connections, env = process.env) {
  return async (event: Event) => {
    const route = event?.routeKey ?? 'unknown'
    const requestId = event?.requestContext?.requestId
    let headers: Record<string, string> = { vary: 'Origin' }
    try {
      if (event.version !== '2.0' || !event.headers || !route.startsWith(`${event.requestContext?.http?.method} `)) return invalid('Invalid HTTP API request.')
      const config = readConfig(env)
      const origin = event.headers.origin ?? ''
      headers = corsHeaders(origin, config.allowedOrigins)
      const principal = requirePrincipal(event, { issuer: env.COGNITO_ISSUER!, clientId: env.COGNITO_CLIENT_ID! })
      const result = await run(event, principal, origin, config.allowedOrigins)
      logRequest(requestId, route, 200)
      return json(200, result, headers)
    } catch (error) {
      const result = errorResponse(error, requestId, headers)
      logRequest(requestId, route, result.statusCode)
      return result
    }
  }
  async function run(event: Event, principal: Principal, origin: string, origins: ReadonlySet<string>) {
    const actor = principal.sub
    const chat = () => chatId(event.pathParameters?.id)
    switch (event.routeKey) {
      case 'POST /realtime/ticket':
        if (!origins.has(origin)) throw denied()
        return connections.issue(actor, origin, Number(event.requestContext.authorizer.jwt.claims.exp))
      case 'GET /conversations': return service.list(actor)
      case 'POST /conversations': {
        const data = fields(body(event), ['kind', 'target', 'name', 'bookId', 'id'])
        const kind = choose(data.kind, ['rental', 'reader', 'group', 'club'], 'conversation type')
        fields(data, kind === 'group' ? ['kind', 'name', 'id'] : kind === 'rental' || kind === 'club' ? ['kind', 'target'] : ['kind', 'target', 'bookId'])
        return service.create(actor, { kind, target: kind === 'group' ? undefined : id(data.target),
          name: kind === 'group' ? required(data.name, 'group name', 80) : undefined,
          id: kind === 'group' ? id(data.id) : undefined, bookId: data.bookId === undefined ? undefined : id(data.bookId) })
      }
      case 'GET /conversations/{id}/messages': {
        const { cursor, limit } = event.queryStringParameters ?? {}
        if (cursor && !/^MESSAGE#\d{16}$/.test(cursor)) return invalid('Invalid message cursor.')
        return service.messages(actor, chat(), cursor, limit === undefined ? 30 : number(Number(limit), 'page size', 1, 50))
      }
      case 'POST /conversations/{id}/messages': return service.send(actor, chat(), messageInput(body(event)))
      case 'POST /conversations/{id}/read': {
        const data = fields(body(event), ['through', 'deliveredOnly'])
        return service.acknowledge(actor, chat(), sequence(data.through), !data.deliveredOnly)
      }
      case 'POST /conversations/{id}/members': {
        const data = fields(body(event), ['action', 'target'])
        const action = choose(data.action, ['invite', 'accept', 'leave'], 'membership action')
        return service.membership(actor, chat(), action, action === 'invite' ? id(data.target) : undefined)
      }
      case 'POST /conversations/{id}/uploads': {
        const data = fields(body(event), ['contentType', 'size'])
        return service.upload(actor, chat(), uploadType(data.contentType), number(data.size, 'photo size', 1, maxImageBytes))
      }
      case 'POST /conversations/{id}/report': {
        const data = fields(body(event), ['target', 'reason'])
        const reason = required(data.reason, 'report reason', 600)
        if (reason.length < 8) return invalid('Write at least eight characters.')
        return service.report(actor, chat(), id(data.target), reason)
      }
      case 'PATCH /realtime/preferences': {
        const data = fields(body(event), ['kind', 'target', 'enabled'])
        const enabled = checkedBool(data.enabled)
        switch (choose(data.kind, ['block', 'mute', 'notice', 'watch', 'hidePresence', 'hideReadReceipts'], 'preference')) {
          case 'block': return service.block(actor, id(data.target), enabled)
          case 'mute': return service.mute(actor, chatId(data.target), enabled)
          case 'notice': return service.preferences(actor, settings => ({ ...settings,
            disabled: changeCategory(settings.disabled, choose(data.target, categories, 'category'), enabled) }))
          case 'watch': return service.preferences(actor, settings => ({ ...settings, watched: toggle(settings.watched, id(data.target), enabled) }))
          case 'hidePresence':
            await service.preferences(actor, settings => ({ ...settings, hidePresence: enabled }))
            await service.presence(actor).catch(() => undefined)
            return { updated: true }
          case 'hideReadReceipts': return service.preferences(actor, settings => ({ ...settings, hideReadReceipts: enabled }))
        }
      }
      case 'GET /realtime-admin/reports':
        requireRole(principal, 'admin')
        return service.reports()
      case 'POST /realtime-admin/reports/{id}/review':
        requireRole(principal, 'admin')
        return service.review(id(event.pathParameters?.id), actor)
      case 'GET /notifications': return service.notices(actor)
      case 'PATCH /notifications/{id}': {
        const value = event.pathParameters?.id
        if (!value || !/^[a-zA-Z0-9_:-]{1,120}$/.test(value)) return invalid('Invalid notification ID.')
        return service.markNotice(actor, value, checkedBool(fields(body(event), ['read']).read))
      }
      case 'POST /notifications/read-all': return service.markAll(actor)
      default: throw new HttpError(404, 'NOT_FOUND', 'Route not found.')
    }
  }
}

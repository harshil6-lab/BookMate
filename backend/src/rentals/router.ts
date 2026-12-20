import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { readConfig } from '../config/environment.ts'
import { trustSummary, type Evidence } from '../domain/trustModel.ts'
import { maxImageBytes, uploadType, type MediaStore } from '../marketplace/images.ts'
import { fields, id, number } from '../marketplace/validation.ts'
import { requirePrincipal, type Principal } from '../middleware/authorization.ts'
import { corsHeaders } from '../middleware/cors.ts'
import { errorResponse, HttpError, json } from '../utils/http.ts'
import { logRequest } from '../utils/logging.ts'
import { body, choose, financeCommand, idempotencyKey, parseCommand, rentalIntent } from './input.ts'
import type { RentalRow } from './records.ts'
import { agreement, forbidden, missing, roleFor, visibleRental, type RentalService } from './service.ts'

type Event = APIGatewayProxyEventV2WithJWTAuthorizer
type Slot = 'before' | 'after' | 'dispute'

export function createRentalHandler(service: RentalService, media: MediaStore, env = process.env, clock = () => new Date()) {
  const scope = (id: string, actor: string) => `rentals/${id}/${actor}`
  const link = async (p: Evidence) => ({ ...p, src: await media.read(p.src) })
  async function view(row: RentalRow, principal: Principal) {
    const rental = visibleRental(row, principal, clock())
    const condition = rental.condition && { ...rental.condition }
    for (const phase of ['before', 'after'] as const) {
      const report = condition?.[phase]
      if (report) condition![phase] = { ...report, photos: await Promise.all(report.photos.map(link)) }
    }
    return { ...rental, condition }
  }
  async function cases(row: RentalRow) {
    return Promise.all(row.cases.map(async item => ({ ...item, evidence: await Promise.all(item.evidence.map(link)) })))
  }
  async function handle(event: Event, principal: Principal) {
    const route = event.routeKey
    const rentalId = () => id(event.pathParameters?.id)
    const key = () => idempotencyKey(event.headers['idempotency-key'])
    switch (route) {
      case 'GET /rental-admin/disputes': {
        const rows = await service.disputes(principal)
        return { rentals: await Promise.all(rows.map(row => view(row, principal))), cases: (await Promise.all(rows.map(cases))).flat() }
      }
      case 'GET /rentals': {
        const model = await service.own(principal)
        const rentals = await Promise.all(model.rows.map(row => view(row, principal)))
        return { sandbox: true, today: model.today, rentals, account: model.account, cases: (await Promise.all(model.rows.map(cases))).flat(),
          trust: trustSummary(rentals, principal.sub) }
      }
      case 'POST /rentals/quote': return service.quote(principal, rentalIntent(body(event)))
      case 'POST /rentals': return service.create(principal, key(), rentalIntent(body(event)))
      case 'GET /rentals/{id}': {
        const row = await service.get(principal, rentalId(), true)
        return { sandbox: true, rental: await view(row, principal), cases: await cases(row), agreement: agreement(row) }
      }
      case 'GET /rentals/{id}/invoices/{ref}': return service.invoice(principal, rentalId(), id(event.pathParameters?.ref))
      case 'POST /rentals/{id}/uploads': {
        const data = fields(body(event), ['slot', 'contentType', 'size'])
        const slot = choose(data.slot, ['before', 'after', 'dispute'] as const, 'evidence slot')
        const row = await service.get(principal, rentalId())
        if (slot !== 'dispute' && roleFor(row.rental, principal.sub) !== 'lender') throw forbidden()
        if (slot === 'before' && !['PAID', 'READY_FOR_HANDOVER'].includes(row.rental.status) ||
          slot === 'after' && row.rental.status !== 'RETURN_REQUESTED' || slot === 'dispute' && !canAttachDispute(row)) {
          throw new HttpError(409, 'CONFLICT', 'Evidence cannot be uploaded in this rental state.')
        }
        return media.authorize(scope(row.rental.id, principal.sub), slot, uploadType(data.contentType), number(data.size, 'image size', 1, maxImageBytes))
      }
      case 'POST /rentals/{id}/commands': {
        const rental = rentalId()
        const persist = (photos: Evidence[], slot: Slot) => Promise.all(photos.map(async photo => ({
          ...photo, src: await media.publish(scope(rental, principal.sub), slot, photo.src),
        })))
        return service.command(principal, key(), rental, parseCommand(body(event), rental), persist)
      }
      case 'POST /rental-finance/commands': {
        const input = financeCommand(body(event))
        if (input.kind === 'completePayout') throw forbidden()
        return service.finance(principal, key(), input)
      }
      default: throw missing()
    }
  }

  return async (event: Event) => {
    const requestId = event?.requestContext?.requestId
    const route = event?.routeKey ?? 'unknown'
    let headers: Record<string, string> = { vary: 'Origin' }
    try {
      if (event?.version !== '2.0' || !event.headers || !route.startsWith(`${event.requestContext?.http?.method} `)) {
        throw new HttpError(400, 'INVALID_REQUEST', 'Invalid HTTP API request.')
      }
      headers = corsHeaders(event.headers.origin, readConfig(env).allowedOrigins)
      const principal = requirePrincipal(event, { issuer: env.COGNITO_ISSUER!, clientId: env.COGNITO_CLIENT_ID! })
      const result = await handle(event, principal)
      logRequest(requestId, route, 200)
      return json(200, result, headers)
    } catch (error) {
      const result = errorResponse(error, requestId, headers)
      logRequest(requestId, route, result.statusCode)
      return result
    }
  }
}
const canAttachDispute = (row: RentalRow) => !['REQUESTED', 'REJECTED', 'CANCELLED', 'COMPLETED', 'DISPUTED'].includes(row.rental.status)

import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { readConfig } from '../config/environment.ts'
import { bookCategories } from '../marketplace/model.ts'
import { fields, id, invalid, isbn, number, text } from '../marketplace/validation.ts'
import { corsHeaders } from '../middleware/cors.ts'
import { requirePrincipal } from '../middleware/authorization.ts'
import { errorResponse, HttpError, json } from '../utils/http.ts'
import { logRequest } from '../utils/logging.ts'
import { body, choose, required } from '../rentals/input.ts'
import type { Filters, Preferences } from './contracts.ts'
import type { AiService } from './service.ts'
import { date } from './validation.ts'

type Event = APIGatewayProxyEventV2WithJWTAuthorizer
const optionalNumber = (value: unknown, label: string, minimum: number, maximum: number) =>
  value === undefined ? undefined : number(value, label, minimum, maximum)
const bool = (value: unknown) => typeof value === 'boolean' ? value : invalid('Expected a boolean.')
const items = <T,>(value: unknown, maximum: number, parse: (item: unknown) => T): T[] => {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > maximum) return invalid('Too many values.')
  return [...new Set(value.map(parse))]
}

export function preferencesInput(value: unknown): Preferences {
  const data = fields(value, ['enabled', 'interests', 'authors', 'categories', 'city', 'budgetPaise', 'bookshelf'])
  return { enabled: bool(data.enabled), interests: items(data.interests, 8, value => required(value, 'interest', 80)),
    authors: items(data.authors, 8, value => required(value, 'author', 80)),
    categories: items(data.categories, 8, value => choose(value, bookCategories, 'genre')),
    city: text(data.city, 'city', 60), budgetPaise: optionalNumber(data.budgetPaise, 'budget in paise', 0, 10_000_000),
    bookshelf: items(data.bookshelf, 20, id) }
}
export function filtersInput(value: unknown): Filters {
  if (value === undefined) return {}
  const data = fields(value, ['budgetPaise', 'days', 'city', 'author', 'language', 'level', 'category', 'start'])
  const parsed: Filters = {
    city: text(data.city, 'city', 60), author: text(data.author, 'author', 100), language: text(data.language, 'language', 40),
    category: data.category === undefined ? undefined : choose(data.category, bookCategories, 'genre'),
    level: data.level === undefined ? undefined : choose(data.level, ['beginner', 'intermediate', 'advanced'], 'reading level'),
    budgetPaise: optionalNumber(data.budgetPaise, 'budget in paise', 0, 10_000_000), perDay: data.budgetPaise === undefined ? undefined : false, days: optionalNumber(data.days, 'days', 1, 60),
    start: data.start === undefined ? undefined : date(data.start) ? String(data.start) : invalid('Choose a valid pickup date.'),
  }
  return Object.fromEntries(Object.entries(parsed).filter(([, value]) => value !== undefined))
}
export function createAiHandler(service: AiService, env = process.env) {
  return async (event: Event) => {
    const route = event?.routeKey ?? 'unknown'
    const requestId = event?.requestContext?.requestId
    let headers: Record<string, string> = { vary: 'Origin' }
    try {
      if (event.version !== '2.0' || !event.headers || !route.startsWith(`${event.requestContext?.http?.method} `)) return invalid('Invalid HTTP API request.')
      headers = corsHeaders(event.headers.origin, readConfig(env).allowedOrigins)
      if (event.body && Buffer.byteLength(event.body) > 12_000) throw new HttpError(413, 'AI_INPUT_LIMIT', 'Reduce the request size.')
      const { sub } = requirePrincipal(event, { issuer: env.COGNITO_ISSUER!, clientId: env.COGNITO_CLIENT_ID! })
      const value = await handle(event, sub)
      logRequest(requestId, route, 200)
      return json(200, value, headers)
    } catch (error) {
      const response = errorResponse(error, requestId, headers)
      logRequest(requestId, route, response.statusCode)
      return response
    }
  }
  async function handle(event: Event, user: string) {
    switch (event.routeKey) {
      case 'GET /ai/concierge/history': return service.history(user)
      case 'DELETE /ai/concierge/history': return service.clearHistory(user)
      case 'POST /ai/concierge': {
        const data = fields(body(event), ['prompt', 'filters', 'id'])
        return service.concierge(user, required(data.prompt, 'question', 800), filtersInput(data.filters), data.id === undefined ? undefined : id(data.id))
      }
      case 'GET /ai/preferences': return service.preferences(user)
      case 'PATCH /ai/preferences': return service.savePreferences(user, preferencesInput(body(event)))
      case 'DELETE /ai/preferences': return service.deletePreferences(user)
      case 'POST /ai/recommendations': {
        const data = fields(body(event), ['bookshelf'])
        return service.recommendations(user, items(data.bookshelf, 20, id))
      }
      case 'POST /ai/listing-analysis': {
        const data = fields(body(event), ['front', 'spine', 'back'])
        const photos = Object.fromEntries(Object.entries(data).map(([slot, key]) => [slot, required(key, 'upload key', 220)]))
        if (!Object.keys(photos).length) return invalid('Attach at least one cover, spine, or back photograph.')
        return service.listing(user, photos)
      }
      case 'POST /ai/price-advice': {
        const data = fields(body(event), ['title', 'author', 'isbn', 'category', 'city', 'condition', 'days', 'listingId'])
        return service.price(user, { title: text(data.title, 'title', 120), author: text(data.author, 'author', 100), isbn: isbn(data.isbn),
          category: choose(data.category, bookCategories, 'genre'), city: required(data.city, 'city', 60), condition: text(data.condition, 'condition', 100),
          days: number(data.days, 'rental duration', 1, 60), listingId: data.listingId === undefined ? undefined : id(data.listingId) })
      }
      case 'POST /ai/condition-analysis': return service.condition(user, id(fields(body(event), ['rentalId']).rentalId))
      case 'POST /ai/moderation': {
        const data = fields(body(event), ['surface', 'text'])
        return service.moderate(user, choose(data.surface, ['listing', 'review', 'community'], 'content type'), required(data.text, 'content', 1800))
      }
      default: throw new HttpError(404, 'NOT_FOUND', 'Route not found.')
    }
  }
}

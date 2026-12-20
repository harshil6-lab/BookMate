import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { createPolicy } from '../admin/policy.ts'
import { readConfig } from '../config/environment.ts'
import { uploadType, maxImageBytes } from '../marketplace/images.ts'
import { fields, id, invalid, number, text } from '../marketplace/validation.ts'
import { requirePrincipal, type Principal } from '../middleware/authorization.ts'
import { corsHeaders } from '../middleware/cors.ts'
import { errorResponse, HttpError, json } from '../utils/http.ts'
import { logRequest } from '../utils/logging.ts'
import { body, choose, required } from '../rentals/input.ts'
import type { Moderation } from '../ai/contracts.ts'
import { createActivities } from './activities.ts'
import { createClubs } from './clubs.ts'
import { denied, type Context } from './core.ts'
import { createPosts, type PostInput } from './posts.ts'

type Event = APIGatewayProxyEventV2WithJWTAuthorizer
const bool = (value: unknown) => typeof value === 'boolean' ? value : invalid('Expected a boolean.')
const optionalId = (value: unknown) => value === undefined ? undefined : id(value)
const date = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value ? value : invalid('Choose a valid date.')
const parseEventTime = (value: unknown) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) || !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value) return invalid('Choose a valid event time with timezone.')
  return value
}
const ids = (value: unknown, maximum: number) => value === undefined ? []
  : Array.isArray(value) && value.length <= maximum ? [...new Set(value.map(id))] : invalid('Too many identifiers.')
function cursor(value: string | undefined, prefix: string) {
  if (value && (!value.startsWith(prefix) || value.length > 120 || !/^[a-zA-Z0-9_#.:+-]+$/.test(value))) return invalid('Invalid page cursor.')
  return value
}
const postFields = ['text', 'club', 'bookId', 'upload', 'request']
export function postInput(data: Record<string, unknown>): PostInput {
  const request = data.request === undefined ? undefined : fields(data.request, ['title', 'author'])
  return { text: required(data.text, 'post', 1500), club: optionalId(data.club), bookId: optionalId(data.bookId),
    upload: data.upload === null ? null : text(data.upload, 'upload key', 230), request: request && { title: required(request.title, 'book title', 120), author: text(request.author, 'author', 100) ?? '' } }
}
export function createCommunityHandler(context: Context, analyze: (actor: string, text: string) => Promise<Moderation>, env = process.env) {
  const posts = createPosts(context)
  const clubs = createClubs(context)
  const activities = createActivities(context)
  async function handle(event: Event, principal: Principal) {
    const actor = principal.sub
    const admin = principal.roles.includes('admin')
    const query = event.queryStringParameters ?? {}
    if (event.routeKey === 'GET /community') {
      const specificClub = optionalId(query.club)
      const section = query.section === undefined ? 'all' : choose(query.section, ['all', 'club', 'account', 'feed', 'challenges', 'reports'], 'community section')
      const browse = section === 'all' || section === 'feed'
      const [groups, challenges, following, saved, leaderboard] = await Promise.all([
        section === 'challenges' || section === 'reports' ? [] : clubs.list(actor, specificClub),
        browse || section === 'challenges' ? activities.listChallenges(actor, optionalId(query.challenge)) : [],
        browse ? posts.following(actor) : [], browse ? posts.saved(actor) : [], section === 'challenges' ? activities.leaderboard(actor) : false,
      ])
      const person = await posts.person(actor)
      const people = await Promise.all([...new Set([actor, ...(query.author ? [id(query.author)] : []),
        ...groups.flatMap(group => [...group.members, ...group.pending]).slice(0, 36), ...challenges.flatMap(item => item.counts?.map(entry => entry.id) ?? []).slice(0, 30),
        ...following.map(item => item.sk.slice(7))])].map(id => id === actor ? person : posts.person(id)))
      return { clubs: groups, challenges, people: people.filter(Boolean), leaderboard, reports: section === 'reports' || query.post || section === 'all' ? await posts.cases(actor) : [],
        events: specificClub ? await activities.listEvents(actor, [specificClub]) : [],
        follows: { [actor]: following.map(item => item.sk.slice(7)) }, saves: { [actor]: saved.map(item => item.sk.slice(5)) } }
    }
    if (event.routeKey === 'GET /community/feed') {
      const feed = query.post ? { posts: [await posts.one(actor, id(query.post))], cursor: undefined }
        : await posts.feed(actor, { club: optionalId(query.club), author: optionalId(query.author), cursor: cursor(query.cursor, 'POST#'), work: optionalId(query.work),
          mode: query.mode === undefined ? undefined : choose(query.mode, ['latest', 'following', 'saved', 'personalized'], 'feed mode') })
      const ids = [...new Set(feed.posts.flatMap(item => [item.author, ...item.comments.map(entry => entry.author)]))]
      const people = (await Promise.all(ids.slice(0, 50).map(posts.person))).filter(Boolean)
      return { ...feed, people }
    }
    if (event.routeKey === 'GET /community/posts/{id}/comments') {
      const page = await posts.comments(actor, id(event.pathParameters?.id), cursor(query.cursor, 'COMMENT#'))
      const people = (await Promise.all([...new Set(page.items.map(item => item.author))].map(posts.person))).filter(Boolean)
      return { ...page, people }
    }
    if (event.routeKey === 'GET /community/moderation') return posts.moderation(actor, admin, optionalId(query.club), cursor(query.cursor, 'REPORT#'))
    if (event.routeKey === 'POST /community/uploads') {
      await createPolicy(env.ADMIN_TABLE).check(actor)
      const data = fields(body(event), ['contentType', 'size'])
      return posts.upload(actor, uploadType(data.contentType), number(data.size, 'image size', 1, maxImageBytes))
    }
    if (event.routeKey !== 'POST /community/commands') throw new HttpError(404, 'NOT_FOUND', 'Route not found.')
    const raw = body(event)
    const known = ['post', 'edit', 'delete', 'resolve', 'like', 'save', 'follow', 'comment', 'editComment', 'deleteComment', 'report', 'moderate',
      'club', 'membership', 'reading', 'challenge', 'enroll', 'complete', 'event', 'cancelEvent', 'rsvp', 'privacy'] as const
    const kind = choose(fields(raw, ['kind', 'id', ...postFields, 'enabled', 'parent', 'comment', 'reason', 'decision', 'action', 'target',
      'role', 'name', 'campus', 'private', 'listingId', 'title', 'goal', 'end', 'board', 'period', 'books', 'community', 'startsAt', 'mode', 'category', 'place', 'capacity']).kind, known, 'command')
    const input = (allowed: string[]) => fields(raw, ['kind', ...allowed])
    if (['post', 'comment', 'like', 'follow', 'club', 'challenge', 'event'].includes(kind)) await createPolicy(env.ADMIN_TABLE).check(actor)
    switch (kind) {
      case 'post': case 'edit': {
        const data = input(['id', ...postFields])
        return kind === 'post' ? posts.create(actor, id(data.id), postInput(data)) : posts.change(actor, id(data.id), kind, postInput(data))
      }
      case 'delete': case 'resolve': return posts.change(actor, id(input(['id']).id), kind)
      case 'like': case 'save': case 'follow': {
        const data = input(['id', 'enabled'])
        const target = id(data.id)
        const enabled = bool(data.enabled)
        return kind === 'like' ? posts.react(actor, target, enabled) : kind === 'save' ? posts.save(actor, target, enabled) : posts.follow(actor, target, enabled)
      }
      case 'comment': {
        const data = input(['id', 'comment', 'text', 'parent'])
        return posts.comment(actor, id(data.id), { id: id(data.comment), text: required(data.text, 'comment', 700), parent: optionalId(data.parent) })
      }
      case 'editComment': case 'deleteComment': {
        const data = input(['id', 'comment', ...(kind === 'editComment' ? ['text'] : [])])
        return posts.editComment(actor, id(data.id), id(data.comment), kind === 'editComment' ? required(data.text, 'comment', 700) : undefined)
      }
      case 'report': {
        const data = input(['id', 'reason', 'comment'])
        return posts.report(actor, id(data.id), required(data.reason, 'reason', 600), optionalId(data.comment))
      }
      case 'moderate': {
        const data = input(['id', 'decision', 'reason'])
        const report = id(data.id)
        const decision = choose(data.decision, ['Dismissed', 'Hidden', 'Restored', 'appeal', 'analysis', 'Upheld'], 'moderation action')
        const reason = required(data.reason, 'reason', 600)
        if (decision === 'analysis') {
          const content = await posts.moderationText(actor, admin, report)
          if (!content) throw denied()
          const finding = await analyze(actor, content)
          await posts.moderate(actor, admin, report, decision, reason, [finding.classification, ...finding.reasons])
          return finding
        }
        return posts.moderate(actor, admin, report, decision, reason)
      }
      case 'club': {
        const data = input(['id', 'name', 'text', 'campus', 'private', 'bookId'])
        return clubs.create(actor, id(data.id), { name: required(data.name, 'name', 100), text: required(data.text, 'description', 700), campus: text(data.campus, 'campus', 100) ?? '',
          private: bool(data.private), bookId: optionalId(data.bookId) })
      }
      case 'membership': {
        const data = input(['id', 'action', 'target', 'role'])
        const action = choose(data.action, ['join', 'leave', 'invite', 'accept', 'reject', 'approve', 'remove', 'role', 'transfer'], 'membership action')
        return clubs.membership(actor, id(data.id), action, optionalId(data.target), data.role === undefined ? undefined : choose(data.role, ['moderator', 'member'], 'club role'))
      }
      case 'reading': {
        const data = input(['id', 'listingId', 'enabled'])
        return clubs.reading(actor, id(data.id), id(data.listingId), bool(data.enabled))
      }
      case 'challenge': {
        const data = input(['id', 'title', 'text', 'goal', 'end', 'board', 'period', 'books', 'community'])
        const period = choose(data.period, ['custom', 'month', 'year'], 'time period')
        const community = bool(data.community)
        return activities.createChallenge(actor, id(data.id), { title: required(data.title, 'title', 100), text: required(data.text, 'description', 600),
          goal: number(data.goal, 'goal', 1, 100), end: period === 'custom' ? date(data.end) : undefined,
          community, board: bool(data.board) && community, period, books: ids(data.books, 20) })
      }
      case 'enroll': return activities.enroll(actor, id(input(['id']).id))
      case 'complete': {
        const data = input(['id', 'listingId'])
        return activities.complete(actor, id(data.id), id(data.listingId))
      }
      case 'event': {
        const data = input(['id', 'club', 'title', 'startsAt', 'mode', 'category', 'place', 'capacity'])
        const mode = choose(data.mode, ['online', 'in_person'], 'event mode')
        const place = required(data.place, 'meeting place or secure link', 250)
        if (mode === 'online') {
          try { const url = new URL(place); if (url.protocol !== 'https:' || url.username || url.password) throw new Error() }
          catch { return invalid('Enter a valid HTTPS meeting link.') }
        }
        return activities.putEvent(actor, { id: id(data.id), club: id(data.club), title: required(data.title, 'event title', 100), startsAt: parseEventTime(data.startsAt),
          mode, kind: choose(data.category, ['meeting', 'discussion', 'exchange'], 'event type'), place, capacity: number(data.capacity, 'capacity', 1, 12) })
      }
      case 'cancelEvent': return activities.cancel(actor, id(input(['id']).id))
      case 'rsvp': { const data = input(['id', 'enabled']); return activities.rsvp(actor, id(data.id), bool(data.enabled)) }
      case 'privacy': return activities.changePrivacy(actor, bool(input(['enabled']).enabled))
    }
  }
  return {
    async http(event: Event) {
      const route = event?.routeKey ?? 'unknown'
      const requestId = event?.requestContext?.requestId
      let headers: Record<string, string> = { vary: 'Origin' }
      try {
        if (event.version !== '2.0' || !event.headers || !route.startsWith(`${event.requestContext?.http?.method} `)) return invalid('Invalid HTTP API request.')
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
    },
    remind: activities.remind,
  }
}

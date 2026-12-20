import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { HttpError } from '../utils/http.ts'

export type Role = 'reader' | 'admin'
export type Principal = { sub: string; roles: Role[] }
export const selfServiceScope = 'aws.cognito.signin.user.admin'

function groups(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string')
  if (typeof value !== 'string') return []
  const claim = value.trim()
  if (claim.startsWith('[') && claim.endsWith(']')) {
    try { return groups(JSON.parse(claim) as unknown) }
    catch {
      const plain = claim.slice(1, -1).split(',').map(group => group.trim())
      return plain.every(group => /^[a-zA-Z0-9_.-]+$/.test(group)) ? plain : []
    }
  }
  return claim.split(',').map(group => group.trim())
}

export function requirePrincipal(event: APIGatewayProxyEventV2WithJWTAuthorizer, config: { issuer: string; clientId: string }): Principal {
  const jwt = event.requestContext?.authorizer?.jwt
  const claims = jwt?.claims
  const expires = Number(claims?.exp)
  if (!config.issuer || !config.clientId || !claims || claims.token_use !== 'access' || claims.iss !== config.issuer || claims.client_id !== config.clientId
    || typeof claims.sub !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(claims.sub)
    || !Number.isSafeInteger(expires) || expires <= Math.floor(Date.now() / 1000)) {
    throw new HttpError(401, 'UNAUTHORIZED', 'A valid Cognito access token is required.')
  }
  if (!jwt.scopes?.includes(selfServiceScope)) {
    throw new HttpError(403, 'FORBIDDEN', 'This access token cannot access the reader API.')
  }
  const roles: Role[] = ['reader']
  if (groups(claims['cognito:groups']).includes('Admin')) roles.push('admin')
  return { sub: claims.sub, roles }
}

export function requireRole(principal: Principal, role: Role) {
  if (!principal.roles.includes(role)) throw new HttpError(403, 'FORBIDDEN', 'This role is required for the requested operation.')
}

import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { readConfig } from '../config/environment.ts'
import { requirePrincipal } from '../middleware/authorization.ts'
import { corsHeaders } from '../middleware/cors.ts'
import { errorResponse, json, validateRoute } from '../utils/http.ts'
import { logRequest } from '../utils/logging.ts'

const route = 'GET /me'

export function createMeHandler(env: NodeJS.ProcessEnv = process.env) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const requestId = event?.requestContext?.requestId
    let headers: Record<string, string> = { vary: 'Origin' }
    try {
      const { allowedOrigins } = readConfig(env)
      headers = corsHeaders(event?.headers?.origin, allowedOrigins)
      validateRoute(event, 'GET', '/me')
      const issuer = env.COGNITO_ISSUER
      const clientId = env.COGNITO_CLIENT_ID
      if (!issuer || !clientId) throw new Error('Missing Cognito authorizer configuration')
      const principal = requirePrincipal(event, { issuer, clientId })
      logRequest(requestId, route, 200)
      return json(200, principal, headers)
    } catch (error) {
      const response = errorResponse(error, requestId, headers)
      logRequest(requestId, route, response.statusCode)
      return response
    }
  }
}

export const handler = createMeHandler()

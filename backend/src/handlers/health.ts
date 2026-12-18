import type { APIGatewayProxyEventV2 } from 'aws-lambda'
import { apiVersion, application, readConfig } from '../config/environment.ts'
import { corsHeaders } from '../middleware/cors.ts'
import { errorResponse, json, validateRoute } from '../utils/http.ts'
import { logRequest } from '../utils/logging.ts'

const route = 'GET /health'

export function createHealthHandler(env: NodeJS.ProcessEnv = process.env) {
  return async (event: APIGatewayProxyEventV2) => {
    const requestId = event?.requestContext?.requestId
    let headers: Record<string, string> = { vary: 'Origin' }
    try {
      const { allowedOrigins } = readConfig(env)
      headers = corsHeaders(event?.headers?.origin, allowedOrigins)
      validateRoute(event, 'GET', '/health')
      logRequest(requestId, route, 200)
      return json(200, { application, apiVersion, status: 'ok' }, headers)
    } catch (error) {
      const response = errorResponse(error, requestId, headers)
      logRequest(requestId, route, response.statusCode)
      return response
    }
  }
}

export const handler = createHealthHandler()

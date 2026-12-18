export function logRequest(requestId: string | undefined, route: string, statusCode: number) {
  const entry = { level: statusCode >= 500 ? 'error' : 'info', event: 'http_request', requestId, route, statusCode }
  if (statusCode >= 500) console.error(entry)
  else console.info(entry)
}

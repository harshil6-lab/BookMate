export function corsHeaders(origin: string | undefined, allowedOrigins: ReadonlySet<string>): Record<string, string> {
  const headers: Record<string, string> = { vary: 'Origin', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' }
  return origin && allowedOrigins.has(origin)
    ? { ...headers, 'access-control-allow-origin': origin }
    : headers
}

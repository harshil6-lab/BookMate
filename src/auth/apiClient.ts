export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export function createAuthenticatedClient(baseUrl: string, accessToken: (refresh: boolean) => Promise<string | undefined>, request = fetch) {
  return async (path: `/${string}`, init: RequestInit = {}): Promise<unknown> => {
    const base = new URL(baseUrl)
    const url = new URL(`.${path}`, `${baseUrl.replace(/\/$/, '')}/`)
    if (url.origin !== base.origin || !url.pathname.startsWith(`${base.pathname.replace(/\/$/, '')}/`)) {
      throw new Error('Invalid API route.')
    }
    const send = async (refresh: boolean) => {
      const token = await accessToken(refresh)
      if (!token) throw new ApiError(401, 'Sign in to continue.')
      const headers = new Headers(init.headers)
      headers.set('Authorization', `Bearer ${token}`)
      headers.set('Accept', 'application/json')
      return request(url, { ...init, headers, cache: 'no-store', credentials: 'omit', redirect: 'error' })
    }
    let response = await send(false)
    if (response.status === 401 && (!init.method || init.method === 'GET' || new Headers(init.headers).has('Idempotency-Key'))) {
      await response.body?.cancel()
      response = await send(true)
    }
    if (!response.ok) {
      if ([400, 404, 409, 422].includes(response.status)) {
        const payload = await response.json().catch(() => null) as { error?: { message?: unknown } } | null
        if (typeof payload?.error?.message === 'string') throw new ApiError(response.status, payload.error.message)
      }
      throw new ApiError(response.status, response.status === 401 ? 'Your session expired. Sign in again.'
        : response.status === 403 ? 'Your account does not have access to this service.' : 'The account service is unavailable. Try again.')
    }
    return response.json()
  }
}

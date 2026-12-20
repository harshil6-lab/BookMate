import type { Filters, Finding, Metadata, Moderation, Preferences, Price, Result, Turn, VisionSlot } from '../../backend/src/ai/contracts'
import { requestForSubject } from '../auth/cognito'
import { prepareJpeg, uploadImage } from '../marketplace/upload'

export type { Filters, Finding, Metadata, Moderation, Preferences, Price, Result, Turn }
export function aiApi(subject: string) {
  const auth = requestForSubject(subject)
  const send = <T,>(path: `/${string}`, method = 'GET', data?: object, signal?: AbortSignal) => auth(path, { method, signal,
    ...(data ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  }) as Promise<T>
  return {
    history: (signal?: AbortSignal) => send<{ turns: Turn[] }>('/ai/concierge/history', 'GET', undefined, signal),
    clear: () => send('/ai/concierge/history', 'DELETE'),
    ask: (prompt: string, filters: Filters, id: string, signal?: AbortSignal) =>
      send<{ turn: Turn; result: Result }>('/ai/concierge', 'POST', { prompt, filters, id }, signal),
    preferences: (signal?: AbortSignal) => send<Preferences>('/ai/preferences', 'GET', undefined, signal),
    setPreferences: (prefs: Preferences, signal?: AbortSignal) => send<Preferences>('/ai/preferences', 'PATCH', prefs, signal),
    deletePreferences: () => send('/ai/preferences', 'DELETE'),
    recommendations: (bookshelf: string[], signal?: AbortSignal) => send<Result & { enabled: boolean }>('/ai/recommendations', 'POST', { bookshelf }, signal),
    async listing(photos: Partial<Record<VisionSlot, { src: string }>>, signal: AbortSignal) {
      const entries = Object.entries(photos) as [VisionSlot, { src: string }][]
      const keys = await Promise.all(entries.map(async ([slot, photo]) => {
        const blob = await prepareJpeg(photo.src)
        signal.throwIfAborted()
        const key = await uploadImage((path, init) => auth(path, { ...init, signal }), slot, blob, '/me/uploads', signal)
        return [slot, key]
      }))
      signal.throwIfAborted()
      return send<{ metadata: Metadata }>('/ai/listing-analysis', 'POST', Object.fromEntries(keys), signal)
    },
    price: (data: { title?: string; author?: string; isbn?: string; category: string; city: string; condition?: string; days: number }, signal?: AbortSignal) =>
      send<Price>('/ai/price-advice', 'POST', data, signal),
    condition: (rentalId: string, signal?: AbortSignal) =>
      send<{ findings: Finding[]; comparison: boolean }>('/ai/condition-analysis', 'POST', { rentalId }, signal),
    moderate: (surface: 'listing' | 'review' | 'community', text: string, signal?: AbortSignal) =>
      send<Moderation>('/ai/moderation', 'POST', { surface, text }, signal),
  }
}

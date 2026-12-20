import { adminDefaults, restrictionKey, settingsKey, type AdminSettings } from '../domain/admin.ts'
import { createRealtimeStore } from '../realtime/store.ts'
import { HttpError } from '../utils/http.ts'

export function createPolicy(table?: string) {
  const records = table ? createRealtimeStore(table) : undefined
  const settings = async (): Promise<AdminSettings> => (await records?.get<{ settings: AdminSettings }>(settingsKey))?.settings ?? adminDefaults
  const restricted = async (id: string) => (await records?.get<{ restricted: boolean }>(restrictionKey(id)))?.restricted ?? false
  return { settings, restricted, async check(id: string, gate?: 'rentalsOpen') {
    const [blocked, flags] = await Promise.all([restricted(id), gate ? settings() : undefined])
    if (blocked) throw new HttpError(403, 'ACCOUNT_RESTRICTED', 'This account cannot start new activity.')
    if (gate && !flags?.[gate]) throw new HttpError(409, 'SERVICE_PAUSED', 'New rental requests are currently paused.')
  } }
}

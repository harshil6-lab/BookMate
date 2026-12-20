import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { message, rentalApi, type Activity } from './api'

export function useRentals(subject: string, admin: boolean, selectedRental: string) {
  const api = useMemo(() => rentalApi(subject), [subject])
  const [state, setState] = useState<{ api: typeof api; own?: Activity; queue?: Awaited<ReturnType<typeof api.disputes>>; error: string }>()
  const generation = useRef(0)
  const inFlight = useRef<{ api: typeof api; controller: AbortController } | undefined>(undefined)
  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!subject || signal?.aborted) return
    if (signal && inFlight.current?.api === api) return
    inFlight.current?.controller.abort()
    const controller = new AbortController()
    inFlight.current = { api, controller }
    const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
    const version = ++generation.current
    const current = () => !combined.aborted && version === generation.current
    try {
      const [own, queue] = await Promise.all([api.own(combined), admin ? api.disputes(combined) : undefined])
      if (current()) setState({ api, own, queue, error: '' })
      return own
    } catch (error) {
      if (current()) setState(previous => ({ ...(previous?.api === api ? previous : {}), api, error: message(error) }))
    } finally {
      if (inFlight.current?.controller === controller) inFlight.current = undefined
    }
  }, [api, subject, admin])
  useEffect(() => {
    if (!subject) return
    const controller = new AbortController()
    const load = () => { if (!document.hidden) void refresh(controller.signal) }
    void refresh(controller.signal)
    const interval = window.setInterval(load, 30_000)
    window.addEventListener('focus', load)
    window.addEventListener('online', load)
    return () => {
      controller.abort()
      if (inFlight.current?.api === api) { inFlight.current.controller.abort(); inFlight.current = undefined }
      generation.current++
      window.clearInterval(interval)
      window.removeEventListener('focus', load)
      window.removeEventListener('online', load)
    }
  }, [api, refresh, subject])
  useEffect(() => {
    if (!selectedRental || !subject) return
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => controller.abort()
  }, [refresh, selectedRental, subject])
  const result = state?.api === api ? state : undefined
  return { api, refresh, own: result?.own, queue: admin ? result?.queue : undefined, error: result?.error, loading: Boolean(subject && !result) }
}

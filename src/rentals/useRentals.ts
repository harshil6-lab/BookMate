import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { message, rentalApi, type Activity } from './api'

export function useRentals(subject: string, admin: boolean) {
  const api = useMemo(() => rentalApi(), [subject])
  const [state, setState] = useState<{ api: typeof api; own?: Activity; queue?: Awaited<ReturnType<typeof api.disputes>>; error: string }>()
  const generation = useRef(0)
  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!subject) return
    const version = ++generation.current
    const current = () => !signal?.aborted && version === generation.current
    try {
      const [own, queue] = await Promise.all([api.own(signal), admin ? api.disputes(signal) : undefined])
      if (current()) setState({ api, own, queue, error: '' })
      return own
    } catch (error) {
      if (current()) setState(previous => ({ ...(previous?.api === api ? previous : {}), api, error: message(error) }))
    }
  }, [api, subject, admin])
  useEffect(() => {
    if (!subject) return
    const controller = new AbortController()
    const load = () => { if (!document.hidden) void refresh(controller.signal) }
    void refresh(controller.signal)
    const interval = window.setInterval(load, 15_000)
    window.addEventListener('focus', load)
    return () => { controller.abort(); generation.current++; window.clearInterval(interval); window.removeEventListener('focus', load) }
  }, [refresh, subject])
  const result = state?.api === api ? state : undefined
  return { api, refresh, own: result?.own, queue: admin ? result?.queue : undefined, error: result?.error, loading: Boolean(subject && !result) }
}

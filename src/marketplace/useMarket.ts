import { useEffect, useMemo, useRef, useState } from 'react'
import type { Book } from '../catalog'
import { marketplace, marketplaceFor } from './api'

type Collection = { books: Book[]; partial: boolean }
type Load = { scope: string; books: Book[]; partial: boolean; loading: boolean; error: string }
const blank = (scope: string): Load => ({ scope, books: [], partial: false, loading: Boolean(scope), error: '' })

function useCollection(scope: string, load: (signal: AbortSignal) => Promise<Collection>) {
  const [state, setState] = useState(() => blank(scope))
  const [attempt, setAttempt] = useState(0)
  const generation = useRef(0)
  const scopeRef = useRef(scope)
  scopeRef.current = scope
  useEffect(() => {
    if (!scope) return
    const controller = new AbortController()
    let pending = false
    const refresh = async () => {
      if (pending) return
      pending = true
      const started = generation.current
      try {
        const result = await load(controller.signal)
        if (!controller.signal.aborted && started === generation.current) setState({ scope, ...result, loading: false, error: '' })
      } catch (error) {
        if (!controller.signal.aborted && started === generation.current) setState(previous => ({
          ...(previous.scope === scope ? previous : blank(scope)), loading: false,
          error: error instanceof Error ? error.message : 'Could not load marketplace records.',
        }))
      } finally { pending = false }
    }
    void refresh()
    const timer = window.setInterval(refresh, 7 * 60_000)
    window.addEventListener('focus', refresh)
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [scope, load, attempt])
  return {
    ...(state.scope === scope ? state : blank(scope)),
    retry: () => { setState(previous => previous.scope === scope ? { ...previous, loading: true, error: '' } : blank(scope)); setAttempt(value => value + 1) },
    update: (change: (books: Book[]) => Book[]) => {
      if (scopeRef.current !== scope) return
      generation.current++
      setState(previous => ({ ...(previous.scope === scope ? previous : blank(scope)),
        books: change(previous.scope === scope ? previous.books : []), loading: false }))
    },
  }
}

export function useMarket(readerId: string, detailId: string, enabled = true) {
  const publicList = useCollection(enabled ? 'public' : '', marketplace.list)
  const api = useMemo(() => marketplaceFor(readerId), [readerId])
  const mine = useCollection(enabled ? readerId : '', api.mine)
  const wishlist = useCollection(enabled ? readerId : '', api.wishlist)
  const [detail, setDetail] = useState<{ id: string; book?: Book; error?: string }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!detailId) return
    const controller = new AbortController()
    let pending = false
    const load = () => {
      if (pending) return
      pending = true
      void marketplace.get(detailId, controller.signal).then(book => {
      if (!controller.signal.aborted) setDetail({ id: detailId, book })
    }).catch(error => {
      if (!controller.signal.aborted) setDetail({ id: detailId, error: error instanceof Error ? error.message : 'Could not load this listing.' })
    }).finally(() => { pending = false }) }
    load()
    const timer = window.setInterval(load, 7 * 60_000)
    window.addEventListener('focus', load)
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', load) }
  }, [detailId, attempt])
  return {
    api, publicList, mine, wishlist, detail: detail?.id === detailId ? detail : undefined, retryDetail: () => { setDetail(undefined); setAttempt(value => value + 1) },
    updateBook: (book: Book) => {
      mine.update(books => [book, ...books.filter(item => item.id !== book.id)])
      publicList.update(books => book.paused ? books.filter(item => item.id !== book.id) : [book, ...books.filter(item => item.id !== book.id)])
      if (detailId === book.id) setDetail({ id: detailId, book: book.paused ? undefined : book, error: book.paused ? 'This listing is no longer published.' : undefined })
      if (book.paused) wishlist.update(books => books.filter(item => item.id !== book.id))
    },
    removeBook: (id: string) => {
      for (const collection of [mine, publicList, wishlist]) collection.update(books => books.filter(book => book.id !== id))
    },
  }
}

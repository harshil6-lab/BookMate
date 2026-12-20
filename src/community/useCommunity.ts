import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Community, Entry, Person, Post, Report } from '../../backend/src/domain/community'
import { requestForSubject } from '../auth/cognito'
import { ApiError } from '../auth/apiClient'
import { prepareJpeg } from '../marketplace/upload'

export type FeedMode = 'latest' | 'following' | 'saved' | 'personalized'
type Feed = { posts: Post[]; people: Person[]; cursor?: string }
type Comments = { items: Entry[]; people: Person[]; cursor?: string }
type Overview = Omit<Community, 'posts'>
const empty: Community = { people: [], posts: [], clubs: [], challenges: [], reports: [], follows: {}, saves: {} }
const merge = <T extends { id: string }>(previous: T[], next: T[]) => [...new Map([...previous, ...next].map(item => [item.id, item])).values()]
const message = (error: unknown) => error instanceof Error ? error.message : 'The community service is unavailable.'
const json = (data: object) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })

export function useCommunity(subject: string, path: string, staff: boolean) {
  const request = useMemo(() => requestForSubject(subject), [subject])
  const [mode, setMode] = useState<FeedMode>('personalized')
  const [result, setResult] = useState<{ scope: string; state: Community; cursor?: string }>()
  const [issues, setIssues] = useState({ scope: '', read: '', write: '' })
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(false)
  const [queue, setQueue] = useState<{ scope: string; items: Report[]; cursor?: string }>()
  const isCommunity = path.startsWith('/community')
  const accountContext = ['/account', '/account/messages'].includes(path) || staff && path.startsWith('/admin')
  const [, , part, target = ''] = isCommunity ? path.split('/') : []
  const scope = [subject, part, target, mode, staff].join('|')
  const active = useRef(scope)
  active.current = scope
  const readVersion = useRef(0)
  const readController = useRef<AbortController | undefined>(undefined)
  const pending = useRef(new Set<string>())
  const endpoint = useCallback((suffix: string, cursor?: string) => {
    const key = part === 'reader' ? 'author' : part === 'book' ? 'work' : part
    const query = new URLSearchParams()
    if (target && key && ['author', 'club', 'challenge', 'post', 'work'].includes(key)) query.set(key, target)
    if (part === 'moderation' && target && suffix === '') query.set('club', target)
    if (!suffix) query.set('section', !isCommunity ? 'account' : part === 'reports' ? 'reports' : part === 'challenges' || part === 'challenge' ? 'challenges' : 'feed')
    if (suffix === '/feed') query.set('mode', part === 'saved' ? 'saved' : part ? 'latest' : mode)
    if (cursor) query.set('cursor', cursor)
    return `/community${suffix}?${query}` as const
  }, [isCommunity, part, target, mode])

  const refresh = useCallback(async () => {
    if (!subject || !isCommunity && !accountContext) return
    readController.current?.abort()
    const controller = new AbortController()
    readController.current = controller
    const { signal } = controller
    const version = ++readVersion.current
    const current = () => !signal.aborted && active.current === scope && version === readVersion.current
    setReading(true)
    try {
      const overview = await request(endpoint(''), { signal }) as Overview
      const showFeed = isCommunity && !['challenges', 'challenge', 'moderation', 'reports'].includes(part ?? '')
      const feed = showFeed ? await request(endpoint('/feed'), { signal }).catch(error => {
        if (error instanceof ApiError && [403, 404].includes(error.status)) return { posts: [], people: [] }
        throw error
      }) as Feed : { posts: [], people: [] } as Feed
      if (!current()) return
      setResult({ scope, state: { ...overview, posts: feed.posts, people: merge(overview.people, feed.people) }, cursor: feed.cursor })
      setIssues(previous => ({ scope, read: '', write: previous.scope === scope ? previous.write : '' }))
      if (part === 'moderation' && (staff || target) || staff && path.startsWith('/admin')) {
        const page = await request(target && part === 'moderation' ? `/community/moderation?club=${encodeURIComponent(target)}` : '/community/moderation', { signal }) as { items: Report[]; cursor?: string }
        if (current()) setQueue({ scope, ...page })
      }
    } catch (error) {
      if (current()) setIssues(previous => ({ scope, read: message(error), write: previous.scope === scope ? previous.write : '' }))
    } finally {
      if (current()) setReading(false)
    }
  }, [accountContext, endpoint, isCommunity, part, path, request, scope, staff, subject, target])

  useEffect(() => {
    void refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('bookmate:notification', refresh)
    return () => {
      readController.current?.abort()
      readVersion.current++
      window.removeEventListener('focus', refresh)
      window.removeEventListener('bookmate:notification', refresh)
    }
  }, [refresh])

  const fail = (error: unknown) => {
    if (active.current === scope) setIssues(previous => ({ scope, read: previous.scope === scope ? previous.read : '', write: message(error) }))
  }
  async function command(data: Record<string, unknown>, resultHandler?: (result: unknown) => void) {
    if (pending.current.has(scope)) return false
    pending.current.add(scope)
    setBusy(true)
    try {
      setIssues(previous => ({ scope, read: previous.scope === scope ? previous.read : '', write: '' }))
      const value = await request('/community/commands', json(data))
      if (active.current !== scope) return false
      resultHandler?.(value)
      await refresh()
      return active.current === scope
    } catch (error) { fail(error); return false } finally {
      pending.current.delete(scope)
      if (active.current === scope) setBusy(false)
    }
  }
  async function upload(image: string) {
    const blob = await prepareJpeg(image)
    const ticket = await request('/community/uploads', json({ size: blob.size, contentType: blob.type })) as { url: string; key: string; fields: Record<string, string> }
    const form = new FormData()
    for (const [name, value] of Object.entries(ticket.fields)) form.append(name, value)
    form.append('file', blob, 'post.jpg')
    if (!(await fetch(ticket.url, { method: 'POST', body: form, credentials: 'omit', redirect: 'error' })).ok) throw new Error('The image could not be uploaded.')
    return ticket.key
  }
  async function more() {
    if (reading || result?.scope !== scope || !result.cursor) return
    setReading(true)
    const version = readVersion.current
    try {
      const page = await request(endpoint('/feed', result.cursor)) as Feed
      if (active.current === scope && version === readVersion.current) setResult(previous => previous?.scope === scope
        ? { scope, state: { ...previous.state, posts: merge(previous.state.posts, page.posts), people: merge(previous.state.people, page.people) }, cursor: page.cursor } : previous)
    } catch (error) { fail(error) } finally { if (active.current === scope && version === readVersion.current) setReading(false) }
  }
  async function loadComments(id: string, cursor: string) {
    try {
      const page = await request(`/community/posts/${encodeURIComponent(id)}/comments?cursor=${encodeURIComponent(cursor)}`) as Comments
      if (active.current === scope) setResult(previous => previous?.scope === scope ? {
        ...previous, state: { ...previous.state, people: merge(previous.state.people, page.people), posts: previous.state.posts.map(post => post.id === id
          ? { ...post, comments: merge(post.comments, page.items), commentsCursor: page.cursor } : post) },
      } : previous)
    } catch (error) { fail(error) }
  }
  async function loadQueue(club?: string, cursor?: string) {
    try {
      const query = new URLSearchParams()
      if (club) query.set('club', club)
      if (cursor) query.set('cursor', cursor)
      const page = await request(`/community/moderation?${query}`) as { items: Report[]; cursor?: string }
      if (active.current === scope) setQueue(previous => ({ ...page, scope, items: cursor && previous?.scope === scope ? merge(previous.items, page.items) : page.items }))
    } catch (error) { fail(error) }
  }
  return { state: result?.scope === scope ? result.state : empty, loading: Boolean(subject) && result?.scope !== scope && !(issues.scope === scope && issues.read),
    error: issues.scope === scope ? issues.read || issues.write : '', reportError: fail, refresh, command, upload, more, loadComments, loadQueue,
    queue: queue?.scope === scope ? queue : undefined, cursor: result?.scope === scope ? result.cursor : undefined, mode, setMode, reading, busy: busy && pending.current.has(scope) }
}

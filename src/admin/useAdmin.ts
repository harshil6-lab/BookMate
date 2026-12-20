import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AdminCommand, AdminOverview, AdminPage, Verification } from '../../backend/src/domain/admin'
import { requestForSubject } from '../auth/cognito'
import { addDays, businessDay } from '../listingDetails'
import type { AdminPageKey } from '../adminModel'

export type Range = { from: string; to: string; bucket: 'day' | 'week' | 'month' }
export type ExportKind = 'analytics' | 'rentals' | 'reconciliation' | 'moderation'
const dateRange = (days: number): Range => {
  const to = businessDay(new Date())
  return { from: addDays(to, 1 - days), to, bucket: days > 31 ? 'month' : 'day' }
}
const json = (value: object) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) })
const message = (error: unknown) => error instanceof Error ? error.message : 'The administration service is unavailable.'

export function useAdmin(subject: string, section?: AdminPageKey) {
  const request = useMemo(() => requestForSubject(subject), [subject])
  const [range, setRange] = useState(() => dateRange(30))
  const filter = section && ['rentals', 'reports', 'payments', 'settlements'].includes(section) ? '&' + new URLSearchParams(range) : ''
  const scope = [subject, section, range.from, range.to, range.bucket].join('|')
  const active = useRef(scope)
  active.current = scope
  const refreshVersion = useRef(0)
  const latestRead = useRef<AbortController | undefined>(undefined)
  const activeExport = useRef<AbortController | undefined>(undefined)
  const [result, setResult] = useState<{ scope: string; page?: AdminPage; analytics?: AdminOverview; latest?: AdminPage }>()
  const [issue, setIssue] = useState<{ scope: string; error: string }>()
  const [loading, setLoading] = useState(false)
  const [exportPage, setExportPage] = useState<{ scope: string; kind: ExportKind; cursor: string }>()
  const operations = useRef(new Map<string, string>())

  const refresh = useCallback(async () => {
    if (!subject || !section) return
    latestRead.current?.abort()
    const controller = new AbortController()
    latestRead.current = controller
    const { signal } = controller
    const version = ++refreshVersion.current
    const current = () => !signal.aborted && active.current === scope && version === refreshVersion.current
    setLoading(true)
    setIssue(undefined)
    try {
      const parameters = new URLSearchParams(range)
      if (section === 'overview') {
        const [analytics, latest] = await Promise.all([
          request(`/admin/analytics?${parameters}`, { signal }) as Promise<AdminOverview>,
          request('/admin/records?section=audit', { signal }) as Promise<AdminPage>,
        ])
        if (current()) setResult({ scope, analytics, latest })
      } else {
        const page = await request(`/admin/records?section=${section}${filter}`, { signal }) as AdminPage
        if (current()) setResult({ scope, page })
      }
    } catch (error) { if (current()) setIssue({ scope, error: message(error) }) }
    finally { if (current()) setLoading(false) }
  }, [request, range, scope, section, subject, filter])

  useEffect(() => {
    void refresh()
    return () => { latestRead.current?.abort(); activeExport.current?.abort(); refreshVersion.current++ }
  }, [refresh])

  async function more() {
    const cursor = result?.scope === scope ? result.page?.cursor : undefined
    if (loading || !cursor || !section) return
    const version = refreshVersion.current
    setLoading(true)
    try {
      const page = await request(`/admin/records?section=${section}${filter}&cursor=${encodeURIComponent(cursor)}`) as AdminPage
      if (active.current === scope && version === refreshVersion.current)
        setResult(previous => previous?.scope === scope ? { scope, page: { ...page,
          items: [...new Map([...(previous.page?.items ?? []), ...page.items].map(item => [item.id, item])).values()] } } : previous)
    } catch (error) { if (active.current === scope) setIssue({ scope, error: message(error) }) }
    finally { if (active.current === scope && version === refreshVersion.current) setLoading(false) }
  }

  async function execute(command: AdminCommand, reason: string) {
    const fingerprint = JSON.stringify([scope, command, reason])
    const operationId = operations.current.get(fingerprint) ?? crypto.randomUUID()
    operations.current.set(fingerprint, operationId)
    try {
      await request('/admin/commands', json({ command, reason, operationId, confirmed: true }))
      operations.current.delete(fingerprint)
      await refresh()
    } catch (error) { return message(error) }
  }

  async function download(kind: ExportKind) {
    activeExport.current?.abort()
    const controller = new AbortController()
    activeExport.current = controller
    const { signal } = controller
    try {
      const params = new URLSearchParams(range)
      if (exportPage?.scope === scope && exportPage.kind === kind) params.set('cursor', exportPage.cursor)
      const response = await request(`/admin/exports/${kind}?${params}`, { signal }, 'response') as Response
      const csv = await response.blob()
      if (signal.aborted || active.current !== scope) return
      const link = document.createElement('a')
      const url = URL.createObjectURL(csv)
      link.href = url
      link.download = `bookmate-${kind}.csv`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      const cursor = response.headers.get('x-next-cursor')
      setExportPage(cursor ? { scope, kind, cursor } : undefined)
    } catch (error) { if (!signal.aborted && active.current === scope) setIssue({ scope, error: message(error) }) }
    finally { if (activeExport.current === controller) activeExport.current = undefined }
  }

  return { data: result?.scope === scope ? result : undefined, loading, error: issue?.scope === scope ? issue.error : '',
    range, setRange, preset: (days: number) => setRange(dateRange(days)), refresh, more, execute, download,
    nextExport: exportPage?.scope === scope ? exportPage.kind : undefined }
}

type VerificationView = Pick<Verification, 'id' | 'at' | 'status' | 'reviewedAt'>
export function useVerification(subject: string) {
  const [result, setResult] = useState<{ subject: string; verification: VerificationView | null }>()
  const [issue, setIssue] = useState('')
  const request = useMemo(() => requestForSubject(subject), [subject])
  useEffect(() => {
    let active = true
    setIssue('')
    if (subject) void request('/me/verification').then(response => {
      if (active) setResult({ subject, ...(response as { verification: VerificationView | null }) })
    }).catch(error => { if (active) setIssue(message(error)) })
    return () => { active = false }
  }, [request, subject])
  async function submit() {
    setIssue('')
    try { setResult({ subject, ...await request('/me/verification', json({})) as { verification: VerificationView } }) }
    catch (error) { setIssue(message(error)) }
  }
  const own = result?.subject === subject ? result.verification : null
  return { record: own ? { ...own, email: subject } : undefined, issue, submit }
}

export async function sendListingReport(subject: string, id: string, reason: string) {
  await requestForSubject(subject)(`/listings/${encodeURIComponent(id)}/reports`, json({ reason }))
}

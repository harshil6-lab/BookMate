import { Activity, ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, Banknote, BookOpen, CircleDollarSign, ClipboardList, CreditCard, Flag, Handshake, History, LayoutDashboard, Menu, Scale, Search, Settings2, ShieldCheck, Users } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { adminPages, adminPath, canRunAdmin, canViewAdmin, filterAdminRows, getAdminPage, type AdminAction, type AdminPageKey, type AdminPrincipal } from './adminModel'
import { useAdmin, type ExportKind } from './admin/useAdmin'
import BrandLogo from './BrandLogo'
import { money } from './money'
import { Action, ActionLink, routeHref } from './publicUi'
import { Badge, DataTable, Dialog, Empty, ErrorState, fieldClass, IconButton, Pagination } from './ui'

const groups = [
  { name: 'Workspace', links: [['overview', LayoutDashboard]] },
  { name: 'Marketplace', links: [['users', Users], ['listings', BookOpen], ['rentals', Handshake]] },
  { name: 'Finance', links: [['payments', CreditCard], ['settlements', Banknote], ['memberships', BadgeCheck]] },
  { name: 'Trust & community', links: [['communities', Users], ['reports', Flag], ['disputes', Scale], ['verification', ShieldCheck]] },
  { name: 'System', links: [['configuration', Settings2], ['audit', History], ['notifications', Activity]] },
] as const
const descriptions: Record<AdminPageKey, string> = {
  overview: 'Monitor marketplace health, money flows and the trust queue.',
  users: 'Review reader account status and restrict new participation.',
  listings: 'Inspect physical copies, catalog status and reader reports.',
  rentals: 'Follow rental references, participants and lifecycle status.',
  payments: 'Inspect sandbox charges, failed attempts, pending payments and refunds.',
  settlements: 'Review lender earnings, pending settlements and payout records.',
  memberships: 'Track subscription status, plan mix and recorded subscription charges.',
  communities: 'Review reading circles, membership and discussion activity.',
  reports: 'Moderate reported posts and review private chat reports.',
  disputes: 'Inspect rental evidence, case timelines and permitted review actions.',
  verification: 'Review document-free account checks submitted by readers.',
  configuration: 'Manage registration, new rental requests and automated reminders.',
  audit: 'Review recorded administrative actions, reasons and correlation IDs.',
  notifications: 'Monitor scheduled jobs and notification recovery.',
}
const box = 'min-w-0 rounded-2xl border border-rule bg-white'
const muted = 'text-sm leading-relaxed text-muted [overflow-wrap:anywhere]'
const title = 'font-editorial text-xl font-semibold text-forest sm:text-2xl'
const formatNumber = (n: number) => n.toLocaleString('en-IN')
const url = (page: AdminPageKey) => routeHref(adminPath(page))
const topFocus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold'
const statusColors = (status: string) => {
  if (['Suspended', 'Removed', 'Declined', 'Hidden', 'Overdue', 'Disputed', 'On hold'].includes(status)) return 'bg-[#f9e9e2] text-[#733d2e]'
  if (['Submitted', 'Under review', 'Awaiting response', 'Pending', 'Open', 'Paused', 'Cancelling', 'Payout pending'].includes(status)) return 'bg-[#f5ecda] text-[#694d24]'
  return 'bg-mosswash text-forest'
}
function Status({ value }: { value: string }) { return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusColors(value)}`}>{value}</span> }

function AdminBrand() {
  return <a href={url('overview')} className={`inline-flex min-h-11 flex-col justify-center rounded-md ${topFocus}`} aria-label="BookMate administration overview">
    <BrandLogo tone="dark" decorative/>
    <span className="ml-[38px] text-sm leading-none font-medium text-[#e1ecdf]">Administration</span>
  </a>
}
function AdminNavigation({ page, principal, close, leave, light = false }: { page?: AdminPageKey; principal: AdminPrincipal; close?: () => void; leave: () => void; light?: boolean }) {
  return <nav aria-label="Administration navigation" className="space-y-4">
    {groups.map(group => {
      const links = group.links.filter(([key]) => canViewAdmin(principal, key))
      return links.length > 0 && <div key={group.name}>
        <p className={`px-3 text-sm font-semibold ${light ? 'text-muted' : 'text-[#e2c992]'}`}>{group.name}</p>
        <ul className="mt-1 space-y-0.5">{links.map(([key, Icon]) => <li key={key}><a href={url(key)} aria-current={page === key ? 'page' : undefined} onClick={close} className={`flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-semibold ${topFocus} ${page === key ? light ? 'bg-mosswash text-forest' : 'bg-[#e2c78f] text-forest' : light ? 'text-forest hover:bg-mosswash' : 'text-paper hover:bg-white/10'}`}><Icon size={17} className="shrink-0"/>{adminPages[key]}</a></li>)}</ul>
      </div>
    })}
    <a href="#/" onClick={leave} className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-semibold ${topFocus} ${light ? 'border-rule text-forest' : 'border-paper/40 text-paper hover:bg-white/10'}`}><ArrowLeft size={17}/> Exit administration</a>
  </nav>
}

export function AdminAccess({ canEnter, enter, signInHref }: { canEnter: boolean; enter: () => void; signInHref?: string }) {
  return <div className="grid min-h-dvh place-items-center bg-paper p-5">
    <main id="main" tabIndex={-1} className={`${box} w-full max-w-lg overflow-hidden`}>
      <div className="bg-forest p-6 sm:p-8"><AdminBrand/></div>
      <div className="p-6 sm:p-8">
        <p className="flex items-center gap-2 text-sm font-semibold text-forest"><ShieldCheck size={18}/> Restricted workspace</p>
        <h1 className="mt-2 font-editorial text-3xl font-semibold text-forest sm:text-4xl">Administration access</h1>
        <p className={`mt-3 ${muted}`}>{canEnter ? 'Your account has administrator access.' : signInHref ? 'Sign in with an authorized administrator account.' : 'Your account does not have administrator access.'}</p>
        <div className="mt-5 flex flex-wrap gap-2">{canEnter ? <Action onClick={enter}>Open administration <ArrowRight size={17}/></Action> : signInHref && <ActionLink href={signInHref} variant="primary">Sign in</ActionLink>}<ActionLink variant="secondary" href="#/">Back to BookMate</ActionLink></div>
        <p className={`mt-4 rounded-lg bg-mosswash p-3 ${muted}`}>This workspace records administrative actions and reasons. Financial operations use sandbox funds.</p>
      </div>
    </main>
  </div>
}

function ChartCard({ heading, detail, icon, children }: { heading: string; detail: string; icon: ReactNode; children: ReactNode }) {
  return <section className={`${box} p-4 sm:p-5`}><div className="flex items-start justify-between gap-2"><div><h2 className={title}>{heading}</h2><p className={`mt-1 ${muted}`}>{detail}</p></div><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-mosswash text-forest">{icon}</span></div><div className="mt-4">{children}</div></section>
}
const colors = ['#245448', '#9b6b27']
type TrendDatum = { label: string; name: string; end: string; values: number[] }
function Trend({ rows, legends, currency = false, line = false }: { rows: TrendDatum[]; legends: string[]; currency?: boolean; line?: boolean }) {
  const lo = Math.min(0, ...rows.flatMap(r => r.values))
  const hi = Math.max(0, ...rows.flatMap(r => r.values))
  const span = hi - lo || 1
  const format = (n: number) => currency ? money(n) : formatNumber(n)
  const pct = (n: number) => (n - lo) / span * 100
  const labels = rows.filter((_, i) => i === 0 || i === rows.length - 1 || i === Math.floor((rows.length - 1) / 2))
  return <>
    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">{legends.map((label, i) => <span key={label} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: colors[i] }}/>{label}</span>)}</div>
    {!hi && !lo ? <div className="grid h-38 place-items-center rounded-xl border border-dashed border-rule bg-paper p-3 text-center text-sm text-muted">No recorded activity in this period.</div> :
      <div aria-hidden="true" className="grid h-38 grid-cols-[auto_minmax(0,1fr)] items-stretch gap-2">
        <div className="relative min-w-4 text-xs font-medium text-muted"><span className="absolute top-0 right-0 -translate-y-1/2 whitespace-nowrap">{format(hi)}</span><span className="absolute right-0 bottom-0 translate-y-1/2 whitespace-nowrap">{format(lo)}</span><span className="invisible whitespace-nowrap">{format(Math.max(Math.abs(lo), hi))}{lo < 0 ? '−' : ''}</span></div>
        <div className="relative flex items-stretch justify-around gap-1 bg-[linear-gradient(to_bottom,#e2dcd0_1px,transparent_1px)] bg-size-[100%_25%]">
          <span className="absolute inset-x-0 border-t border-rule" style={{ bottom: `${pct(0)}%` }}/>
          {line ? <svg viewBox={`0 0 ${(rows.length - 1) * 55 || 55} 145`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible px-1">
            {legends.map((legend, i) => <g key={legend}><polyline points={rows.map((r, j) => `${j * 55},${145 * (1 - pct(r.values[i]) / 100)}`).join(' ')} fill="none" stroke={colors[i]} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray={i ? '5 4' : undefined}/>{rows.map((r, j) => <circle key={r.name} cx={j * 55} cy={145 * (1 - pct(r.values[i]) / 100)} r="3.5" fill={colors[i]}/>)}</g>)}
          </svg> : rows.map(r => <div key={r.name} className="relative flex h-full min-w-0 flex-1 justify-center gap-0.5 px-0.5 sm:gap-1">{r.values.map((n, i) => <div key={i} className="relative h-full w-full max-w-6"><div className="absolute inset-x-0 rounded-t-sm" style={{ background: colors[i], bottom: `${Math.min(pct(0), pct(n))}%`, height: `${Math.abs(n) / span * 100}%` }}/></div>)}</div>)}
        </div>
      </div>}
    <div aria-hidden="true" className="mt-2 flex justify-between gap-1 text-xs font-medium text-muted">{labels.map(r => <span key={r.name}>{r.label}</span>)}</div>
    <details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-forest">Chart data</summary><DataTable caption="Recorded values by time interval" compact columns={['Dates', ...legends]} rows={rows.map(r => [`${r.name} → ${r.end}`, ...r.values.map(format)])}/></details>
  </>
}

function PeriodControls({ admin }: { admin: ReturnType<typeof useAdmin> }) {
  const [draft, setDraft] = useState(admin.range)
  useEffect(() => setDraft(admin.range), [admin.range])
  return <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); admin.setRange(draft) }}>
    <label className="text-sm font-semibold text-forest">From<input type="date" required className={fieldClass} value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })}/></label>
    <label className="text-sm font-semibold text-forest">To<input type="date" required className={fieldClass} value={draft.to} min={draft.from} onChange={e => setDraft({ ...draft, to: e.target.value })}/></label>
    <label className="text-sm font-semibold text-forest">Group by<select className={fieldClass} value={draft.bucket} onChange={e => setDraft({ ...draft, bucket: e.target.value as typeof draft.bucket })}>
      <option value="day">Day</option><option value="week">Week</option><option value="month">Month</option>
    </select></label>
    <Action type="submit">Apply dates</Action>
    <Action variant="quiet" onClick={() => admin.preset(7)}>Last 7 days</Action>
    <Action variant="quiet" onClick={() => admin.preset(30)}>Last 30 days</Action>
  </form>
}

function ExportAction({ admin, kind, label }: { admin: ReturnType<typeof useAdmin>; kind: ExportKind; label: string }) {
  const [busy, setBusy] = useState(false)
  return <Action variant="secondary" disabled={busy} onClick={async () => {
    setBusy(true)
    try { await admin.download(kind) } finally { setBusy(false) }
  }}>{admin.nextExport === kind ? 'Export next CSV page' : label}</Action>
}

function AdminOverview({ admin }: { admin: ReturnType<typeof useAdmin> }) {
  const snapshot = admin.data?.analytics
  const values = snapshot?.total
  const inventory = snapshot?.inventory
  const count = (entry: number | undefined) => entry === undefined ? 'Unavailable' : formatNumber(entry)
  const currency = (entry: number | undefined) => entry === undefined ? 'Unavailable' : money(entry)
  const known = (key: string) => snapshot?.complete ? values?.[key] ?? 0 : values?.[key]
  const requests = known('requested')
  const completed = known('completed')
  const ratio = (value: number | undefined) => requests && value !== undefined ? `${(value / requests * 100).toFixed(1)}%` : 'Unavailable'
  const revenue = known('rentalRevenue') === undefined && known('subscriptionRevenue') === undefined ? undefined
    : (known('rentalRevenue') ?? 0) + (known('subscriptionRevenue') ?? 0)
  const metrics = [
    ['Reader accounts', count(inventory?.readers ?? (inventory ? 0 : undefined)), 'Accounts first observed in BookMate', Users, 'users'],
    ['Active readers', count(snapshot?.activeReaders), 'Distinct readers with observed activity in the selected period', Activity, 'users'],
    ['Physical listings', count(inventory?.listings ?? (inventory ? 0 : undefined)), 'Latest inventory of physical copies', BookOpen, 'listings'],
    ['Active rentals', count(inventory?.activeRentals ?? (inventory ? 0 : undefined)), 'Accepted through return or hold', Handshake, 'rentals'],
    ['Completed rentals', count(completed), 'Settlements recorded in the selected period', ClipboardList, 'rentals'],
    ['Gross rental value', currency(known('gross')), 'Recorded rental and extension subtotals', Banknote, 'payments'],
    ['Platform revenue', currency(revenue), 'Settled fees after discounts and subscription charges', CircleDollarSign, 'payments'],
    ['Pending disputes', count(inventory?.disputes ?? (inventory ? 0 : undefined)), 'Rentals currently on dispute hold', Scale, 'disputes'],
  ] as const
  const chart = (keys: string[]) => snapshot?.series.map(entry => ({ name: entry.day, label: entry.day, end: entry.day,
    values: keys.map(key => entry.values[key] ?? 0) })) ?? []
  const popular = (prefix: string) => Object.entries(values ?? {}).filter(([key]) => key.startsWith(prefix))
    .map(([key, value]) => ({ name: key.slice(prefix.length), value })).sort((a, b) => b.value - a.value).slice(0, 8)
  const statRows = (items: [string, string][]) => <dl className="divide-y divide-rule">{items.map(([label, value]) =>
    <div key={label} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><dt className="font-semibold text-forest">{label}</dt><dd className={muted}>{value}</dd></div>)}</dl>
  const feed = admin.data?.latest?.items.slice(0, 4) ?? []
  return <div className="space-y-4">
    <PeriodControls admin={admin}/>
    <p role="status" className={muted}>{snapshot?.complete ? `Last completed processing pass ${snapshot.freshAt ?? 'unavailable'}. Inventory ${snapshot.inventoryAt ?? 'pending'}.`
      : 'Initial aggregation is in progress. Unobserved metrics are unavailable.'}</p>
    <div className="flex flex-wrap gap-2"><ExportAction admin={admin} kind="analytics" label="Export analytics CSV"/><ExportAction admin={admin} kind="reconciliation" label="Export reconciliation CSV"/></div>
    <div className="grid gap-2.5 min-[420px]:grid-cols-2 xl:grid-cols-4">{metrics.map(([name, value, info, Icon, page]) => <a key={name} href={url(page)} className={`${box} block p-3.5 hover:border-forest/45 sm:p-4`}>
      <div className="flex items-start justify-between gap-2"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-mosswash text-forest"><Icon size={17}/></span><ArrowUpRight size={16} className="text-muted"/></div>
      <p className="mt-2 text-sm font-semibold text-muted">{name}</p><p className="mt-0.5 font-editorial text-2xl leading-tight font-semibold text-forest [overflow-wrap:anywhere] sm:text-3xl">{value}</p><p className={`mt-1 ${muted}`}>{info}</p>
    </a>)}</div>
    <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <ChartCard heading="Rental activity" detail="Requests, completions and cancellations in each period" icon={<Activity size={18}/>}>
        {snapshot?.complete || requests !== undefined ? <Trend rows={chart(['requested', 'completed', 'cancelled'])} legends={['Requests', 'Completed', 'Cancelled']} line/> : <p className={muted}>Rental analytics unavailable.</p>}
        {statRows([['Selected request cohort completed', ratio(known('cohortCompleted'))], ['Selected request cohort cancelled', ratio(known('cohortCancelled'))], ['Overdue now', count(inventory?.overdueNow ?? (inventory ? 0 : undefined))],
          ['Active listings', count(inventory?.activeListings ?? (inventory ? 0 : undefined))], ['Available listings', count(inventory?.availableListings ?? (inventory ? 0 : undefined))]])}
      </ChartCard>
      <ChartCard heading="Popular books" detail="Categories and first-listed authors by rental request" icon={<BookOpen size={18}/>}>
        {statRows([...popular('genre:'), ...popular('author:')].map(({ name, value }, index) => [`${index < popular('genre:').length ? 'Category' : 'Author'} · ${name}`, count(value)]))}
        {requests === undefined || requests === 0 ? <p className={muted}>{requests === 0 ? 'No recorded requests in this period.' : 'Rental demand data unavailable.'}</p> : null}
      </ChartCard>
      <ChartCard heading="Revenue and reconciliation" detail="Sandbox, in rupees. Refundable deposits are tracked separately." icon={<CircleDollarSign size={18}/>}>
        {revenue === undefined ? <p className={muted}>Revenue analytics unavailable.</p>
          : <Trend rows={chart(['rentalRevenue', 'subscriptionRevenue'])} legends={['Rental fees', 'Memberships']} currency/>}
        {statRows([['Borrower fees', currency(known('borrowerFees'))], ['Lender commissions', currency(known('commissions'))],
          ['Lender settlements', currency(known('lenderEarnings'))], ['Pending payouts', currency(inventory?.payoutsPending ?? (inventory ? 0 : undefined))],
          ['Completed payouts', currency(known('payoutsCompleted'))], ['Sandbox refunds', currency(known('refunds'))],
          ['Deposits held', currency(inventory?.depositsHeld ?? (inventory ? 0 : undefined))], ['Deposits released', currency(known('depositReleased'))],
          ['Disputed deposits held', currency(inventory?.disputedBalances ?? (inventory ? 0 : undefined))]])}
      </ChartCard>
      <ChartCard heading="Community engagement" detail="Posts and replies recorded during the selected period" icon={<Users size={18}/>}>
        {snapshot?.complete || values?.posts !== undefined || values?.replies !== undefined ? <Trend rows={chart(['posts', 'replies'])} legends={['Posts', 'Replies']}/> : <p className={muted}>Community analytics unavailable.</p>}
        {statRows([['Likes', count(known('likes'))], ['Follows', count(known('follows'))], ['New profiles with known creation dates', count(values?.newReaders)],
          ['Retention · previous-period readers', snapshot?.retention === undefined ? 'Unavailable' : `${(snapshot.retention * 100).toFixed(1)}%`]])}
      </ChartCard>
      <ChartCard heading="Subscriptions" detail="Active plans as of the latest inventory and renewals during the selected period" icon={<BadgeCheck size={18}/>}>
        {statRows([['Reader Plus', count(inventory?.readerPlans ?? (inventory ? 0 : undefined))], ['Lender Pro', count(inventory?.lenderPlans ?? (inventory ? 0 : undefined))], ['Renewals', count(known('renewals'))]])}
      </ChartCard>
      <ChartCard heading="AI usage" detail="Recorded quota reservations by feature group" icon={<ShieldCheck size={18}/>}>
        {statRows([['Text', count(known('ai:text'))], ['Vision', count(known('ai:vision'))], ['Moderation review', count(known('ai:moderation'))]])}
      </ChartCard>
    </div>
    <section className={`${box} p-4 sm:p-5`}><h2 className={title}>Recent audit activity</h2>
      {feed.length ? <ul className="mt-2 divide-y divide-rule">{feed.map(item => <li key={item.id}><a href={`${url('audit')}?record=${encodeURIComponent(item.id)}`} className="flex min-h-11 items-center gap-2 py-2 text-sm text-forest">
        <span className="flex-1 font-semibold">{item.name}</span><span className={muted}>{item.status}</span><ArrowUpRight size={16}/></a></li>)}</ul>
        : <p className={muted}>No administrative events recorded.</p>}
    </section>
  </div>
}
function EvidencePhoto({ photo }: { photo: { src: string; name: string } }) {
  const [failed, setFailed] = useState(false)
  return <li className="min-w-0">{failed ? <p className={muted}>Image unavailable · {photo.name}</p> : <a href={photo.src} download={photo.name} className="block rounded-lg bg-white p-1 text-sm text-forest [overflow-wrap:anywhere]"><img className="mb-1 h-24 w-full rounded object-cover" src={photo.src} alt="" onError={() => setFailed(true)}/>Download {photo.name}</a>}</li>
}

function Management({ page, admin, principal, initialRecord }: { page: AdminPageKey; admin: ReturnType<typeof useAdmin>; principal: AdminPrincipal; initialRecord: string | null }) {
  const rows = admin.data?.page?.items ?? []
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [pageNum, setPageNum] = useState(1)
  const [size, setSize] = useState(8)
  const [record, setRecord] = useState<string | null>(initialRecord)
  const [pending, setPending] = useState<AdminAction | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const statuses = [...new Set(rows.map(row => row.status))].sort()
  const filtered = filterAdminRows(rows, query, status)
  const pages = Math.max(1, Math.ceil(filtered.length / size))
  const current = Math.min(pages, pageNum)
  const shown = filtered.slice((current - 1) * size, current * size)
  const selected = rows.find(row => row.id === record)
  const closeAction = () => { setPending(null); setReason(''); setError('') }
  async function confirm(event: FormEvent) {
    event.preventDefault()
    if (!pending || submitting) return
    setSubmitting(true)
    const issue = await admin.execute(pending.command, reason)
    setSubmitting(false)
    if (issue) setError(issue)
    else { setNotice(`${pending.label} recorded in the audit log.`); closeAction() }
  }
  return <div className="space-y-4">
    {['rentals', 'reports', 'payments', 'settlements'].includes(page) && <><PeriodControls admin={admin}/><ExportAction admin={admin}
      kind={page === 'rentals' ? 'rentals' : page === 'reports' ? 'moderation' : 'reconciliation'} label="Export CSV"/></>}
    <section className={`${box} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className={title}>{adminPages[page]}</h2><p className={`mt-1 ${muted}`}>{rows.length} {rows.length === 1 ? 'record' : 'records'} loaded</p></div>{(query || status) && <Action variant="quiet" onClick={() => { setQuery(''); setStatus(''); setPageNum(1) }}>Clear filters</Action>}</div>
      <div className="my-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,.5fr)_auto]">
        <label className="text-sm font-semibold text-forest">Search<span className="relative mt-1 block"><Search size={16} className="pointer-events-none absolute top-3.5 left-3"/><input type="search" className={`${fieldClass} pl-9`} placeholder="Name, reference or detail" value={query} onChange={e => { setQuery(e.target.value); setPageNum(1) }}/></span></label>
        <label className="text-sm font-semibold text-forest">Status<select className={`${fieldClass} mt-1 block`} value={status} onChange={e => { setStatus(e.target.value); setPageNum(1) }}><option value="">All statuses</option>{status && !statuses.includes(status) && <option>{status}</option>}{statuses.map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="text-sm font-semibold text-forest">Rows per page<select className={`${fieldClass} mt-1 block`} value={size} onChange={e => { setSize(Number(e.target.value)); setPageNum(1) }}>{[5, 8, 15].map(n => <option key={n}>{n}</option>)}</select></label>
      </div>
      {shown.length ? <DataTable compact caption={adminPages[page]} columns={['Record', 'Status', 'Summary', 'Details']} rows={shown.map(row => [
        <div className="min-w-0 [overflow-wrap:anywhere]"><p className="font-semibold text-forest">{row.name}</p><p className={muted}>{row.sub}</p></div>, <Status value={row.status}/>, <span className="font-medium text-ink">{row.value}</span>,
        <Action variant="quiet" className="px-1" aria-haspopup="dialog" aria-label={`View details for ${row.name} (${row.id})`} onClick={() => { setNotice(''); setRecord(row.id) }}>View <ArrowUpRight size={15}/></Action>,
      ])}/> : <Empty title={rows.length ? 'No records match' : 'No records yet'}><p>{rows.length ? 'Try another search or clear the status filter.' : 'Records appear as activity is recorded. Continue to the next database page if available.'}</p></Empty>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-1"><p className={muted} role="status">{shown.length ? `${(current - 1) * size + 1}–${(current - 1) * size + shown.length} of ${filtered.length} matching records` : '0 matching records'}</p><Pagination page={current} total={pages} onChange={setPageNum}/></div>
      {admin.data?.page?.cursor && <Action variant="secondary" disabled={admin.loading} onClick={() => void admin.more()}>Load more records</Action>}
      {notice && !selected && <p className={`mt-2 ${muted}`} role="status">{notice}</p>}
    </section>
    {selected && <Dialog drawer title={selected.name} onClose={() => setRecord(null)}><div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><Status value={selected.status}/><span className={muted}>{selected.value}</span></div><p className={muted}>{selected.sub} · {selected.id}</p>
      {notice && <p className="rounded-lg bg-mosswash p-3 text-sm text-forest" role="status">{notice}</p>}
      <dl className="divide-y divide-rule rounded-lg border border-rule bg-white px-3">{selected.details.map(([key, text], i) => <div key={`${key}:${i}`} className="py-2.5"><dt className="text-sm font-semibold text-forest [overflow-wrap:anywhere]">{key}</dt><dd className={`mt-1 whitespace-pre-wrap ${muted}`}>{text}</dd></div>)}</dl>
      {Boolean(selected.evidence?.length) && <ul aria-label="Case evidence" className="grid grid-cols-2 gap-2">{selected.evidence?.map((photo, i) => <EvidencePhoto key={`${photo.name}:${i}`} photo={photo}/>)}</ul>}
      {selected.actions?.filter(a => canRunAdmin(principal, a.command) &&
        (!['user.status', 'verification.review', 'membership.update'].includes(a.command.kind) || a.command.id !== principal.id) &&
        (a.command.kind !== 'payout.complete' || a.command.owner !== principal.id)).map(a => <Action key={a.label} variant="secondary" className="w-full" onClick={() => { setPending(a); setNotice('') }}>{a.label}</Action>)}
    </div></Dialog>}
    {pending && <Dialog title={`Confirm: ${pending.label}`} onClose={closeAction}><form className="space-y-3" onSubmit={confirm}>
      <p className={muted}>{pending.effect}</p><p className={muted}>Target: {selected?.name ?? pending.command.id}. Your reason is recorded in the audit log.</p>
      <label className="block text-sm font-semibold text-forest">Reason<textarea className={`${fieldClass} mt-1 py-2`} rows={3} required minLength={8} maxLength={600} value={reason} onChange={e => setReason(e.target.value)}/></label>
      {error && <ErrorState message={error}/>}
      <div className="flex flex-wrap justify-end gap-2"><Action variant="secondary" onClick={closeAction}>Cancel</Action><Action className={pending.destructive ? 'bg-[#873f32] hover:bg-[#74342a]' : ''} type="submit" disabled={submitting}>Confirm action</Action></div>
    </form></Dialog>}
  </div>
}

export default function AdminWorkspace({ path, principal, initialRecord, leave }: { path: string; principal: AdminPrincipal; initialRecord: string | null; leave: () => void }) {
  const [menu, setMenu] = useState(false)
  const main = useRef<HTMLElement>(null)
  const requested = getAdminPage(path)
  const page = requested && canViewAdmin(principal, requested) ? requested : undefined
  const admin = useAdmin(principal.id, page)
  useEffect(() => { if (!initialRecord) main.current?.focus({ preventScroll: true }) }, [initialRecord, path])
  return <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)] xl:grid-cols-[15.25rem_minmax(0,1fr)]">
    <a href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:p-3">Skip to administration content</a>
    <aside className="hidden min-h-dvh bg-forest p-4 lg:block" aria-label="Staff console"><div className="sticky top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto px-0.5 py-1"><AdminBrand/><div className="mt-5 border-t border-paper/25 pt-3"><AdminNavigation key={path} page={page} principal={principal} leave={leave}/></div></div></aside>
    <div className="min-w-0">
      <header className="flex min-h-17 flex-wrap items-center justify-between gap-2 border-b border-rule bg-[#fcfaf5] px-4 py-2 sm:px-6 xl:px-8">
        <div className="flex min-w-0 items-center gap-2"><IconButton label="Open administration menu" aria-haspopup="dialog" className="lg:hidden" onClick={() => setMenu(true)}><Menu size={22}/></IconButton><BrandLogo markOnly decorative className="h-6 lg:hidden"/><p className="text-sm font-semibold text-forest">Administration <span className="px-1 text-muted">/</span> <span className="font-medium text-muted">{page ? adminPages[page] : 'Access check'}</span></p></div>
        <div className="flex items-center gap-2"><Badge>Sandbox finance</Badge><span className="hidden text-sm font-semibold text-forest sm:inline">{principal.label}</span></div>
      </header>
      <main id="main" ref={main} tabIndex={-1} className="mx-auto max-w-[1510px] space-y-4 p-4 sm:p-6 xl:p-8">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2"><div><p className="flex items-center gap-1.5 text-sm font-semibold tracking-[.1em] text-[#765621] uppercase"><ShieldCheck size={16}/> Staff console</p><h1 className="mt-1 font-editorial text-[clamp(2rem,4vw,3rem)] leading-tight font-semibold text-forest">{page ? adminPages[page] : 'Page unavailable'}</h1><p className={`mt-1 ${muted}`}>{page ? descriptions[page] : 'This section does not exist or is not available to this role.'}</p></div><ActionLink href="#/" onClick={leave}><ArrowDownLeft size={16}/> Reader site</ActionLink></div>
        {admin.error && <div className="flex flex-wrap gap-2"><ErrorState message={admin.error}/><Action variant="secondary" onClick={() => void admin.refresh()}>Retry</Action></div>}
        {admin.loading && !admin.data && <p role="status" className={muted}>Loading records...</p>}
        {page === 'overview' ? <AdminOverview admin={admin}/> : page ? <Management key={`${page}:${initialRecord}`} page={page} admin={admin} principal={principal} initialRecord={initialRecord}/> : <Empty title="Cannot open this section"><ActionLink href={url('overview')}>Go to overview <ArrowRight size={16}/></ActionLink></Empty>}
        <p className={`${muted} border-t border-rule pt-3`}>Financial records and actions are sandbox simulations.</p>
      </main>
    </div>
    {menu && <Dialog drawer title="BookMate administration" onClose={() => setMenu(false)}><AdminNavigation page={page} principal={principal} close={() => setMenu(false)} leave={leave} light/></Dialog>}
  </div>
}

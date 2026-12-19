import { Activity, ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, Banknote, BookOpen, CircleDollarSign, ClipboardList, CreditCard, Flag, Handshake, History, LayoutDashboard, Menu, Scale, Search, Settings2, ShieldCheck, Users } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { adminPages, adminPath, adminRows, analytics, canRunAdmin, canViewAdmin, filterAdminRows, getAdminPage, overview, type AdminAction, type AdminCommand, type AdminData, type AdminPageKey, type AdminPrincipal } from './adminModel'
import { money } from './money'
import { Action, ActionLink, routeHref } from './publicUi'
import { Badge, DataTable, Dialog, Empty, ErrorState, fieldClass, IconButton, Pagination } from './ui'

const groups = [
  { name: 'Workspace', links: [['overview', LayoutDashboard]] },
  { name: 'Marketplace', links: [['users', Users], ['listings', BookOpen], ['rentals', Handshake]] },
  { name: 'Finance', links: [['payments', CreditCard], ['settlements', Banknote], ['memberships', BadgeCheck]] },
  { name: 'Trust & community', links: [['communities', Users], ['reports', Flag], ['disputes', Scale], ['verification', ShieldCheck]] },
  { name: 'System', links: [['configuration', Settings2], ['audit', History]] },
] as const
const descriptions: Record<AdminPageKey, string> = {
  overview: 'Monitor marketplace health, money flows and the trust queue.',
  users: 'Review registered accounts, activity and seeded community profiles.',
  listings: 'Inspect physical copies, catalog status and reader reports.',
  rentals: 'Follow rental references, participants and lifecycle status.',
  payments: 'Inspect sandbox charges, failed attempts, pending payments and refunds.',
  settlements: 'Review lender earnings, pending settlements and payout records.',
  memberships: 'Track subscription status, plan mix and recorded subscription charges.',
  communities: 'Review reading circles, membership and discussion activity.',
  reports: 'Moderate reported posts and review private chat reports.',
  disputes: 'Inspect rental evidence, case timelines and permitted review actions.',
  verification: 'Review document-free account checks submitted by readers.',
  configuration: 'Change session controls without rewriting existing transactions.',
  audit: 'Review who changed what, when, and why in this session.',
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
  return <a href={url('overview')} className={`inline-flex min-h-11 items-center gap-3 rounded-md ${topFocus}`} aria-label="BookLoop administration overview">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#f0d7a6] text-forest"><BookOpen size={21}/></span>
    <span><span className="block font-editorial text-2xl leading-none font-bold text-paper">BookLoop<span className="text-[#f0d7a6]">.</span></span><span className="mt-1 block text-sm font-medium text-[#e1ecdf]">Administration</span></span>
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
        <div className="mt-5 flex flex-wrap gap-2">{canEnter ? <Action onClick={enter}>Open admin sandbox <ArrowRight size={17}/></Action> : signInHref && <ActionLink href={signInHref} variant="primary">Sign in</ActionLink>}<ActionLink variant="secondary" href="#/">Back to BookLoop</ActionLink></div>
        <p className={`mt-4 rounded-lg bg-mosswash p-3 ${muted}`}>Marketplace moderation and finance actions in this workspace use session-only demo data.</p>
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

function Subscriptions({ data }: { data: AdminData }) {
  const m = overview(data)
  return <ChartCard heading="Subscription analytics" detail={`${m.paidUsers} subscriber${m.paidUsers === 1 ? '' : 's'} with an active paid plan · all-time charges ${money(m.subscriptionRevenue)}`} icon={<BadgeCheck size={18}/>}>
    <div className="grid gap-2 sm:grid-cols-2">{m.subscriptions.map(plan => <div key={plan.key} className="rounded-xl bg-paper p-3"><p className="text-sm font-semibold text-forest">{plan.name}</p><p className="mt-1 font-editorial text-2xl font-semibold text-forest">{plan.count} active</p><p className={`mt-1 ${muted}`}>{money(plan.price)}/month · {plan.cancelling} ending at term</p><p className={muted}>{money(plan.billed)} billed</p></div>)}</div>
  </ChartCard>
}

function AdminOverview({ data }: { data: AdminData }) {
  const [range, setRange] = useState(30)
  const m = overview(data)
  const chart = analytics(data, range)
  const metrics = [
    ['Registered users', formatNumber(m.registered), 'Demo sign-in accounts', Users, 'users'],
    ['Active users', formatNumber(m.active), 'Registered · past 30 days', Activity, 'users'],
    ['Total listings', formatNumber(m.listings), 'Catalog, including paused copies', BookOpen, 'listings'],
    ['Active rentals', formatNumber(m.activeRentals), 'Accepted through return or hold', Handshake, 'rentals'],
    ['Completed rentals', formatNumber(m.completed), 'All-time closed with settlement', ClipboardList, 'rentals'],
    ['Gross rental value', money(m.gross), 'Rent collected before refunds or discounts', Banknote, 'payments'],
    ['Platform revenue', money(m.revenue), 'Settled fees net of discounts + memberships', CircleDollarSign, 'payments'],
    ['Pending disputes', formatNumber(m.disputes), 'Submitted, reviewing or awaiting response', Scale, 'disputes'],
  ] as const
  const feed = [
    ...data.audit.map(item => ({ id: item.id, name: item.action, note: item.target, at: item.at, href: `${url('audit')}?record=${encodeURIComponent(item.id)}` })),
    ...data.rentals.flatMap(r => r.events.slice(-1).map((e, i) => ({ id: `${r.id}-${i}`, name: r.book.title, note: e.note, at: e.at, href: `${url('rentals')}?record=${encodeURIComponent(r.id)}` }))),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 4)
  return <div className="space-y-4">
    <div className="grid gap-2.5 min-[420px]:grid-cols-2 xl:grid-cols-4">{metrics.map(([name, value, info, Icon, page]) => <a key={name} href={url(page)} className={`${box} block p-3.5 hover:border-forest/45 sm:p-4`}>
      <div className="flex items-start justify-between gap-2"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-mosswash text-forest"><Icon size={17}/></span><ArrowUpRight size={16} className="text-muted"/></div>
      <p className="mt-2 text-sm font-semibold text-muted">{name}</p><p className="mt-0.5 font-editorial text-2xl leading-tight font-semibold text-forest [overflow-wrap:anywhere] sm:text-3xl">{value}</p><p className={`mt-1 ${muted}`}>{info}</p>
    </a>)}</div>
    <div className="flex flex-wrap items-end justify-between gap-2 pt-1"><div><h2 className={title}>Platform analytics</h2><p className={muted}>Charts reflect activity recorded in the selected period.</p></div><label className="text-sm font-semibold text-forest">Chart period<select className={`${fieldClass} mt-1 block w-auto`} value={range} onChange={e => setRange(Number(e.target.value))}>{[7, 30, 90].map(days => <option value={days} key={days}>Last {days} days</option>)}</select></label></div>
    <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <ChartCard heading="Rental activity" detail="Requests and completed rentals by date" icon={<Activity size={18}/>}><Trend rows={chart.series.map(row => ({ ...row, values: [row.requested, row.completed] }))} legends={['Requests', 'Completed']} line/></ChartCard>
      <ChartCard heading="Popular categories" detail="Rental requests by category" icon={<BookOpen size={18}/>}><ol className="space-y-2.5">{chart.categories.length ? chart.categories.map(({ name, value }) => <li key={name}><div className="flex justify-between gap-2 text-sm"><span className="font-medium text-forest">{name}</span><span className="font-semibold text-muted">{value}</span></div><div className="mt-1 h-2 rounded-full bg-paper"><div className="h-full rounded-full bg-forest" style={{ width: `${100 * value / chart.categories[0].value}%` }}/></div></li>) : <li className={muted}>No rental requests in this period.</li>}</ol></ChartCard>
      <ChartCard heading="Revenue" detail="Settled rental fees after discounts and recorded membership charges. Deposits and delivery are excluded." icon={<CircleDollarSign size={18}/>}><Trend rows={chart.series.map(row => ({ ...row, values: [row.fees, row.subs] }))} legends={['Rental fees', 'Memberships']} currency/></ChartCard>
      <ChartCard heading="Community engagement" detail="Non-hidden posts and replies, across all reading circles" icon={<Users size={18}/>}><Trend rows={chart.series.map(row => ({ ...row, values: [row.posts, row.replies] }))} legends={['Posts', 'Replies']}/></ChartCard>
    </div>
    <div className="grid gap-3 xl:grid-cols-2">
      <Subscriptions data={data}/>
      <ChartCard heading="Review queue" detail="Items waiting for moderation or verification" icon={<ShieldCheck size={18}/>}><ul className="divide-y divide-rule">{([['Rental disputes', m.disputes, 'disputes'], ['Reported posts', m.reports, 'reports'], ['Verification requests', m.verification, 'verification']] as const).map(([label, count, page]) => <li key={page}><a href={url(page)} className="flex min-h-11 items-center gap-2 rounded px-1 text-sm font-semibold text-forest hover:bg-mosswash"><span className="flex-1">{label}</span><Badge>{count}</Badge><ArrowRight size={15}/></a></li>)}</ul></ChartCard>
    </div>
    <section className={`${box} p-4 sm:p-5`}><h2 className={title}>Recent activity</h2><ul className="mt-2 divide-y divide-rule">{feed.map(item => <li key={item.id}><a href={item.href} className="flex min-h-11 items-center gap-2 rounded py-2 text-sm text-forest hover:bg-mosswash"><span className="min-w-0 flex-1"><strong className="block [overflow-wrap:anywhere]">{item.name}</strong><span className={muted}>{item.note}</span></span><ArrowUpRight size={16} className="shrink-0"/></a></li>)}</ul></section>
  </div>
}

function EvidencePhoto({ photo }: { photo: { src: string; name: string } }) {
  const [failed, setFailed] = useState(false)
  return <li className="min-w-0">{failed ? <p className={muted}>Image unavailable · {photo.name}</p> : <a href={photo.src} download={photo.name} className="block rounded-lg bg-white p-1 text-sm text-forest [overflow-wrap:anywhere]"><img className="mb-1 h-24 w-full rounded object-cover" src={photo.src} alt="" onError={() => setFailed(true)}/>Download {photo.name}</a>}</li>
}

function Management({ page, data, principal, initialRecord, execute }: { page: AdminPageKey; data: AdminData; principal: AdminPrincipal; initialRecord: string | null; execute: (command: AdminCommand, reason: string) => Promise<string | undefined> }) {
  const rows = adminRows(page, data)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [pageNum, setPageNum] = useState(1)
  const [size, setSize] = useState(8)
  const [record, setRecord] = useState<string | null>(initialRecord)
  const [pending, setPending] = useState<AdminAction | null>(null)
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
    if (!pending) return
    const issue = await execute(pending.command, reason)
    if (issue) setError(issue)
    else { setNotice(`${pending.label} recorded in the audit log.`); closeAction() }
  }
  return <div className="space-y-4">
    {page === 'memberships' && <Subscriptions data={data}/>}
    <section className={`${box} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className={title}>{adminPages[page]}</h2><p className={`mt-1 ${muted}`}>{rows.length} {rows.length === 1 ? 'record' : 'records'} in this session</p></div>{(query || status) && <Action variant="quiet" onClick={() => { setQuery(''); setStatus(''); setPageNum(1) }}>Clear filters</Action>}</div>
      <div className="my-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,.5fr)_auto]">
        <label className="text-sm font-semibold text-forest">Search<span className="relative mt-1 block"><Search size={16} className="pointer-events-none absolute top-3.5 left-3"/><input type="search" className={`${fieldClass} pl-9`} placeholder="Name, reference or detail" value={query} onChange={e => { setQuery(e.target.value); setPageNum(1) }}/></span></label>
        <label className="text-sm font-semibold text-forest">Status<select className={`${fieldClass} mt-1 block`} value={status} onChange={e => { setStatus(e.target.value); setPageNum(1) }}><option value="">All statuses</option>{status && !statuses.includes(status) && <option>{status}</option>}{statuses.map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="text-sm font-semibold text-forest">Rows per page<select className={`${fieldClass} mt-1 block`} value={size} onChange={e => { setSize(Number(e.target.value)); setPageNum(1) }}>{[5, 8, 15].map(n => <option key={n}>{n}</option>)}</select></label>
      </div>
      {shown.length ? <DataTable compact caption={adminPages[page]} columns={['Record', 'Status', 'Summary', 'Details']} rows={shown.map(row => [
        <div className="min-w-0 [overflow-wrap:anywhere]"><p className="font-semibold text-forest">{row.name}</p><p className={muted}>{row.sub}</p></div>, <Status value={row.status}/>, <span className="font-medium text-ink">{row.value}</span>,
        <Action variant="quiet" className="px-1" aria-haspopup="dialog" aria-label={`View details for ${row.name} (${row.id})`} onClick={() => { setNotice(''); setRecord(row.id) }}>View <ArrowUpRight size={15}/></Action>,
      ])}/> : <Empty title={rows.length ? 'No records match' : 'No records yet'}><p>{rows.length ? 'Try another search or clear the status filter.' : 'Records will appear here as activity is recorded in this demo session.'}</p></Empty>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-1"><p className={muted} role="status">{shown.length ? `${(current - 1) * size + 1}–${(current - 1) * size + shown.length} of ${filtered.length} matching records` : '0 matching records'}</p><Pagination page={current} total={pages} onChange={setPageNum}/></div>
      {notice && !selected && <p className={`mt-2 ${muted}`} role="status">{notice}</p>}
    </section>
    {selected && <Dialog drawer title={selected.name} onClose={() => setRecord(null)}><div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><Status value={selected.status}/><span className={muted}>{selected.value}</span></div><p className={muted}>{selected.sub} · {selected.id}</p>
      {notice && <p className="rounded-lg bg-mosswash p-3 text-sm text-forest" role="status">{notice}</p>}
      <dl className="divide-y divide-rule rounded-lg border border-rule bg-white px-3">{selected.details.map(([key, text], i) => <div key={`${key}:${i}`} className="py-2.5"><dt className="text-sm font-semibold text-forest [overflow-wrap:anywhere]">{key}</dt><dd className={`mt-1 whitespace-pre-wrap ${muted}`}>{text}</dd></div>)}</dl>
      {Boolean(selected.evidence?.length) && <ul aria-label="Case evidence" className="grid grid-cols-2 gap-2">{selected.evidence?.map((photo, i) => <EvidencePhoto key={`${photo.name}:${i}`} photo={photo}/>)}</ul>}
      {selected.actions?.filter(a => canRunAdmin(principal, a.command)).map(a => <Action key={a.label} variant="secondary" className="w-full" onClick={() => { setPending(a); setNotice('') }}>{a.label}</Action>)}
    </div></Dialog>}
    {pending && <Dialog title={`Confirm: ${pending.label}`} onClose={closeAction}><form className="space-y-3" onSubmit={confirm}>
      <p className={muted}>{pending.effect}</p><p className={muted}>Target: {selected?.name ?? pending.command.id}. Your reason is recorded in the session audit log.</p>
      <label className="block text-sm font-semibold text-forest">Reason<textarea className={`${fieldClass} mt-1 py-2`} rows={3} required minLength={8} maxLength={600} value={reason} onChange={e => setReason(e.target.value)}/></label>
      {error && <ErrorState message={error}/>}
      <div className="flex flex-wrap justify-end gap-2"><Action variant="secondary" onClick={closeAction}>Cancel</Action><Action className={pending.destructive ? 'bg-[#873f32] hover:bg-[#74342a]' : ''} type="submit">Confirm action</Action></div>
    </form></Dialog>}
  </div>
}

export default function AdminWorkspace({ path, data, principal, initialRecord, leave, execute }: { path: string; data: AdminData; principal: AdminPrincipal; initialRecord: string | null; leave: () => void; execute: (command: AdminCommand, reason: string) => Promise<string | undefined> }) {
  const [menu, setMenu] = useState(false)
  const main = useRef<HTMLElement>(null)
  const requested = getAdminPage(path)
  const page = requested && canViewAdmin(principal, requested) ? requested : undefined
  useEffect(() => { if (!initialRecord) main.current?.focus({ preventScroll: true }) }, [initialRecord, path])
  return <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)] xl:grid-cols-[15.25rem_minmax(0,1fr)]">
    <a href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:p-3">Skip to administration content</a>
    <aside className="hidden min-h-dvh bg-forest p-4 lg:block" aria-label="Staff console"><div className="sticky top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto px-0.5 py-1"><AdminBrand/><div className="mt-5 border-t border-paper/25 pt-3"><AdminNavigation key={path} page={page} principal={principal} leave={leave}/></div></div></aside>
    <div className="min-w-0">
      <header className="flex min-h-17 flex-wrap items-center justify-between gap-2 border-b border-rule bg-[#fcfaf5] px-4 py-2 sm:px-6 xl:px-8">
        <div className="flex min-w-0 items-center gap-2"><IconButton label="Open administration menu" aria-haspopup="dialog" className="lg:hidden" onClick={() => setMenu(true)}><Menu size={22}/></IconButton><p className="text-sm font-semibold text-forest">Administration <span className="px-1 text-muted">/</span> <span className="font-medium text-muted">{page ? adminPages[page] : 'Access check'}</span></p></div>
        <div className="flex items-center gap-2"><Badge>Session sandbox</Badge><span className="hidden text-sm font-semibold text-forest sm:inline">{principal.label}</span></div>
      </header>
      <main id="main" ref={main} tabIndex={-1} className="mx-auto max-w-[1510px] space-y-4 p-4 sm:p-6 xl:p-8">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2"><div><p className="flex items-center gap-1.5 text-sm font-semibold tracking-[.1em] text-[#765621] uppercase"><ShieldCheck size={16}/> Staff console</p><h1 className="mt-1 font-editorial text-[clamp(2rem,4vw,3rem)] leading-tight font-semibold text-forest">{page ? adminPages[page] : 'Page unavailable'}</h1><p className={`mt-1 ${muted}`}>{page ? descriptions[page] : 'This section does not exist or is not available to this role.'}</p></div><ActionLink href="#/" onClick={leave}><ArrowDownLeft size={16}/> Reader site</ActionLink></div>
        {page === 'overview' ? <AdminOverview data={data}/> : page ? <Management key={`${page}:${initialRecord}`} page={page} data={data} principal={principal} initialRecord={initialRecord} execute={execute}/> : <Empty title="Cannot open this section"><ActionLink href={url('overview')}>Go to overview <ArrowRight size={16}/></ActionLink></Empty>}
        <p className={`${muted} border-t border-rule pt-3`}>Session-only administration. These mock role checks do not provide production authorization. No real payments, identity checks or external moderation actions are performed.</p>
      </main>
    </div>
    {menu && <Dialog drawer title="BookLoop administration" onClose={() => setMenu(false)}><AdminNavigation page={page} principal={principal} close={() => setMenu(false)} leave={leave} light/></Dialog>}
  </div>
}

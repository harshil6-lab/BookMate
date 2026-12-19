import { ArrowDownLeft, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, ChartNoAxesCombined, CircleHelp, CreditCard, Crown, Download, FileText, FlaskConical, Landmark, ReceiptText, ShieldCheck, Wallet } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { billingTotals, borrowerLedger, dayOf, depositHeld, depositPaid, hasPlan, inPeriod, lenderLedger, pendingSettlement, plans, refundedDeposit, settlementAt, settlementItems, subscriptionRows, type FinanceAccount, type LedgerRow, type PaidPlan, type Payout, type Period, type PlanAction } from './finance'
import { freeRates, money, paidPlanRates, percent, rentalAmounts, sumPaise, type MoneyLine } from './money'
import { addDays, dateText } from './listingDetails'
import { monthBins, rentalUrl } from './readerData'
import { labels, type Rental } from './rentalLifecycle'
import { Action, ActionLink, Field, withNext } from './publicUi'
import { Badge, DataTable, Dialog, Empty, ErrorState, fieldClass } from './ui'
import { description, Panel, sectionHeading, surface } from './ReaderDashboard'

const links = [['Billing', '/account/billing', ReceiptText], ['Earnings', '/account/earnings', ChartNoAxesCombined], ['Membership', '/account/membership', Crown]] as const
const metricText = 'font-editorial text-[clamp(1.4rem,2.9vw,2.15rem)] font-semibold leading-tight tabular-nums [overflow-wrap:anywhere]'
type Area = typeof links[number][0]
const colors = { green: 'bg-mosswash text-forest', gold: 'bg-[#f5ead2] text-[#684719]', plain: 'bg-paper text-forest' }
function FinanceHeader({ area, copy, extra, signedIn = true }: { area: Area; copy: string; extra?: ReactNode; signedIn?: boolean }) {
  const Icon = links.find(link => link[0] === area)![2]
  return <>
    <header className="relative isolate overflow-hidden rounded-xl bg-forest px-5 py-5 text-paper sm:px-7 sm:py-6">
      <svg aria-hidden="true" viewBox="0 0 260 150" className="pointer-events-none absolute right-0 bottom-0 -z-10 hidden h-full w-auto text-gold/45 sm:block"><g fill="none" stroke="currentColor"><path d="M62 160a96 96 0 0 1 192 0M76 160a82 82 0 0 1 164 0M90 160a68 68 0 0 1 136 0M104 160a54 54 0 0 1 108 0"/><path d="M158 14v22m-11-11h22M100 49v12m-6-6h12m108-6v12m-6-6h12M129 105v32h58v-32l-29-15zm7 26v-17m11 17v-17m11 17v-17m11 17v-17m11 17v-17m-54 24h64"/></g></svg>
      <p className="flex items-center gap-2 text-sm font-semibold tracking-wider text-gold uppercase"><Icon size={17}/> BookLoop finances</p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3"><div className="max-w-xl"><h1 className="font-editorial text-[clamp(2.2rem,4.5vw,3.35rem)] leading-tight font-semibold">{area}</h1><p className="mt-1 max-w-md text-sm leading-relaxed">{copy}</p></div>{extra}</div>
    </header>
    {signedIn && <nav aria-label="Financial pages" className="flex min-w-0 flex-wrap gap-1 rounded-lg border border-rule bg-white/60 p-1">{links.map(([label, path, Icon]) => <ActionLink key={path} href={`#${path}`} variant="quiet" aria-current={label === area ? 'page' : undefined} className={`gap-1.5 px-2.5 sm:px-4 ${label === area ? 'bg-mosswash' : ''}`}><Icon size={16}/>{label}</ActionLink>)}</nav>}
    <div className="flex items-start gap-2 rounded-lg border border-[#dfd2b6] bg-[#f8efdc] px-3 py-2.5 text-sm text-[#624318]"><FlaskConical size={17} className="mt-0.5 shrink-0"/><p><strong>Sandbox only.</strong> No money moves, no banking details are collected, and changes reset on reload.</p></div>
  </>
}
type Metric = { title: string; value: number; detail: string; icon: typeof Wallet; tone?: keyof typeof colors }
function Metrics({ items }: { items: Metric[] }) {
  return <dl className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">{items.map(({ title, value, detail, icon: Icon, tone = 'plain' }) => <div key={title} className={`${surface} !p-3 sm:!p-4`}>
    <div aria-hidden="true" className={`mb-2 grid size-9 place-items-center rounded-lg ${colors[tone]}`}><Icon size={18}/></div>
    <dt className="text-sm font-semibold text-forest">{title}</dt><dd className={`${metricText} my-0.5 text-forest`}>{money(value)}</dd><dd className={description}>{detail}</dd>
  </div>)}</dl>
}
const allTime: Period = { from: '', to: '' }
function Range({ period, change, today, id }: { period: Period; change: (period: Period) => void; today: string; id: string }) {
  const bad = period.from && period.to && period.from > period.to
  const options = [{ name: 'All time', range: allTime }, { name: 'Last 30 days', range: { from: addDays(today, -29), to: today } }, { name: 'This month', range: { from: `${today.slice(0, 7)}-01`, to: today } }]
  return <fieldset className={`${surface} !p-3`}><legend className="sr-only">Date range</legend><div className="flex flex-wrap items-end justify-between gap-3">
    <div className="min-w-0"><p className="flex items-center gap-1.5 text-sm font-semibold text-forest"><CalendarDays size={16}/> Reporting period</p><div className="mt-1 flex flex-wrap gap-0.5">{options.map(({ name, range }) => {
      const active = period.from === range.from && period.to === range.to
      return <Action key={name} type="button" variant={active ? 'primary' : 'quiet'} aria-pressed={active} className="px-2.5" onClick={() => change(range)}>{name}</Action>
    })}</div></div>
    <div className="grid w-full max-w-sm grid-cols-2 gap-2 sm:w-auto"><Field className="min-w-0" id={`${id}-from`} label="From" type="date" value={period.from} onChange={e => change({ ...period, from: e.target.value })}/><Field className="min-w-0" id={`${id}-to`} label="To" type="date" value={period.to} onChange={e => change({ ...period, to: e.target.value })}/></div>
  </div>{bad && <p role="alert" className="mt-2 text-sm text-[#6e3526]">Choose an end date on or after the start date.</p>}</fieldset>
}
function download(name: string, lines: string[]) {
  const url = URL.createObjectURL(new Blob([['BookLoop · sandbox document', ...lines, '', 'Simulated only. Not a tax invoice or proof of payment. No real funds moved.'].join('\n')], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url; link.download = `bookloop-${name.replace(/[^a-z0-9-]/gi, '-')}.txt`; link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const stamped = (at: string) => <time dateTime={at}>{dateText(dayOf(at))}</time>
function Document({ type, title, id, date, lines, total, totalLabel = 'Total', notes, close, extra, downloadable = true }: {
  type: string; title: string; id: string; date: string; lines: MoneyLine[]; total: number; totalLabel?: string; notes: string[]; close: () => void; extra?: ReactNode; downloadable?: boolean
}) {
  return <Dialog title={type} onClose={close}><div className="space-y-3">
    <div className="rounded-lg bg-paper p-3"><Badge>Simulated document</Badge><h3 className="mt-2 font-editorial text-2xl leading-tight font-semibold text-forest [overflow-wrap:anywhere]">{title}</h3><p className={`${description} [overflow-wrap:anywhere]`}>{id} · {stamped(date)}</p></div>
    {notes.map(note => <p className={`${description} [overflow-wrap:anywhere]`} key={note}>{note}</p>)}
    <dl className="divide-y divide-rule border-y border-rule text-sm">{lines.map((item, i) => <div className="flex justify-between gap-3 py-2" key={`${item.label}:${i}`}><dt className="min-w-0 [overflow-wrap:anywhere] text-muted">{item.label}</dt><dd className="shrink-0 font-semibold tabular-nums text-forest">{money(item.amount)}</dd></div>)}<div className="flex justify-between gap-3 py-2 font-bold text-forest"><dt>{totalLabel}</dt><dd>{money(total)}</dd></div></dl>
    <div className="flex flex-wrap gap-2">{downloadable && <Action onClick={() => download(id, [type, title, `${id} · ${dateText(dayOf(date))}`, ...notes, '', ...lines.map(line => `${line.label}: ${money(line.amount)}`), `${totalLabel}: ${money(total)}`])}><Download size={16}/> Download mock {type.includes('statement') ? 'statement' : 'receipt'}</Action>}{extra}</div>
  </div></Dialog>
}
function LedgerTable({ rows, email, empty, membership = false }: { rows: LedgerRow[]; email: string; empty: string; membership?: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const selected = rows.find(item => item.id === open)
  return <>
    {rows.length ? <DataTable compact caption={membership ? 'Membership billing history' : 'Sandbox transactions'} columns={['Transaction', 'Date', 'Amount', 'Document']} rows={rows.map(row => [
      <div className="min-w-0"><strong className="block text-forest [overflow-wrap:anywhere]">{row.title}</strong><span className={description}>{row.kind} · {row.status}</span></div>, stamped(row.at), <span className="font-semibold tabular-nums text-forest">{money(row.amount)}</span>,
      <Action variant="quiet" className="px-1.5" onClick={() => setOpen(row.id)} aria-label={`View ${row.kind.toLowerCase()} details for ${row.title}, ${row.id}`}><FileText size={16}/> {row.status === 'Recorded' && !row.kind.endsWith('refund') ? 'Invoice' : 'Details'}</Action>,
    ])}/> : <Empty title={empty}><p>No records match this view. Change the date range or filters to see other activity.</p></Empty>}
    {selected && <Document type={selected.kind.endsWith('refund') ? 'Refund details' : 'Mock invoice'} title={selected.title} id={selected.id} date={selected.at}
      notes={[`${selected.kind} · ${selected.status}${selected.method ? ` · ${selected.method}` : ''}`, ...(selected.rental ? [`Rental ${selected.rental.id.toUpperCase()} · ${selected.rental.borrowerName}`] : []), ...(selected.coverage ? [`Coverage: ${selected.coverage}`] : []), ...(selected.status === 'Declined' ? ['Line items show the attempted charge. No payment was recorded.'] : [])]}
      lines={selected.items} total={selected.amount} totalLabel={selected.status === 'Pending' ? 'Amount due' : selected.status === 'Declined' ? 'Amount charged' : 'Recorded total'} close={() => setOpen(null)} downloadable={selected.status === 'Recorded'}
      extra={selected.rental && <ActionLink variant="secondary" href={rentalUrl(selected.rental, email)}>{selected.status === 'Pending' ? 'Open rental checkout' : 'Open rental'} <ArrowRight size={16}/></ActionLink>}/>}
  </>
}
function Tabs({ options, tab, select, label }: { options: readonly string[]; tab: string; select: (next: string) => void; label: string }) {
  return <div role="group" aria-label={label} className="flex flex-wrap gap-1 border-b border-rule pb-2">{options.map(item => <Action key={item} variant={item === tab ? 'primary' : 'quiet'} aria-pressed={item === tab} onClick={() => select(item)}>{item}</Action>)}</div>
}
export function Billing({ rentals, account, email, today, initialTab }: { rentals: Rental[]; account: FinanceAccount; email: string; today: string; initialTab: string | null }) {
  const [period, setPeriod] = useState(allTime)
  const [tab, setTab] = useState(initialTab === 'subscriptions' ? 'Subscriptions' : 'Transactions')
  const [type, setType] = useState('All types')
  const [query, setQuery] = useState('')
  const { borrowed, rows } = borrowerLedger(rentals, email, account.charges)
  const totals = billingTotals(borrowed, rows, period)
  const matching = rows.filter(row => inPeriod(row.at, period) && (type === 'All types' || row.kind === type) && `${row.title} ${row.id} ${row.kind} ${row.status}`.toLowerCase().includes(query.trim().toLowerCase()))
  const deposits = borrowed.filter(r => depositPaid(r) > 0).sort((a, b) => (b.events.at(-1)?.at ?? '').localeCompare(a.events.at(-1)?.at ?? ''))
  return <div className="space-y-3">
    <FinanceHeader area="Billing" copy="Track rental charges, deposits, refunds, and subscription payments in one place."/>
    <Range id="billing" period={period} change={setPeriod} today={today}/>
    <Metrics items={[
      { title: 'Total rental expenditure', value: totals.expenditure, detail: 'Net rental charges in period; excludes held deposits', icon: ReceiptText, tone: 'green' },
      { title: 'Active security deposits', value: totals.held, detail: 'Currently held across all dates', icon: ShieldCheck },
      { title: 'Refunded deposits', value: totals.refunded, detail: 'Deposit portions refunded in period', icon: ArrowDownLeft },
      { title: 'Pending payments', value: totals.pending, detail: 'Approved rental balances due now', icon: CreditCard, tone: 'gold' },
    ]}/>
    <Panel title={tab === 'Transactions' ? 'Transaction history' : tab === 'Deposits & refunds' ? 'Deposit and refund status' : 'Subscription payments'}>
      <Tabs options={['Transactions', 'Deposits & refunds', 'Subscriptions']} tab={tab} select={setTab} label="Billing views"/>
      {tab === 'Transactions' ? <div className="mt-3 space-y-3">
        <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,0.55fr)]"><Field id="billing-search" label="Search transactions" type="search" placeholder="Book, reference, or status" value={query} onChange={e => setQuery(e.target.value)}/>
          <label className="text-sm font-semibold text-forest">Transaction type<select className={`${fieldClass} mt-1.5`} value={type} onChange={e => setType(e.target.value)}>{['All types', 'Rental payment', 'Extension payment', 'Deposit refund', 'Cancellation refund', 'Subscription', 'Payment due'].map(item => <option key={item}>{item}</option>)}</select></label></div>
        <p className={description} role="status">{matching.length} {matching.length === 1 ? 'record' : 'records'}</p>
        <LedgerTable rows={matching} email={email} empty="No matching transactions"/>
      </div> : tab === 'Deposits & refunds' ? <div className="mt-3 space-y-4">
        <div><h3 className="text-base font-semibold text-forest">Current deposit status</h3><p className={description}>All dates, including deposits still held for a return or inspection.</p></div>
        {deposits.length ? <DataTable compact caption="Security deposits" columns={['Rental', 'Held', 'Refunded', 'Status']} rows={deposits.map(r => {
          const held = depositHeld(r), refunded = refundedDeposit(r)
          const status = r.status === 'CANCELLED' ? 'Cancellation processed' : r.refund !== undefined ? refunded === depositPaid(r) ? 'Fully refunded' : refunded > 0 ? 'Partially refunded' : 'Deposit retained' : r.status === 'DISPUTED' ? 'On hold · dispute' : r.status === 'RETURNED' ? 'Refund pending' : 'Held until return'
          return [<ActionLink href={rentalUrl(r, email)} className="text-left [overflow-wrap:anywhere]">{r.book.title}</ActionLink>, money(held), money(refunded), <Badge>{status}</Badge>]
        })}/> : <p className={description}>No collected deposits yet.</p>}
        <h3 className="text-base font-semibold text-forest">Refund transactions in period</h3>
        <LedgerTable rows={rows.filter(row => row.kind.endsWith('refund') && inPeriod(row.at, period))} email={email} empty="No refunds in this period"/>
      </div> : <div className="mt-3 space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className={description}><strong className="text-forest">{money(totals.subscription)}</strong> in simulated subscription payments for this period.</p><ActionLink href="#/account/membership">Manage plans <ArrowRight size={16}/></ActionLink></div><LedgerTable rows={rows.filter(row => row.kind === 'Subscription' && inPeriod(row.at, period))} email={email} empty="No subscription payments yet" membership/></div>}
    </Panel>
  </div>
}

function MonthlyEarnings({ settled, today, period }: { settled: Rental[]; today: string; period: Period }) {
  const first = period.from || settled.map(r => dayOf(settlementAt(r))).sort()[0] || today
  const last = period.to || today
  const months = (key: string) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7))
  const count = Math.max(1, months(last) - months(first) + 1)
  const bins = monthBins(last, Math.min(count, 12)).map(bin => ({ ...bin, amount: sumPaise(settled.filter(r => dayOf(settlementAt(r)).startsWith(bin.key)), r => r.settlement!) }))
  const top = Math.max(1, ...bins.map(bin => bin.amount))
  return <Panel title="Monthly earnings" aside={<Badge>Settled only</Badge>}>
    <p className={`${description} mb-3`}>{count > 12 ? 'Most recent 12 months of the selected period.' : 'Settlement amounts grouped by month.'} Excludes pending settlements.</p>
    {!settled.length ? <p className={`${description} rounded-lg bg-paper p-4`}>No settlements recorded in this period.</p> : <ul className="space-y-2.5">{bins.map(bin => <li key={bin.key} className="grid grid-cols-[4.7rem_minmax(0,1fr)_auto] items-center gap-2 text-sm"><span className="font-semibold text-forest">{bin.label} {bin.key.slice(0, 4)}</span><span className="h-3 overflow-hidden rounded-full bg-mosswash" aria-hidden="true"><span className="block h-full rounded-full bg-forest" style={{ width: `${bin.amount / top * 100}%` }}/></span><span className="font-semibold tabular-nums text-forest">{money(bin.amount)}</span></li>)}</ul>}
  </Panel>
}
function PayoutDetails({ payout, close }: { payout: Payout; close: () => void }) {
  return <Document type="Mock payout statement" title={payout.completed ? 'Completed payout' : 'Pending payout'} id={payout.id} date={payout.completed ?? payout.requested}
    notes={['Destination: BookLoop demo wallet. No bank account is connected.', `Requested ${dateText(dayOf(payout.requested))}.`]}
    lines={payout.settlements.map(item => ({ label: item.title, amount: item.amount }))} total={payout.amount} close={close} totalLabel="Payout amount"/>
}
export function Earnings({ rentals, account, email, today, onRequest, onComplete }: {
  rentals: Rental[]; account: FinanceAccount; email: string; today: string; onRequest: () => Promise<string | undefined>; onComplete?: (id: string) => Promise<string | undefined>
}) {
  const [period, setPeriod] = useState(allTime)
  const [tab, setTab] = useState('Overview')
  const [filter, setFilter] = useState('All statuses')
  const [document, setDocument] = useState<Rental | null>(null)
  const [payoutDoc, setPayoutDoc] = useState<string | null>(null)
  const [mutating, setMutating] = useState(false)
  const [confirm, setConfirm] = useState<'request' | Payout | null>(null)
  const [error, setError] = useState('')
  const { lent, settled, pending, balance } = lenderLedger(rentals, email, account.payouts)
  const paid = settled.filter(r => inPeriod(settlementAt(r), period))
  const completedPayouts = account.payouts.filter(p => p.completed && inPeriod(p.completed, period))
  const payoutHistory = account.payouts.filter(p => inPeriod(p.completed ?? p.requested, period) && (filter === 'All statuses' || Boolean(p.completed) === (filter === 'Completed')))
  const settlementHistory = [...paid, ...pending.filter(r => inPeriod(r.payments.find(p => p.success)!.at, period))].filter(r => filter === 'All statuses' || (r.settlement !== undefined) === (filter === 'Settled')).sort((a, b) => (b.events.at(-1)?.at ?? '').localeCompare(a.events.at(-1)?.at ?? ''))
  const payout = account.payouts.find(p => p.id === payoutDoc)
  const periodRentals = lent.filter(r => inPeriod(r.events[0].at, period))
  const perBook = Array.from(new Map([...periodRentals, ...paid].map(r => [r.book.id, r.book])).values())
    .map(book => ({ book, rentals: periodRentals.filter(r => r.book.id === book.id).length, earned: sumPaise(paid.filter(r => r.book.id === book.id), r => r.settlement!) })).sort((a, b) => b.earned - a.earned || b.rentals - a.rentals)
  const pro = hasPlan(account, 'lender', today)
  const commission = sumPaise(paid, r => r.quote.commission)
  return <div className="space-y-3">
    <FinanceHeader area="Earnings" copy="Follow lending income from rental settlement to your simulated payout." extra={<Action variant="secondary" className="border-gold bg-gold text-ink hover:bg-[#e8c995]" disabled={!balance} onClick={() => { setError(''); setConfirm('request') }}><Wallet size={17}/> Request mock payout</Action>}/>
    <Range period={period} change={setPeriod} today={today} id="earnings"/>
    <Metrics items={[
      { title: 'Total earnings', value: sumPaise(paid, r => r.settlement!), detail: 'Net settlements in period', icon: Landmark, tone: 'green' },
      { title: 'Available balance', value: balance, detail: 'Settled and not allocated to payouts', icon: Wallet, tone: 'green' },
      { title: 'Pending settlements', value: sumPaise(pending, pendingSettlement), detail: 'Estimated on paid rentals; all dates', icon: CalendarDays, tone: 'gold' },
      { title: 'Completed payouts', value: sumPaise(completedPayouts, p => p.amount), detail: `${completedPayouts.length} simulated in period`, icon: ArrowUpRight },
    ]}/>
    <Tabs options={['Overview', 'Settlements', 'Payouts']} tab={tab} select={next => { setTab(next); setFilter('All statuses') }} label="Earnings views"/>
    {tab === 'Overview' ? <>
      <div className="grid gap-3 xl:grid-cols-[1.35fr_1fr]">
        <MonthlyEarnings settled={paid} period={period} today={today}/>
        <Panel title="Rental performance"><dl className="grid grid-cols-2 gap-2">{[
          ['Requests opened', periodRentals.length], ['Settled rentals', paid.length], ['Gross rental income', money(sumPaise(paid, r => r.quote.rent))], ['Platform commission', money(commission)],
        ].map(([label, value]) => <div className="min-w-0 rounded-lg bg-paper p-2.5" key={label}><dt className={description}>{label}</dt><dd className="mt-0.5 font-editorial text-2xl font-semibold text-forest [overflow-wrap:anywhere]">{value}</dd></div>)}</dl>
        <p className={`mt-2 ${description}`}>Commission applies to rent only; each rental keeps its original plan rate. Deposits are not platform revenue.</p></Panel>
      </div>
      <Panel title="Earnings by book">{perBook.length ? <DataTable compact caption="Earnings by physical copy" columns={['Book', 'Requests', 'Net earnings']} rows={perBook.map(({ book, rentals, earned }) => [book.title, rentals, money(earned)])}/> : <Empty title="No lending activity in this period"><p>Published copies can start earning after their rentals are settled.</p></Empty>}</Panel>
      <Panel title="Advanced earnings analytics" aside={<Badge>{pro ? 'Lender Pro' : 'Included in Lender Pro'}</Badge>}>{pro ? <dl className="grid gap-2 sm:grid-cols-3">{[
        ['Average settlement', money(paid.length ? Math.round(sumPaise(paid, r => r.settlement!) / paid.length) : 0)],
        ['Average rental length', `${paid.length ? (paid.reduce((n, r) => n + r.quote.days, 0) / paid.length).toFixed(1) : '0'} days`],
        ['Delivery passed through', money(sumPaise(paid, r => r.quote.delivery))],
      ].map(([label, value]) => <div className="rounded-lg bg-mosswash p-3" key={label}><dt className={description}>{label}</dt><dd className="font-editorial text-2xl font-semibold text-forest">{value}</dd></div>)}</dl> : <><p className={description}>Compare settlement size, rental duration, and delivery income across reporting periods.</p><ActionLink href="#/account/membership">Compare plans <ArrowRight size={16}/></ActionLink></>}</Panel>
    </> : <Panel title={tab === 'Settlements' ? 'Settlement statements' : 'Payout history'} aside={<label className="min-w-0 text-sm font-semibold text-forest">Status<select className={`${fieldClass} mt-1`} value={filter} onChange={e => setFilter(e.target.value)}>{['All statuses', 'Pending', tab === 'Settlements' ? 'Settled' : 'Completed'].map(item => <option key={item}>{item}</option>)}</select></label>}>
      {tab === 'Settlements' ? settlementHistory.length ? <DataTable compact caption="Lender settlements" columns={['Rental', 'Status', 'Amount', 'Statement']} rows={settlementHistory.map(r => [
        <ActionLink href={rentalUrl(r, email)} className="text-left [overflow-wrap:anywhere]">{r.book.title}</ActionLink>, <Badge>{r.settlement !== undefined ? 'Settled' : r.status === 'DISPUTED' ? 'On hold' : 'Pending'}</Badge>, money(r.settlement ?? pendingSettlement(r)),
        <Action variant="quiet" onClick={() => setDocument(r)} aria-label={`View settlement for ${r.book.title}`}><FileText size={16}/> View</Action>,
      ])}/> : <Empty title="No matching settlements"><p>Paid rentals appear here until they’re settled or cancelled.</p></Empty> :
        payoutHistory.length ? <DataTable compact caption="Sandbox payout history" columns={['Reference', 'Status', 'Amount', 'Actions']} rows={payoutHistory.map(p => [
          <div><strong className="text-forest">{p.id}</strong><p className={description}>{stamped(p.completed ?? p.requested)}</p></div>, <Badge>{p.completed ? 'Completed' : 'Pending'}</Badge>, money(p.amount),
          <div className="flex flex-wrap gap-1"><Action variant="quiet" onClick={() => setPayoutDoc(p.id)} aria-label={`View payout ${p.id}`}>Statement</Action>{!p.completed && onComplete && <Action variant="secondary" onClick={() => { setError(''); setConfirm(p) }}>Simulate completion</Action>}</div>,
        ])}/> : <Empty title="No payouts in this view"><p>Request a mock payout when you have an available balance.</p></Empty>}
    </Panel>}
    {document && <Document type="Settlement statement" title={document.book.title} id={`STL-${document.id}`} date={document.settlement !== undefined ? settlementAt(document) : document.events.at(-1)!.at}
      notes={[document.settlement !== undefined ? 'Settled in the sandbox. This is not a bank transfer.' : `Estimated · ${labels[document.status]}. Available for payout only after settlement.`, `Locked lender commission: ${percent(document.quote.lenderBps)} of rent.`]} lines={settlementItems(document)} total={document.settlement ?? pendingSettlement(document)} close={() => setDocument(null)} totalLabel="Net settlement" extra={<ActionLink href={rentalUrl(document, email)}>Open rental <ArrowRight size={16}/></ActionLink>}/>}
    {payout && <PayoutDetails payout={payout} close={() => setPayoutDoc(null)}/>}
    {confirm && <Dialog title={confirm === 'request' ? 'Request a mock payout?' : 'Complete this demo payout?'} onClose={() => setConfirm(null)}><div className="space-y-3">
      <p className={description}>{confirm === 'request' ? `This sets aside your full available balance of ${money(balance)}. Authorized administrators can record sandbox completion.` : `This records ${money(confirm.amount)} as paid in the sandbox.`} No money will be sent and no bank details are needed.</p>
      {error && <ErrorState message={error}/>}
      <Action disabled={mutating} onClick={async () => {
        setMutating(true)
        try {
          const issue = confirm === 'request' ? await onRequest() : await onComplete?.(confirm.id)
          if (issue) setError(issue); else { setConfirm(null); setTab('Payouts'); setFilter('All statuses'); setPeriod(allTime) }
        } finally { setMutating(false) }
      }}>{confirm === 'request' ? 'Confirm mock payout request' : 'Record simulated completion'}</Action>
    </div></Dialog>}
  </div>
}

const planIcons = { free: BookOpen, reader: Crown, lender: Landmark }
function FeeExample() {
  const [reader, setReader] = useState(false)
  const [lender, setLender] = useState(false)
  const example = rentalAmounts(500, 14, 20000, 0, { borrowerBps: reader ? paidPlanRates.borrowerBps : freeRates.borrowerBps, lenderBps: lender ? paidPlanRates.lenderBps : freeRates.lenderBps })
  return <Panel title="What a rental costs" aside={<Badge>Worked example</Badge>}>
    <p className={description}>A {money(example.daily)} per day book for 14 days, with pickup and a {money(example.deposit)} refundable deposit. Try each fee rate without changing your membership.</p>
    <fieldset className="mt-2 flex flex-wrap gap-x-4"><legend className="sr-only">Example plan rates</legend>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-forest"><input type="checkbox" className="size-4 accent-forest" checked={reader} onChange={e => setReader(e.target.checked)}/> Borrower has Reader Plus</label>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-forest"><input type="checkbox" className="size-4 accent-forest" checked={lender} onChange={e => setLender(e.target.checked)}/> Lender has Lender Pro</label>
    </fieldset>
    <div className="mt-2 grid gap-2 sm:grid-cols-2" aria-live="polite">
      {[
        { title: 'Borrower pays', lines: [['Rental subtotal', example.rent], [`Service fee (${percent(example.borrowerBps)})`, example.fee], ['Refundable deposit', example.deposit]], total: example.total },
        { title: 'Lender earns', lines: [['Rental subtotal', example.rent], [`Commission (${percent(example.lenderBps)})`, -example.commission]], total: example.lenderEarnings },
      ].map(item => <div className="rounded-lg bg-paper p-3 text-sm" key={item.title}><h3 className="font-bold text-forest">{item.title}</h3><dl className="mt-1 space-y-1">{item.lines.map(([label, value]) => <div className="flex justify-between gap-2 text-muted" key={label}><dt>{label}</dt><dd className="shrink-0 text-forest">{money(Number(value))}</dd></div>)}<div className="flex justify-between gap-2 border-t border-rule pt-1 font-bold text-forest"><dt>Total</dt><dd>{money(item.total)}</dd></div></dl></div>)}
    </div>
    <p className={`mt-2 ${description}`}>Platform transaction revenue: <strong className="text-forest">{money(example.platformRevenue)}</strong> from the borrower fee plus lender commission. The deposit is excluded.</p>
  </Panel>
}
export function PlanCards({ actions }: { actions: (id: keyof typeof plans) => ReactNode }) {
  return <div className="grid items-stretch gap-3 md:grid-cols-3">{(['free', 'reader', 'lender'] as const).map(id => {
    const plan = plans[id], Icon = planIcons[id]
    return <article key={id} className={`flex min-w-0 flex-col rounded-xl border p-4 sm:p-5 ${id === 'reader' ? 'border-forest/20 bg-mosswash' : id === 'lender' ? 'border-[#dfd2b6] bg-[#fbf4e5]' : 'border-rule bg-white/75'}`}>
      <span className="mb-2 grid size-10 place-items-center rounded-lg border border-forest/15 bg-white/70 text-forest"><Icon size={20}/></span>
      <h3 className="font-editorial text-2xl font-semibold text-forest">{plan.name}</h3><p className={description}>{plan.description}</p>
      <p className="my-3 text-forest"><strong className={metricText}>{money(plan.price)}</strong> <span className={description}>/ month</span></p>
      <ul className="mb-3 flex-1 space-y-1.5 border-t border-forest/15 pt-3 text-sm text-ink">{plan.features.map(item => <li key={item} className="flex gap-2"><span className="shrink-0 text-forest" aria-hidden="true">✓</span>{item}</li>)}</ul>
      {actions(id)}
    </article>
  })}</div>
}
export function MembershipWorkspace({ account, today, email, profileReady, signedIn, onAction }: { account: FinanceAccount; today: string; email: string; profileReady: boolean; signedIn: boolean; onAction: (id: PaidPlan, action: PlanAction) => Promise<string | undefined> }) {
  const [view, setView] = useState('Compare plans')
  const [period, setPeriod] = useState(allTime)
  const [mutating, setMutating] = useState(false)
  const [confirm, setConfirm] = useState<{ id: PaidPlan; action: PlanAction } | null>(null)
  const [error, setError] = useState('')
  const ask = (id: PaidPlan, action: PlanAction) => { setError(''); setConfirm({ id, action }) }
  const active = (id: PaidPlan) => hasPlan(account, id, today)
  const names = { upgrade: 'Activate', cancel: 'Cancel', renew: 'Renew', resume: 'Resume' }
  const renewal = (id: PaidPlan) => {
    const info = account.memberships[id]
    if (!info) return <Action onClick={() => ask(id, 'upgrade')}>Activate {plans[id].name}</Action>
    if (!active(id)) return <Action onClick={() => ask(id, 'renew')}>Renew {plans[id].name}</Action>
    return info.cancelling ? <Action variant="secondary" onClick={() => ask(id, 'resume')}>Keep plan active</Action> :
      <div className="flex flex-wrap gap-1"><Action variant="secondary" onClick={() => ask(id, 'renew')}>Renew one month</Action><Action variant="quiet" onClick={() => ask(id, 'cancel')}>Cancel plan</Action></div>
  }
  return <div className="space-y-3">
    <FinanceHeader area="Membership" copy="Start free, add a paid plan, or combine Reader Plus and Lender Pro on the same account." signedIn={profileReady}/>
    {profileReady && <Tabs options={['Compare plans', 'My plans', 'Billing history']} tab={view} select={setView} label="Membership views"/>}
    {view === 'Compare plans' ? <div className="space-y-3"><h2 className={sectionHeading}>Compare plans</h2><PlanCards actions={id => id === 'free' ? <div className="min-h-11 pt-2 text-sm font-semibold text-forest">{profileReady ? 'Included with your account' : 'No membership required'}</div> : profileReady ? active(id) ? <Action variant="secondary" onClick={() => setView('My plans')}>Manage {plans[id].name}</Action> : renewal(id) : <ActionLink variant="secondary" href={withNext(signedIn ? '/onboarding' : '/signin', '/account/membership')}>{signedIn ? 'Complete profile' : 'Sign in to try'} <ArrowRight size={16}/></ActionLink>}/>
      <div className="flex items-start gap-2 rounded-lg border border-rule bg-white/70 p-3"><CircleHelp className="mt-0.5 shrink-0 text-forest" size={18}/><p className={description}>Paid plans change only their own fee: Reader Plus lowers the borrower fee; Lender Pro lowers the lender commission. Rates are locked when a rental request is submitted, including for its extensions.</p></div>
      <FeeExample/>
    </div> : view === 'My plans' ? <Panel title="Your memberships"><p className={`${description} mb-3`}>Free is always included. Paid plans renew only when you simulate a renewal. Cancellation keeps benefits until the listed end date; it does not create a refund.</p><div className="grid gap-3 sm:grid-cols-2">{(['reader', 'lender'] as const).map(id => {
      const info = account.memberships[id]
      return <article key={id} className="space-y-2 rounded-lg border border-rule bg-paper p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-editorial text-xl font-semibold text-forest">{plans[id].name}</h3><Badge>{active(id) ? info?.cancelling ? 'Ends after current term' : 'Active' : info ? 'Expired' : 'Not active'}</Badge></div>
        <p className={description}>{money(plans[id].price)} / month{info && ` · ${active(id) ? 'Ends' : 'Ended'} ${dateText(info.end)}`}</p>{renewal(id)}</article>
    })}</div></Panel> : <div className="space-y-3"><Range id="membership" period={period} change={setPeriod} today={today}/><Panel title="Membership billing history"><LedgerTable email={email} rows={subscriptionRows(account.charges).filter(row => inPeriod(row.at, period))} empty="No membership charges yet" membership/></Panel></div>}
    {confirm && <Dialog title={`${names[confirm.action]} ${plans[confirm.id].name}?`} onClose={() => setConfirm(null)}><div className="space-y-3">
      <p className={description}>{confirm.action === 'cancel' ? 'Benefits continue until the paid term ends. No refund or charge will be recorded.' : confirm.action === 'resume' ? 'Remove the cancellation flag. This does not charge you or enable automatic payments.' : `Record a simulated ${money(plans[confirm.id].price)} charge for one month. Your other plan and existing rentals stay unchanged. No payment details are needed.`}</p>
      {error && <ErrorState message={error}/>}
      <Action disabled={mutating} onClick={async () => {
        setMutating(true)
        try {
          const issue = await onAction(confirm.id, confirm.action)
          if (issue) setError(issue); else { setConfirm(null); setView('My plans') }
        } finally { setMutating(false) }
      }}>Confirm {confirm.action === 'renew' ? 'renewal' : confirm.action === 'cancel' ? 'cancellation' : confirm.action === 'resume' ? 'resume' : 'upgrade'}</Action>
    </div></Dialog>}
  </div>
}

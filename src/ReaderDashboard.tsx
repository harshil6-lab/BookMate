import { ArrowRight, ArrowUpRight, Bell, BookOpen, CalendarDays, ChevronRight, Clock3, Handshake, IndianRupee, LibraryBig, Plus, Repeat2, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { ReaderProfile } from './authService'
import type { Book } from './catalog'
import { money } from './money'
import { dateText, dateKey } from './listingDetails'
import MarketBookCard, { type MarketActions } from './MarketBookCard'
import { labels, type Rental } from './rentalLifecycle'
import { completionDate, daysBetween, monthBins, rentalUrl, type ReaderEvent, type ReaderSummary } from './readerData'
import { Action, ActionLink, routeHref } from './publicUi'
import { Badge, Empty } from './ui'

export const surface = 'min-w-0 rounded-xl border border-rule bg-white/75 p-4 sm:p-5'
export const description = 'text-sm leading-relaxed text-muted'
export const sectionHeading = 'font-editorial text-2xl leading-tight font-semibold text-forest'
export function Panel({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return <section className={surface}><div className="mb-3 flex flex-wrap items-center justify-between gap-x-3"><h2 className={sectionHeading}>{title}</h2>{aside}</div>{children}</section>
}
export function FilterLinks({ label, options, selected, url }: { label: string; options: readonly { name: string; count?: number }[]; selected: string; url: (name: string) => string }) {
  return <nav aria-label={label} className="flex flex-wrap gap-x-3 gap-y-1 border-b border-rule">
    {options.map(({ name, count }) => <a key={name} href={url(name)} aria-current={selected === name ? 'page' : undefined} className={`inline-flex min-h-11 items-center gap-1.5 border-b-2 px-1 text-sm font-semibold ${selected === name ? 'border-forest text-forest' : 'border-transparent text-muted hover:text-forest'}`}>{name}{count !== undefined && <span className="rounded-full bg-mosswash px-1.5 py-0.5 text-xs text-forest">{count}</span>}</a>)}
  </nav>
}

function FolioArt() {
  return <svg aria-hidden="true" viewBox="0 0 320 210" fill="none" className="pointer-events-none absolute right-0 bottom-0 hidden h-full w-auto text-[#d8b67d] md:block">
    <g stroke="currentColor" strokeWidth="1.15">
      <path d="M84 172a100 100 0 0 1 200 0M100 172a84 84 0 0 1 168 0M71 174h225m-210 7h196m-168 9h138"/>
      <path d="M112 173v-69h20v69m-20-61h20m-20 51h20m4 10v-91h25v91m-25-80h25m-25 66h25m5 14v-61h15v61m-15-53h15m4 53V66h24v107m-24-96h24m-24 9h24m-24 74h24m8-62 19-6 23 75-19 6-23-75Zm3 10 19-6m-2 60 19-6"/>
      <path d="M57 98v24m-12-12h24m194-58v24m-12-12h24m18 56v14m-7-7h14M91 55v14m-7-7h14"/>
      <circle cx="184" cy="36" r="5"/><circle cx="73" cy="144" r="3"/><circle cx="278" cy="99" r="3"/>
    </g>
  </svg>
}
function Metric({ icon: Icon, label, value, note, href }: { icon: typeof BookOpen; label: string; value: string | number; note: string; href?: string }) {
  const inner = <><span className="flex items-center justify-between gap-2"><span className="grid size-9 place-items-center rounded-md bg-mosswash text-forest"><Icon size={18}/></span>{href && <ArrowUpRight size={15} className="text-forest" aria-hidden="true"/>}</span><span className="mt-3 block text-sm font-semibold text-muted">{label}</span><strong className="mt-0.5 block font-editorial text-3xl leading-tight font-semibold text-forest">{value}</strong><span className={`mt-1 block ${description}`}>{note}</span></>
  return href ? <a className={`${surface} block hover:border-forest/45`} href={href}>{inner}</a> : <div className={surface}>{inner}</div>
}
function RentalRows({ rows, email, empty, due, today }: { rows: Rental[]; email: string; empty: string; due?: boolean; today: string }) {
  return rows.length ? <ul className="divide-y divide-rule">{rows.slice(0, 4).map(r => {
    const left = daysBetween(today, r.quote.end)
    return <li key={r.id}><a href={rentalUrl(r, email)} className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-2.5 hover:text-forest hover:underline">
      <span className="min-w-0"><span className="block text-sm font-semibold text-forest [overflow-wrap:anywhere]">{r.book.title}</span><span className={description}>{due ? dateText(r.quote.end) : r.lender === email ? `Borrower: ${r.borrowerName}` : `Lender: ${r.lenderName}`}</span></span>
      <span className="flex items-center gap-1.5"><Badge>{due ? left === 0 ? 'Due today' : `In ${left} ${left === 1 ? 'day' : 'days'}` : labels[r.status]}</Badge><ChevronRight size={15} className="text-forest" aria-hidden="true"/></span>
    </a></li>
  })}</ul> : <p className={`${description} rounded-lg bg-paper px-3 py-4`}>{empty}</p>
}
function Feed({ events, read, onRead, empty, compact }: { events: ReaderEvent[]; read?: string[]; onRead?: (ids: string[]) => void; empty: string; compact?: boolean }) {
  return events.length ? <ul className="divide-y divide-rule">{events.map(event => <li key={event.id} className="flex flex-wrap items-start gap-2 py-2">
    <a href={event.href} onClick={() => onRead?.([event.id])} className="flex min-h-11 min-w-0 flex-1 basis-40 items-start gap-2 rounded hover:underline">
      <span className="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-mosswash text-forest">{read ? <Bell size={14}/> : <Clock3 size={14}/>}</span>
      <span className="min-w-0 [overflow-wrap:anywhere]"><span className="block text-sm font-semibold text-forest">{event.title}{read && !read.includes(event.id) && <span className="ml-2 inline-flex rounded bg-[#f1e1c3] px-1.5 py-0.5 align-middle text-xs text-[#624318]">New</span>}</span><span className={`block ${description}`}>{event.text}</span>{!compact && <time dateTime={event.at} className={description}>{new Date(event.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</time>}</span>
    </a>
    {!compact && read && !read.includes(event.id) && <Action variant="quiet" onClick={() => onRead?.([event.id])}>Mark read</Action>}
  </li>)}</ul> : <p className={description}>{empty}</p>
}

export default function ReaderDashboard({ profile, email, summary: s, read, books, actions, notices, timeline, onRead, plus }: { profile: ReaderProfile; email: string; summary: ReaderSummary; read: string[]; books: Book[]; actions: MarketActions; notices: ReaderEvent[]; timeline: ReaderEvent[]; onRead: (ids: string[]) => void; plus: boolean }) {
  const today = dateKey(new Date())
  const overdue = s.borrowing.filter(r => r.status === 'OVERDUE').length
  const unread = notices.filter(n => !read.includes(n.id))
  const overviewMetrics = [
    { icon: BookOpen, label: 'Active rentals', value: s.active.length, note: overdue ? `${overdue} overdue` : 'Books in your care', href: '#/account/rentals?tab=Active' },
    { icon: CalendarDays, label: 'Upcoming returns', value: s.upcoming.length, note: s.upcoming[0] ? `Next · ${dateText(s.upcoming[0].quote.end)}` : 'No scheduled returns', href: '#/account/rentals?tab=Active' },
    { icon: Handshake, label: 'Books currently lent', value: s.lent.length, note: 'Copies with borrowers', href: '#/account/listings?tab=Rented' },
    { icon: IndianRupee, label: 'Total earnings', value: money(s.earnings), note: 'Recorded sandbox settlements', href: '#/account/earnings' },
  ]
  return <div className="space-y-5">
    <section className="relative isolate overflow-hidden rounded-xl bg-forest px-5 py-7 text-paper sm:px-7 sm:py-9">
      <FolioArt/>
      <div className="relative max-w-[35rem] md:max-w-[65%]">
        <p className="flex items-center gap-2 text-sm font-semibold tracking-[.14em] text-gold uppercase"><BookOpen size={17}/> Reader dashboard</p>
        <h1 className="mt-2 font-editorial text-[clamp(2.1rem,4.5vw,3.65rem)] leading-[1.06] font-semibold tracking-tight [overflow-wrap:anywhere]">Welcome back, {profile.name.trim().split(/\s+/)[0]}.</h1>
        <p className="mt-3 max-w-sm text-sm leading-relaxed text-paper sm:text-base">Keep track of the books you borrow, the copies you lend, and what you’d like to read next.</p>
        <div className="mt-5 flex flex-wrap gap-2"><ActionLink variant="secondary" className="border-gold bg-gold text-ink hover:bg-[#e0c18b]" href="#/marketplace">Find a book <ArrowRight size={16}/></ActionLink><ActionLink variant="secondary" className="border-paper/60 text-paper hover:bg-white/10" href="#/account/list-a-book"><Plus size={16}/> List a book</ActionLink></div>
      </div>
    </section>
    <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4" aria-label="Account totals">{overviewMetrics.map(metric => <Metric key={metric.label} {...metric}/>)}</div>
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="grid gap-4">
        <Panel title="Upcoming return deadlines" aside={<ActionLink href="#/account/rentals">My rentals <ArrowRight size={15}/></ActionLink>}>
          {overdue > 0 && <ActionLink variant="secondary" className="mb-2 border-[#c6a97a] bg-[#f6ead9] text-[#63421a]" href="#/account/rentals?tab=Overdue">{overdue} overdue {overdue === 1 ? 'return' : 'returns'} <ArrowRight size={15}/></ActionLink>}
          <RentalRows rows={s.upcoming} due today={today} email={email} empty="No upcoming return deadlines."/>
        </Panel>
        <Panel title="Pending rental requests" aside={<Badge>{s.pending.length} pending</Badge>}><RentalRows rows={s.pending} today={today} email={email} empty="No requests are waiting for approval."/></Panel>
        <Panel title="Recent activity" aside={<ActionLink href="#/account/notifications">Notifications <ArrowRight size={15}/></ActionLink>}><Feed events={timeline.slice(0, 4)} empty="Rental, listing, and wishlist updates will appear here."/></Panel>
      </div>
      <div className="grid gap-4">
        <Panel title="Notifications" aside={<ActionLink href="#/account/notifications">View all <ArrowRight size={15}/></ActionLink>}><p className={`mb-1 ${description}`}>{unread.length ? `${unread.length} unread` : 'You’re all caught up'}</p><Feed events={(unread.length ? unread : notices).slice(0, 3)} compact read={read} onRead={onRead} empty="No notifications yet."/></Panel>
        <Panel title="Books currently lent"><RentalRows rows={s.lent} today={today} email={email} empty="You don’t have any copies out with borrowers."/></Panel>
        <Panel title="Quick actions"><div className="grid gap-1">{[
          { icon: LibraryBig, label: 'Manage my listings', href: '/account/listings' },
          { icon: BookOpen, label: 'Update reading progress', href: '/account/bookshelf?tab=Currently%20reading' },
          { icon: Repeat2, label: 'See my impact', href: '/account/impact' },
          { icon: IndianRupee, label: 'View billing and receipts', href: '/account/billing' },
        ].map(({ icon: Icon, label, href }) => <ActionLink key={href} href={routeHref(href)} className="justify-start rounded-lg bg-paper px-3 hover:bg-mosswash hover:no-underline"><Icon size={17}/><span className="flex-1">{label}</span><ArrowRight size={15}/></ActionLink>)}</div></Panel>
      </div>
    </div>
    <section><div className="mb-3 flex flex-wrap items-end justify-between gap-x-3"><div><h2 className={sectionHeading}>Recommended for you</h2><p className={description}>{plus ? 'Reader Plus picks based on your shelf, interests, and local availability.' : 'Available copies, with your reading interests first.'}</p></div><ActionLink href="#/marketplace">Explore marketplace <ArrowRight size={15}/></ActionLink></div>
      {books.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{books.map(book => <MarketBookCard key={book.id} book={book} actions={actions}/>)}</div> : <Empty title="No available recommendations"><ActionLink href="#/marketplace">Browse the catalog</ActionLink></Empty>}
    </section>
    <p className={description}>Demo workspace. Changes stay in this tab and reset on reload, except unpublished listing drafts saved on this device.</p>
  </div>
}

function MonthlyBars({ bins }: { bins: { key: string; label: string; value: number; other?: number }[] }) {
  const max = Math.max(1, ...bins.map(bin => bin.value + (bin.other ?? 0)))
  return <ul className="space-y-3">{bins.map(({ key, label, value, other }) => <li className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-2 text-sm" key={key}><span className="font-semibold text-forest">{label}</span><span aria-hidden="true" className="flex h-2.5 overflow-hidden rounded-full bg-mosswash"><span className="bg-forest" style={{ width: `${100 * value / max}%` }}/>{other !== undefined && <span className="bg-[#ae8243]" style={{ width: `${100 * other / max}%` }}/>}</span><span className="text-muted">{other === undefined ? value : `${value} borrowed · ${other} lent`}</span></li>)}</ul>
}
export function Impact({ summary: s, email, circles }: { summary: ReaderSummary; email: string; circles: string[] }) {
  const [period, setPeriod] = useState(6)
  const bins = monthBins(dateKey(new Date()), period).map(bin => {
    const matches = s.completed.filter(r => completionDate(r)?.slice(0, 7) === bin.key)
    return { ...bin, value: matches.filter(r => r.borrower === email).length, other: matches.filter(r => r.lender === email).length }
  })
  return <div className="mt-5 space-y-4">
    <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
      <Metric icon={Repeat2} label="Completed reuse cycles" value={s.completed.length} note="One per completed rental"/>
      <Metric icon={LibraryBig} label="Books circulated" value={s.circulated} note="Unique physical copies"/>
      <Metric icon={IndianRupee} label="Estimated purchase costs avoided" value={s.savings.length ? money(s.avoided) : '—'} note={`${s.savings.length} completed ${s.savings.length === 1 ? 'borrow' : 'borrows'} with a reference price`}/>
      <Metric icon={Users} label="Community participation" value={circles.length} note="Reading circles joined"/>
    </div>
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Panel title="Completed reuse cycles by month" aside={<div className="flex gap-1">{[3, 6].map(n => <Action key={n} variant={period === n ? 'primary' : 'secondary'} aria-pressed={period === n} onClick={() => setPeriod(n)}>{n} months</Action>)}</div>}><MonthlyBars bins={bins}/></Panel>
      <Panel title="How impact is counted"><ul className={`space-y-2 ${description}`}><li>A reuse cycle counts when a rental is marked completed. A physical copy can complete multiple cycles.</li><li>Estimated purchase costs avoided compare a completed borrow’s listed or demo reference purchase price with its net sandbox charges after refunds. Rentals without a reference price are excluded. This is not verified savings.</li><li>Community participation counts reading circles joined in this demo, not attendance.</li></ul>
        {circles.length > 0 && <ul className="mt-3 flex flex-wrap gap-1.5">{circles.map(circle => <li key={circle}><Badge>{circle}</Badge></li>)}</ul>}
        <ActionLink href="#/community">Explore reading circles <ArrowRight size={15}/></ActionLink>
      </Panel>
    </div>
  </div>
}

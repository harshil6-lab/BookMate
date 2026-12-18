import { ArrowRight, Bell, BookOpen, CalendarClock, Check, CheckCheck, CreditCard, Crown, Handshake, MessageCircle, SlidersHorizontal, Users } from 'lucide-react'
import { useState } from 'react'
import { Action } from './publicUi'
import { Badge, Dialog, Empty, fieldClass } from './ui'
import { description, sectionHeading, surface } from './ReaderDashboard'
import { categories, type ChatCommand, type ContactSettings, type Notice, type NoticeCategory } from './realtime'
import type { Book } from './catalog'
import { listingPath } from './listingDetails'

const icons = { Messages: MessageCircle, Rentals: Handshake, Payments: CreditCard, Returns: CalendarClock, Extensions: CalendarClock, Availability: BookOpen, Community: Users, Subscriptions: Crown }
const detail: Record<NoticeCategory, string> = { Messages: 'New private and club messages', Rentals: 'Requests, decisions and handovers', Payments: 'Sandbox payments, refunds and settlements', Returns: 'Due dates and overdue reminders', Extensions: 'Extension requests and decisions', Availability: 'Watched copies becoming bookable', Community: 'Follows, reactions, replies and club updates', Subscriptions: 'Membership previews and plan updates' }
export default function NotificationCenter({ notices, prefs, books, send }: { notices: Notice[]; prefs: ContactSettings; books: Book[]; send: (command: ChatCommand) => string | undefined }) {
  const [scope, setScope] = useState<'All' | 'Unread'>('All')
  const [category, setCategory] = useState('All categories')
  const [preferences, setPreferences] = useState(false)
  const unread = notices.filter(n => !prefs.read.includes(n.id))
  const filtered = (scope === 'Unread' ? unread : notices).filter(n => category === 'All categories' || n.category === category)
  const read = (ids: string[]) => send({ action: 'notice.read', ids })
  const watched = books.filter(b => prefs.watched.includes(b.id))
  return <div className="mt-5 space-y-4">
    <section className={`${surface} grid items-center gap-3 md:grid-cols-[minmax(0,1fr)_auto]`}>
      <div className="flex items-center gap-3"><span className="grid size-12 shrink-0 place-items-center rounded-lg bg-mosswash text-forest"><Bell size={22}/></span><div><h2 className={sectionHeading} aria-live="polite">{unread.length} unread {unread.length === 1 ? 'notification' : 'notifications'}</h2><p className={description}>Updates from your BookLoop session. No emails or push alerts are sent.</p></div></div>
      <div className="flex flex-wrap gap-2"><Action variant="secondary" onClick={() => setPreferences(true)}><SlidersHorizontal size={17}/> Preferences</Action><Action disabled={!unread.length} onClick={() => read(unread.map(n => n.id))}><CheckCheck size={17}/> Mark all as read</Action></div>
    </section>
    <section className={surface}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3 border-b border-rule pb-3">
        <div className="flex flex-wrap gap-1" aria-label="Notification read filter">{(['All', 'Unread'] as const).map(item => <Action key={item} variant={scope === item ? 'primary' : 'quiet'} aria-pressed={scope === item} onClick={() => setScope(item)}>{item}</Action>)}</div>
        <label className="block min-w-0 text-sm font-semibold text-forest">Category<select value={category} onChange={e => setCategory(e.target.value)} className={`${fieldClass} mt-1`}><option>All categories</option>{categories.map(item => <option key={item}>{item}</option>)}</select></label>
      </div>
      {filtered.length ? <ul className="divide-y divide-rule">{filtered.map(item => {
        const seen = prefs.read.includes(item.id)
        const Icon = icons[item.category]
        return <li key={item.id} className={`flex flex-wrap items-center gap-1 rounded-lg px-2 py-2 sm:gap-3 ${seen ? '' : 'bg-[#f8f4e9]'}`}><a href={item.href} onClick={() => read([item.id])} className="flex min-h-11 min-w-0 flex-1 basis-48 items-start gap-2 rounded-md py-1 hover:underline">
          <span className="mt-1 grid size-9 shrink-0 place-items-center rounded-lg bg-mosswash text-forest"><Icon size={17}/></span>
          <span className="min-w-0 space-y-0.5 [overflow-wrap:anywhere]"><span className="flex flex-wrap items-center gap-1.5"><strong className="text-sm text-forest">{item.title}</strong>{item.priority && <Badge>Reader Plus priority</Badge>}{!seen && <Badge>New</Badge>}</span><span className={`block ${description}`}>{item.text}</span><span className={`block ${description}`}>{item.category} · <time dateTime={item.at}>{new Date(item.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time></span></span>
        </a>{!seen ? <Action variant="quiet" onClick={() => read([item.id])} aria-label={`Mark ${item.title} as read`}><Check size={16}/> Mark read</Action> : <ArrowRight size={16} className="mr-2 text-muted" aria-hidden="true"/>}</li>
      })}</ul> : <Empty title={scope === 'Unread' ? 'You’re caught up' : 'No notifications here'}><p>Try another category or adjust your preferences.</p></Empty>}
    </section>
    {preferences && <Dialog title="Notification preferences" onClose={() => setPreferences(false)}>
      <p className={`mb-3 ${description}`}>Choose which categories appear in your notification center and unread badge. Preferences apply to this demo session only.</p>
      <fieldset className="divide-y divide-rule"><legend className="sr-only">In-app notifications</legend>{categories.map(item => <label key={item} className="flex min-h-11 items-center justify-between gap-3 px-1 py-2 text-sm"><span><strong className="block text-forest">{item}</strong><span className={description}>{detail[item]}</span></span><input type="checkbox" className="size-5 shrink-0 accent-forest" checked={!prefs.disabled.includes(item)} onChange={() => send({ action: 'notice.preference', category: item })}/></label>)}</fieldset>
      <section className="mt-4 border-t border-rule pt-3"><h3 className={sectionHeading}>Watched copies</h3>{watched.length ? <ul className="divide-y divide-rule">{watched.map(book => <li key={book.id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><a className="inline-flex min-h-11 items-center font-semibold text-forest hover:underline" href={`#${listingPath(book)}`}>{book.title}</a><Action variant="quiet" aria-label={`Stop watching ${book.title}`} onClick={() => send({ action: 'availability.watch', id: book.id })}>Stop watching</Action></li>)}</ul> : <p className={description}>Watch a physical copy from its listing to get a demo alert when it can be booked.</p>}</section>
      <Action className="mt-3" onClick={() => setPreferences(false)}>Done</Action>
    </Dialog>}
  </div>
}

import { ArrowLeft, ArrowRight, BadgeCheck, Bell, BookOpen, CalendarDays, ChevronLeft, ChevronRight, Flag, Heart, Image as ImageIcon, MapPin, MessageCircle, Share2, ShieldCheck, Star } from 'lucide-react'
import { ModerationAdvice } from './ai/Advice'
import { useState, type FormEvent, type ReactNode } from 'react'
import { inr, type Book } from './catalog'
import InspectionViewer, { DetailPhoto } from './InspectionViewer'
import { addDays, availabilityFor, businessDay, bookFacts, calculateRental, dateKey, dateText, getMedia, isSample, lenderName, listingPath, sampleLender, unavailable, type RentalQuote } from './listingDetails'
import { Action, ActionLink, Field, kicker, pageWidth, routeHref, withNext } from './publicUi'
import { Badge, Dialog, IconButton, fieldClass } from './ui'
import { money, percent, type RentalRates } from './money'

const panel = 'min-w-0 rounded-xl border border-rule bg-white/70 p-4 sm:p-6'
const sectionTitle = 'font-editorial text-2xl font-semibold text-forest sm:text-[1.7rem]'
const body = 'text-sm leading-relaxed text-muted'
const sampleSubtitle = 'Timeless lessons on wealth, greed, and happiness'

function Section({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return <section className={panel}><h2 className={`${sectionTitle} flex items-center gap-2.5`}>{icon}{title}</h2><div className="mt-4">{children}</div></section>
}
function Facts({ values }: { values: [string, string][] }) {
  return <dl className="grid grid-cols-2 gap-3 sm:gap-4">{values.map(([key, value]) => <div className="min-w-0 border-b border-rule pb-2.5" key={key}><dt className="text-sm font-semibold text-forest">{key}</dt><dd className={`mt-0.5 ${body} [overflow-wrap:anywhere]`}>{value || unavailable}</dd></div>)}</dl>
}
function Gallery({ book }: { book: Book }) {
  const photos = getMedia(book)?.photos ?? []
  const [selected, setSelected] = useState<number | null>(null)
  return <Section title="Condition photographs" icon={<ImageIcon size={22}/>}>
    <p className={body}>{isSample(book) ? 'Illustrative demo photographs, not evidence of a lender’s actual copy.' : photos.length ? 'Lender-uploaded photographs of this physical copy.' : 'Not provided. Ask the lender for photographs before requesting a rental.'}</p>
    {photos.length > 0 && <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">{photos.map((photo, index) => <Action key={index} variant="secondary" className="min-w-0 flex-col overflow-hidden border-rule p-1.5" aria-label={`Inspect ${photo.label.toLowerCase()}`} onClick={() => setSelected(index)}><DetailPhoto src={photo.src} label={photo.label} className="aspect-[1.45] w-full rounded object-cover"/><span className="pb-1 text-sm">{photo.label}</span></Action>)}</div>}
    {selected !== null && <Dialog title={photos[selected].label} onClose={() => setSelected(null)}>
      <DetailPhoto key={photos[selected].src} src={photos[selected].src} label={photos[selected].label} className="max-h-[60dvh] min-h-32 w-full rounded-md bg-mosswash object-contain"/>
      <div className="mt-3 flex items-center justify-between"><IconButton label="Previous photo" onClick={() => setSelected((selected + photos.length - 1) % photos.length)}><ChevronLeft size={20}/></IconButton><span className={body}>{selected + 1} of {photos.length}</span><IconButton label="Next photo" onClick={() => setSelected((selected + 1) % photos.length)}><ChevronRight size={20}/></IconButton></div>
    </Dialog>}
  </Section>
}

function Availability({ book, today, start, end, month, setMonth, onPick, reserved }: { book: Book; today: string; start: string; end: string; month: string; setMonth: (key: string) => void; onPick: (key: string) => void; reserved?: (start: string, end: string) => boolean }) {
  const { last, blocked } = availabilityFor(book, today)
  const first = new Date(`${month.slice(0, 7)}-01T12:00:00`)
  const previous = dateKey(new Date(first.getFullYear(), first.getMonth() - 1, 1))
  const next = dateKey(new Date(first.getFullYear(), first.getMonth() + 1, 1))
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return <Section title="Availability calendar" icon={<CalendarDays size={22}/>}>
    <p className={body}>{book.paused ? 'The owner has paused new bookings.' : book.availability === 'On loan' ? 'This copy is currently on loan. Its next available date is not provided.' : 'Pick a start date, then a return date. All dates within the range must be available.'}</p>
    <div className="mt-3 max-w-lg">
      <div className="flex items-center justify-between">
        <IconButton label="Previous calendar month" disabled={month.slice(0, 7) <= today.slice(0, 7)} className="disabled:opacity-40" onClick={() => setMonth(previous)}><ChevronLeft size={19}/></IconButton>
        <p aria-live="polite" className="text-sm font-semibold text-forest">{first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p>
        <IconButton label="Next calendar month" disabled={next > last} className="disabled:opacity-40" onClick={() => setMonth(next)}><ChevronRight size={19}/></IconButton>
      </div>
      <div className="grid grid-cols-7 gap-px text-center" role="group" aria-label="Available dates">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => <span key={day} className="py-1 text-sm font-medium text-muted">{day}</span>)}
        {Array.from({ length: first.getDay() }, (_, i) => <span key={`blank-${i}`}/>)}
        {Array.from({ length: count }, (_, i) => {
          const key = dateKey(new Date(first.getFullYear(), first.getMonth(), i + 1))
          const chosen = key === start || key === end
          const disabled = blocked(key) || Boolean(reserved?.(key, key))
          return <Action key={key} variant={chosen ? 'primary' : 'quiet'} disabled={disabled} className={`min-w-0 px-0 ${!chosen && start && end && key > start && key < end && !disabled ? 'bg-mosswash' : ''} ${disabled ? 'line-through' : ''}`} aria-label={`${dateText(key)}${disabled ? ', unavailable' : ''}`} aria-pressed={chosen} onClick={() => onPick(key)}>{i + 1}</Action>
        })}
      </div>
      <p className={`mt-2 ${body}`}>Crossed-out dates are unavailable. Calendar shown in local dates.</p>
    </div>
  </Section>
}

function LenderAvatar({ book }: { book: Book }) {
  const name = lenderName(book)
  if (book.owner?.photo) return <DetailPhoto src={book.owner.photo} label={`${name} profile`} className="size-13 shrink-0 rounded-full object-cover"/>
  if (name === sampleLender.name) return <svg role="img" aria-label="Illustrated demo lender portrait" viewBox="0 0 56 56" className="size-13 shrink-0 rounded-full bg-mosswash"><circle cx="28" cy="25" r="16" fill="#253931"/><path d="M7 56c3-12 11-18 21-18s18 6 21 18" fill="#477060"/><path d="M17 24c1-12 17-16 22-3v7c-1 8-5 13-11 13s-11-5-11-13" fill="#ba7957"/><path d="M15 24c0-11 7-16 14-16 8 0 12 6 12 12-8 0-14-3-17-5-2 6-5 8-9 9" fill="#253931"/><path d="M24 32q4 3 8 0" stroke="#532e28" fill="none"/><circle cx="23" cy="26" r="1" fill="#253931"/><circle cx="33" cy="26" r="1" fill="#253931"/></svg>
  return <span aria-label={name === unavailable ? 'Profile image not provided' : `${name} profile initials`} className="grid size-13 shrink-0 place-items-center rounded-full bg-mosswash text-sm font-bold text-forest">{name === unavailable ? '—' : name.split(' ').slice(0, 2).map(part => part[0]).join('').toUpperCase()}</span>
}
function CopyShelf({ title, books, empty }: { title: string; books: Book[]; empty: string }) {
  return <Section title={title}>{books.length ? <ul className="divide-y divide-rule">{books.map(book => <li key={book.id}><ActionLink href={routeHref(listingPath(book))} className="flex min-h-14 w-full justify-between gap-3 py-2"><span>{book.title}<span className="mt-0.5 block font-normal text-muted">{book.area}, {book.city} · {book.condition}</span></span><span className="flex shrink-0 items-center gap-2">{book.price ? `${inr.format(book.price)}/day` : 'Free'}<ArrowRight size={16}/></span></ActionLink></li>)}</ul> : <p className={body}>{empty}</p>}</Section>
}

type Props = { subject: string; book: Book; books: Book[]; saved: boolean; toggleSaved: () => void; signInPath: string; signedIn: boolean; own: boolean; discussionCount: number; onQuote: (quote: RentalQuote) => Promise<RentalQuote>; onRequest: (quote: RentalQuote) => Promise<string | undefined>; reserved?: (start: string, end: string) => boolean; onMessage: () => string | undefined; watched: boolean; onWatch: () => void; onReport: (text: string) => Promise<void>; rates: RentalRates }
export default function BookDetails({ subject, book, books, saved, toggleSaved, signInPath, signedIn, own, discussionCount, onQuote, onRequest, reserved, onMessage, watched, onWatch, onReport, rates }: Props) {
  const [today] = useState(() => businessDay(new Date()))
  const sample = isSample(book)
  const subtitle = book.metadata?.subtitle || (!book.metadata && book.isbn === '9780857197689' ? sampleSubtitle : '')
  const delivery = book.terms?.delivery ?? (sample ? { fee: 35, area: 'near campus' } : undefined)
  const rentable = !book.paused && !own && Boolean(book.owner?.id)
  const [start, setStart] = useState(book.availability === 'Available' ? today : '')
  const [end, setEnd] = useState(book.availability === 'Available' ? addDays(today, Math.min(book.maxDays, Math.max(book.minDays, 7))) : '')
  const [month, setMonth] = useState(today)
  const [choosingEnd, setChoosingEnd] = useState(false)
  const [method, setMethod] = useState<RentalQuote['method']>('Pickup')
  const [modal, setModal] = useState<'request' | 'share' | 'report' | null>(null)
  const [contactError, setContactError] = useState('')
  const [text, setText] = useState('')
  const [notice, setNotice] = useState('')
  const [serverQuote, setServerQuote] = useState<RentalQuote>()
  const [busy, setBusy] = useState(false)
  const bookable = { ...book, availability: 'Available' as const }
  const [budget, setBudget] = useState(book.price)
  const estimate = calculateRental(bookable, today, start, end, method, rates)
  const holding = Boolean(estimate.quote && reserved?.(start, end))
  const quote = holding ? undefined : estimate.quote
  const error = holding ? 'This copy is reserved for part of that range. Select different dates.' : estimate.error
  const { last } = availabilityFor(bookable, today)
  const lender = lenderName(book)
  const sampleProfile = lender === sampleLender.name
  const others = books.filter(item => item.id !== book.id && item.availability === 'Available' && !item.paused)
  const same = others.filter(item => item.workId === book.workId)
  const related = others.filter(item => item.workId !== book.workId && (item.category === book.category || (book.subject && item.subject === book.subject)))
  const lenderCopies = others.filter(item => sampleProfile ? sampleLender.listingIds.includes(item.id) : book.owner?.id && item.owner?.id === book.owner.id)
  const open = (kind: typeof modal) => { setText(''); setNotice(''); setModal(kind) }
  const pick = (key: string) => {
    if (!choosingEnd || !start || key <= start) { setStart(key); setEnd(''); setChoosingEnd(true) }
    else { setEnd(key); setChoosingEnd(false) }
  }
  const focusDates = () => {
    document.getElementById('rental-summary')?.scrollIntoView({ block: 'start' })
    document.getElementById('rental-start')?.focus({ preventScroll: true })
  }
  const openRequest = async () => {
    if (!quote) return focusDates()
    if (busy) return
    open('request')
    setServerQuote(undefined)
    if (!signedIn) return
    setBusy(true)
    try { setServerQuote(await onQuote(quote)) }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Could not confirm this quote.') }
    finally { setBusy(false) }
  }
  const shownQuote = serverQuote ?? quote
  const submitText = (event: FormEvent) => {
    event.preventDefault()
    if (text.trim().length < 8) { setNotice('Please enter a little more detail.'); return }
    void onReport(text.trim()).then(() => { setText(''); setNotice('Report submitted for review.') })
      .catch(error => setNotice(error instanceof Error ? error.message : 'The report could not be submitted.'))
  }
  const url = new URL(routeHref(listingPath(book)), window.location.href).href
  return <div className={`${pageWidth} pb-28 md:pb-12`}>
    <nav className="flex min-h-13 flex-wrap items-center gap-x-2 text-sm text-muted" aria-label="Breadcrumb"><ActionLink href={routeHref('/marketplace')}><ArrowLeft size={16}/> Marketplace</ActionLink><ChevronRight size={15}/><ActionLink href={routeHref(`/marketplace?category=${encodeURIComponent(book.category)}`)}>{book.category}</ActionLink><ChevronRight size={15}/><span aria-current="page">{book.title}</span></nav>
    <div className="grid items-start gap-x-5 gap-y-5 md:grid-cols-[minmax(0,1.48fr)_minmax(19rem,1fr)] lg:gap-x-8">
      <div className="contents md:col-start-2 md:row-start-1 md:block md:min-w-0 md:self-stretch">
      <header className="order-1 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className={kicker}>The physical copy</p><div className="flex gap-1"><IconButton label={saved ? 'Remove from wishlist' : 'Add to wishlist'} aria-pressed={saved} onClick={toggleSaved} className="border border-rule bg-white/65"><Heart size={19} fill={saved ? 'currentColor' : 'none'}/></IconButton><IconButton label="Share listing" onClick={() => open('share')} className="border border-rule bg-white/65"><Share2 size={18}/></IconButton></div></div>
        <h1 className="mt-1 font-editorial text-4xl leading-[1.08] font-semibold tracking-tight text-forest [overflow-wrap:anywhere] xl:text-5xl">{book.title}</h1>
        {subtitle && <p className={`mt-2 ${body}`}>{subtitle}</p>}
        <p className="mt-2 text-base font-semibold text-ink">By {book.author}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2"><Badge>{book.listingStatus === 'draft' ? 'Private draft' : book.listingStatus === 'reserved' ? 'Reserved' : book.paused ? 'Paused' : book.availability}</Badge>{book.binding && <Badge>{book.binding}</Badge>}{book.condition !== 'Not specified' && <Badge>{book.condition} condition</Badge>}</div>
        <p className={`mt-2 flex items-center gap-1.5 ${body}`}><MapPin size={16} className="shrink-0"/>{book.area === book.city ? book.city : `${book.area}, ${book.city}`}</p>
      </header>
      <aside id="rental-summary" aria-label="Rental summary" className={`${panel} order-3 scroll-m-4 md:sticky md:top-4 md:mt-5`}>
        <div className="flex items-center justify-between gap-2"><p className={kicker}>Rent this copy</p><CalendarDays size={20} className="text-forest"/></div>
        <p className="mt-2 text-sm text-muted"><strong className="font-editorial text-3xl font-bold text-forest">{book.price ? inr.format(book.price) : 'Free'}</strong>{book.price > 0 && ' / day'}</p>
        <p className={`mt-1 ${body}`}>{book.minDays}–{book.maxDays} day rentals · {inr.format(book.deposit)} refundable deposit</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Field id="rental-start" label="Pickup date" type="date" min={today} max={last} value={start} disabled={book.paused || book.availability === 'On loan'} onChange={event => { const value = event.target.value; setStart(value); if (!end || end <= value) setEnd(''); if (value) setMonth(value) }}/>
          <Field id="rental-end" label="Return date" type="date" min={start ? addDays(start, 1) : today} max={last} value={end} disabled={book.paused || book.availability === 'On loan'} onChange={event => { setEnd(event.target.value); if (event.target.value) setMonth(event.target.value) }}/>
        </div>
        {delivery && <div className="mt-3 flex gap-2" role="group" aria-label="Handoff method">{(['Pickup', 'Delivery'] as const).map(item => <Action key={item} variant={method === item ? 'primary' : 'secondary'} aria-pressed={method === item} className="flex-1 px-2" onClick={() => setMethod(item)}>{item}</Action>)}</div>}
        {quote ? <dl className="mt-4 space-y-2 border-y border-rule py-3 text-sm" aria-live="polite">
          {[[`Rental · ${quote.days} ${quote.days === 1 ? 'day' : 'days'}`, quote.rent], [`Borrower service fee (${percent(quote.borrowerBps)})`, quote.fee], ['Refundable deposit', quote.deposit], ...(quote.delivery ? [['Local delivery', quote.delivery] as const] : [])].map(([label, amount]) => <div className="flex justify-between gap-2 text-muted" key={label}><dt>{label}</dt><dd className="font-semibold text-ink">{money(Number(amount))}</dd></div>)}
          <div className="flex justify-between gap-2 border-t border-rule pt-2 font-bold text-forest"><dt>Total payable</dt><dd>{money(quote.total)}</dd></div><div className={`flex justify-between gap-2 ${body}`}><dt>Estimated return</dt><dd>{dateText(quote.end)}</dd></div>
        </dl> : <p className={`mt-3 ${body}`} role="status">{book.paused || book.availability === 'On loan' ? 'This copy cannot be requested right now.' : error}</p>}
        {rentable ? <Action className="mt-4 w-full" onClick={openRequest}>{quote ? 'Request rental' : 'Select dates'} <ArrowRight size={17}/></Action> : <p className="mt-4 rounded-md bg-mosswash p-3 text-sm font-semibold text-forest">{book.paused ? 'New bookings paused' : own ? 'This is your listing.' : 'Currently on loan'}</p>}
        <p className={`mt-2 ${body}`}>Demo estimate. No payment is collected.</p>
        {!own && (signedIn ? <Action variant="quiet" className="mt-1" aria-pressed={watched} onClick={onWatch}><Bell size={16}/> {watched ? 'Watching availability' : 'Watch availability'}</Action> : <ActionLink href={withNext(signInPath, listingPath(book))}><Bell size={16}/> Sign in to watch availability</ActionLink>)}
      </aside>
      </div>
      <div className="contents md:col-start-1 md:row-start-1 md:block md:min-w-0">
        <div className="order-2 min-w-0"><InspectionViewer book={book}/></div>
        <div className="order-4 min-w-0 space-y-5 md:mt-5">
          <Gallery book={book}/>
          <Availability book={bookable} today={today} start={start} end={end} month={month} setMonth={setMonth} onPick={pick} reserved={reserved}/>
          <Section title="About the book" icon={<BookOpen size={22}/>}>
            <p className={`mb-4 ${body}`}>{book.note || unavailable}</p>
            <Facts values={[['Subtitle', subtitle || unavailable], ...bookFacts(book)]}/>
            <details className="mt-3"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-forest">Table of contents</summary>{sample ? <div className={body}><p className="font-semibold">Selected chapter titles</p><ol className="ml-5 list-decimal"><li>No One’s Crazy</li><li>Luck &amp; Risk</li><li>Never Enough</li></ol></div> : <p className={body}>{unavailable}</p>}</details>
          </Section>
          <Section title="Physical condition">{book.physical ? <><p className={`mb-3 whitespace-pre-line ${body}`}>{book.physical.notes}</p><Facts values={[
            ['Overall condition', book.condition], ['Highlighting', book.physical.highlighting ? 'Present' : 'Not reported'],
            ['Handwriting', book.physical.handwriting ? 'Present' : 'Not reported'], ['Missing pages', book.physical.missingPages ? 'Reported' : 'Not reported'],
            ['Cover damage', book.physical.coverDamage ? 'Reported' : 'Not reported'], ['Other defects', book.physical.other || 'Not reported'],
          ]}/></> : <Facts values={[
            ['Overall condition', book.condition === 'Not specified' ? unavailable : book.condition], ['Highlighting & handwritten notes', sample ? 'No notes or highlighting in the sample listing.' : unavailable],
            ['Missing or damaged pages', sample ? 'None reported in the sample listing.' : unavailable], ['Cover damage', sample ? 'Light wear at the corners in the sample listing.' : unavailable],
          ]}/>}</Section>
          <Section title="Rental terms"><Facts values={[
            ['Duration', `${book.minDays}–${book.maxDays} days`], ['Late return charge', book.terms ? `${inr.format(book.terms.lateFee)} per overdue day` : 'Demo policy: one additional daily rental charge per overdue day.'],
            ['Extensions', book.terms?.extension || 'Request before the return date; subject to availability and lender approval.'], ['Cancellation', book.terms?.cancellation || 'Demo policy: cancel before pickup for a full refund.'],
            ['Handoff', book.terms?.handover || 'Pickup'], ['Delivery', delivery ? `${delivery.area} · ${inr.format(delivery.fee)}` : 'Not offered'], ['Approximate pickup', [book.university, book.area, book.city].filter(Boolean).join(' · ')],
          ]}/></Section>
          <Section title="Meet the lender" icon={<ShieldCheck size={22}/>}>
            <div className="mb-4 flex items-center gap-3"><LenderAvatar book={book}/><div><p className="font-semibold text-forest">{lender}</p><p className={`flex items-center gap-1.5 ${body}`}>{book.verified && <BadgeCheck size={16}/>} {book.verified ? 'Verified lender' : 'Verification not provided'}</p></div></div>
            <Facts values={[['Trust score', sampleProfile ? sampleLender.trust : unavailable], ['Average rating', book.rating === null ? unavailable : `${book.rating.toFixed(1)} / 5`], ['Completed rentals', sampleProfile ? sampleLender.rentals : unavailable], ['Response time', sampleProfile ? sampleLender.response : unavailable]]}/>
            {!own && (signedIn ? <Action variant="secondary" className="mt-4" onClick={() => setContactError(onMessage() ?? '')}><MessageCircle size={17}/> Contact lender</Action> : <ActionLink variant="secondary" className="mt-4" href={withNext(signInPath, listingPath(book))}><MessageCircle size={17}/> Sign in to contact lender</ActionLink>)}
            {contactError && <p className={`mt-2 ${body}`} role="alert">{contactError}</p>}
          </Section>
          <CopyShelf title="Other books from this lender" books={lenderCopies.slice(0, 3)} empty="No other available books are linked to this lender."/>
          <Section title="Book reviews" icon={<Star size={20}/>}>{sample ? <p className={body}>“A quick read, but the chapter on saving stayed with me.” <strong>— Kavya, demo review</strong></p> : <p className={body}>No book reviews have been provided.</p>}</Section>
          <Section title="Physical-copy reviews">{sample ? <p className={body}>“The corners show a little wear, but all the pages were easy to read.” <strong>— Dev, demo copy review</strong></p> : <p className={body}>No reviews for this physical copy yet.</p>}</Section>
          <Section title="Community discussions"><p className={body}>{discussionCount ? `${discussionCount} ${discussionCount === 1 ? 'post' : 'posts'} about this title.` : 'Start a conversation about this book with other readers.'}</p><ActionLink href={routeHref(`/community/book/${encodeURIComponent(book.workId)}`)} className="mt-1">Discuss this book <ArrowRight size={16}/></ActionLink></Section>
          <CopyShelf title="Other available copies" books={same} empty="No other available copies of this title are listed."/>
          <CopyShelf title="Related books" books={related.slice(0, 3)} empty="No related listings are currently available."/>
          <Section title="Similar books within budget">
            <label className="flex flex-wrap items-center gap-2 text-sm font-semibold text-forest">Maximum per day <select value={budget} onChange={event => setBudget(Number(event.target.value))} className={`${fieldClass} w-auto`}>{[...new Set([0, 5, 10, 15, 25, book.price])].sort((a, b) => a - b).map(value => <option key={value} value={value}>{value === 0 ? 'Free' : inr.format(value)}</option>)}</select></label>
            {related.filter(item => item.price <= budget).length ? <ul className="mt-2 divide-y divide-rule">{related.filter(item => item.price <= budget).slice(0, 3).map(item => <li key={item.id}><ActionLink href={routeHref(listingPath(item))}>{item.title} · {item.price ? `${inr.format(item.price)}/day` : 'Free'} <ArrowRight size={16}/></ActionLink></li>)}</ul> : <p className={`mt-3 ${body}`}>No similar copies at this price. Try increasing your budget.</p>}
          </Section>
          <Action variant="quiet" onClick={() => open('report')}><Flag size={16}/> Report inaccurate information</Action>
        </div>
      </div>
    </div>
    <div role="region" aria-label="Quick rental actions" className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-2 border-t border-rule bg-paper px-4 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))] shadow-lg md:hidden">
      <div className="min-w-0"><strong className="block text-sm text-forest">{quote ? money(quote.total) : book.price ? `${inr.format(book.price)} / day` : 'Free lending'}</strong><span className={body}>{quote ? 'Total incl. deposit' : book.paused ? 'Paused' : book.availability}</span></div>
      {rentable ? <Action className="shrink-0" onClick={openRequest}>{quote ? 'Request rental' : 'Select dates'} <ArrowRight size={16}/></Action> : <ActionLink variant="secondary" href={routeHref(own ? '/account/listings' : '/marketplace')}>{own ? 'My listings' : 'Browse books'}</ActionLink>}
    </div>
    {modal === 'request' && shownQuote && <Dialog title="Request this rental?" onClose={() => setModal(null)}>
      <p className={body}>{book.title} · {shownQuote.method} · {dateText(shownQuote.start)} to {dateText(shownQuote.end)}.</p><p className="mt-2 text-sm font-semibold text-forest">{busy && !serverQuote ? 'Checking availability and fees…' : `${money(shownQuote.total)} ${serverQuote ? 'quoted' : 'estimated'} total, including ${money(shownQuote.deposit)} refundable deposit.`}</p><p className={`mt-2 ${body}`}>The lender reviews your request before sandbox checkout. Your fee rate is locked on request. No payment is taken now.</p>
      {notice && <p className={`mt-2 ${body}`} role="alert">{notice}</p>}
      {signedIn ? <Action className="mt-4" disabled={busy || !serverQuote} onClick={async () => {
        if (!serverQuote) return
        setBusy(true)
        try { const issue = await onRequest(serverQuote); if (issue) setNotice(issue); else setModal(null) }
        finally { setBusy(false) }
      }}>Confirm request <ArrowRight size={16}/></Action> : <ActionLink className="mt-4" variant="primary" href={withNext(signInPath, listingPath(book))}>Sign in to request <ArrowRight size={16}/></ActionLink>}
    </Dialog>}
    {modal === 'share' && <Dialog title="Share this listing" onClose={() => setModal(null)}><Field id="listing-share-url" label="Listing link" readOnly value={url} onFocus={event => event.currentTarget.select()}/><Action className="mt-3" onClick={async () => { try { await navigator.clipboard.writeText(url); setNotice('Link copied.') } catch { document.querySelector<HTMLInputElement>('#listing-share-url')?.select(); setNotice('Select and copy the link above.') } }}>Copy link</Action>{notice && <p className={`mt-2 ${body}`} role="status">{notice}</p>}</Dialog>}
    {modal === 'report' && <Dialog title="Report listing information" onClose={() => setModal(null)}>
      <p className={body}>Describe what appears inaccurate. This demo records a report only for the current session.</p>
      <form className="mt-3 space-y-3" onSubmit={submitText}>
        <label className="block text-sm font-semibold text-forest" htmlFor="listing-message">What is inaccurate?</label>
        <textarea id="listing-message" className={`${fieldClass} block py-2`} rows={3} maxLength={600} required value={text} onChange={event => setText(event.target.value)}/>
        <ModerationAdvice subject={subject} surface="listing" text={text}/>
        <Action type="submit">Submit report</Action>
      </form>
      {notice && <p className={`mt-3 ${body}`} role="status">{notice}</p>}
    </Dialog>}
  </div>
}

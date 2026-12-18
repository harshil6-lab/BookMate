import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, Check, CircleAlert, Clock3, CreditCard, Download, FileText, Handshake, IndianRupee, MessageCircle, ShieldCheck, Star } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { chargeItems, demoDiscount, depositRefund, money, percent, toPaise } from './money'
import { CssBook } from './MarketBookCard'
import { addDays, dateKey, dateText, listingPath } from './listingDetails'
import { amountDue, canCancel, cancellationRefund, cancellationTerms, extensionCharge, isClosed, labels, paidAmount, rentalDocuments, type Command, type Method, type Rental, type Role } from './rentalLifecycle'
import { handoverQr } from './handoverQr'
import { Action, ActionLink, Field, routeHref } from './publicUi'
import { DataTable, Dialog, Empty, ErrorState, fieldClass } from './ui'
import { FilterLinks } from './ReaderDashboard'
import { rentalTab, rentalTabs } from './readerData'
import { ConditionForm, ConditionSnapshot, disputeUrl } from './TrustWorkspace'
import { mutualReviewsPublished } from './trustModel'

const card = 'min-w-0 rounded-xl border border-rule bg-white/75 p-4 sm:p-5'
const muted = 'text-sm leading-relaxed text-muted'
const title = 'font-editorial text-2xl font-semibold text-forest'
const bad = ['REJECTED', 'CANCELLED', 'DISPUTED', 'OVERDUE']
export const rentalHref = (id: string, role?: Role) => routeHref(`/account/rentals?id=${encodeURIComponent(id)}${role ? `&view=${role}` : ''}`)
export function rentalRoles(r: Rental, email: string): Role[] {
  if (r.borrower === email) return r.lender ? ['borrower'] : ['borrower', 'lender']
  if (r.lender === email) return r.scenario ? ['lender', 'borrower'] : ['lender']
  return []
}
const Status = ({ r }: { r: Rental }) => <span className={`inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${bad.includes(r.status) ? 'bg-[#f7e9d9] text-[#694620]' : 'bg-mosswash text-forest'}`}><span className="size-1.5 rounded-full bg-current"/>{labels[r.status]}</span>

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url; link.download = `${name}.txt`; link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function Block({ heading, icon, children }: { heading: string; icon?: ReactNode; children: ReactNode }) {
  return <section className={card}><h2 className={`${title} flex items-center gap-2`}>{icon}{heading}</h2><div className="mt-3 space-y-3">{children}</div></section>
}
function Timeline({ rental }: { rental: Rental }) {
  return <Block heading="Rental timeline" icon={<Clock3 size={19}/>}>
    <ol className="divide-y divide-rule border-y border-rule">{[...rental.events].reverse().map((step, index) => <li key={rental.events.length - index} className="flex gap-3 py-3" aria-current={index === 0 ? 'step' : undefined}><span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${index === 0 ? 'bg-forest text-white' : 'bg-mosswash text-forest'}`}><Check size={13}/></span><div className="min-w-0"><p className="text-sm font-semibold text-forest">{labels[step.status]}</p><p className={`${muted} [overflow-wrap:anywhere]`}>{step.note}</p><time dateTime={step.at} className="text-sm text-muted">{new Date(step.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time></div></li>)}</ol>
  </Block>
}
function Pricing({ r }: { r: Rental }) {
  const q = r.quote
  return <Block heading={r.status === 'AWAITING_PAYMENT' ? 'Checkout summary' : 'Rental summary'} icon={<IndianRupee size={20}/>}>
    <p className={muted}>{dateText(q.start)} – {dateText(q.end)} · {q.days} {q.days === 1 ? 'day' : 'days'} · {q.method}</p>
    <dl className="space-y-2 border-y border-rule py-3 text-sm">{[{ label: 'Daily rental rate', amount: q.daily }, ...chargeItems(q, r.discount)].map(({ label, amount }) => <div key={label} className="flex justify-between gap-2 text-muted"><dt>{label}</dt><dd className="shrink-0 font-semibold text-ink">{money(amount)}</dd></div>)}
      <div className="flex justify-between border-t border-rule pt-2 font-bold text-forest"><dt>Rental total</dt><dd>{money(amountDue(r))}</dd></div>
      {r.status !== 'CANCELLED' && r.status !== 'REJECTED' && <div className="flex justify-between gap-2 text-muted"><dt>{r.refund === undefined ? 'Estimated deposit refund' : 'Deposit refunded'}</dt><dd className="shrink-0">{money(r.refund ?? depositRefund(q.deposit, r.verification?.damage, r.verification?.late))}</dd></div>}
    </dl><p className={muted}><strong className="text-forest">Cancellation terms:</strong> {cancellationTerms(r)}. After handover, initiate a return or report a dispute instead.</p>
  </Block>
}

function RentalDetail({ rental: r, role, roles, send, onMessage }: { rental: Rental; role: Role; roles: Role[]; send: (command: Command) => string | undefined; onMessage: () => string | undefined }) {
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState<'reject' | 'cancel' | null>(null)
  const [reason, setReason] = useState('')
  const [method, setMethod] = useState<Method>('UPI')
  const [outcome, setOutcome] = useState('Approved')
  const today = dateKey(new Date())
  const [day, setDay] = useState(r.handoff?.day ?? (r.quote.start < today ? today : r.quote.start))
  const [time, setTime] = useState(r.handoff?.time ?? '16:00')
  const [place, setPlace] = useState(r.handoff?.place ?? [r.book.area, r.book.city].filter(Boolean).join(', '))
  const [code, setCode] = useState('')
  const [extension, setExtension] = useState(addDays(r.quote.end, 1))
  const [rating, setRating] = useState('')
  const [review, setReview] = useState('')
  const [document, setDocument] = useState<'agreement' | 'receipt' | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const previousStatus = useRef(r.status)
  useEffect(() => {
    if (r.status !== previousStatus.current) heading.current?.focus({ preventScroll: true })
    previousStatus.current = r.status
  }, [r.status])
  const handle = (cmd: Command) => {
    const issue = send(cmd)
    setError(issue ?? '')
    return !issue
  }
  const submit = (cmd: Command) => (e: FormEvent) => { e.preventDefault(); handle(cmd) }
  const open = (kind: typeof dialog) => { setReason(''); setError(''); setDialog(kind) }
  const borrower = role === 'borrower'
  const status = r.status
  const extra = extensionCharge(r, extension)
  const paymentFailed = r.payments.at(-1)?.success === false
  const depositBack = depositRefund(r.quote.deposit, r.verification?.damage, r.verification?.late)
  const docs = rentalDocuments(r)
  const select = (id: string, label: string, value: string, change: (value: string) => void, options: string[]) => <label htmlFor={id} className="block text-sm font-semibold text-forest">{label}<select id={id} value={value} onChange={e => change(e.target.value)} className={`${fieldClass} mt-1`}>{options.map(item => <option key={item}>{item}</option>)}</select></label>
  return <div className="mt-4 space-y-4">
    <ActionLink href={routeHref(`/account/rentals?view=${role}`)}><ArrowLeft size={17}/> All rentals</ActionLink>
    <section className="grid grid-cols-[4.5rem_1fr] items-center gap-4 rounded-xl border border-rule bg-white/65 p-3 sm:grid-cols-[6rem_1fr] sm:p-4">
      <div className="h-26 overflow-hidden rounded-lg sm:h-32" style={{ background: r.book.tint }}><CssBook book={r.book}/></div>
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><div role="status"><Status r={r}/></div><span className="text-sm text-muted">{r.id.toUpperCase()}</span></div><h2 ref={heading} tabIndex={-1} className="mt-1 font-editorial text-2xl font-semibold text-forest [overflow-wrap:anywhere]">{r.book.title}</h2><p className={muted}>{r.book.author} · {r.book.edition}</p><ActionLink href={routeHref(listingPath(r.book))}>View physical copy <ArrowRight size={15}/></ActionLink></div>
    </section>
    <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-rule bg-paper px-3 py-1"><p className={muted}>{borrower ? `Borrower view · Lender: ${r.lenderName}` : `Lender view · Borrower: ${r.borrowerName}`}</p>
      <div className="flex flex-wrap gap-1"><Action variant="quiet" onClick={() => setError(onMessage() ?? '')}><MessageCircle size={17}/> Open rental chat</Action>{roles.length > 1 && <ActionLink href={rentalHref(r.id, borrower ? 'lender' : 'borrower')}>Switch to {borrower ? 'lender' : 'borrower'} demo view <ArrowRight size={16}/></ActionLink>}</div></div>
    {error && !dialog && <ErrorState message={error}/>}
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.14fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        {status === 'REQUESTED' && <Block heading="Owner decision" icon={<Handshake size={20}/>}>{borrower ? <p className={muted}>Waiting for the lender to review your dates. The copy is reserved once the lender accepts.</p> : <><p className={muted}>Accept to reserve this copy for the requested dates, or decline with a reason.</p><div className="flex flex-wrap gap-2"><Action onClick={() => handle({ kind: 'accept' })}>Accept request</Action><Action variant="secondary" onClick={() => open('reject')}>Reject request</Action></div></>}</Block>}
        {status === 'ACCEPTED' && <Block heading="Request approved" icon={<Check size={20}/>}>{borrower ? <Action onClick={() => handle({ kind: 'checkout' })}>Continue to checkout <ArrowRight size={17}/></Action> : <p className={muted}>The borrower can now check out. Handover scheduling opens after payment.</p>}</Block>}
        {status === 'AWAITING_PAYMENT' && <Block heading="Sandbox payment" icon={<CreditCard size={20}/>}>
          <p className={muted}>No real money moves. Choose a demonstration method; do not enter payment credentials.</p>
          {paymentFailed && <ErrorState message="The last sandbox payment was declined. No funds were taken."/>}
          {borrower ? <form onSubmit={submit({ kind: 'pay', method, success: outcome === 'Approved' })} className="space-y-3">
            <fieldset><legend className="mb-2 text-sm font-semibold text-forest">Payment method</legend><div className="flex flex-wrap gap-2">{(['UPI', 'Card', 'Net banking'] as const).map(item => <Action key={item} variant={method === item ? 'primary' : 'secondary'} aria-pressed={method === item} onClick={() => setMethod(item)}>{item}</Action>)}</div></fieldset>
            {select('payment-outcome', 'Simulated outcome', outcome, setOutcome, ['Approved', 'Declined'])}
            {demoDiscount(r.quote.rent) > 0 && <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-forest"><input type="checkbox" className="size-4 shrink-0 accent-forest" checked={r.discount > 0} onChange={e => handle({ kind: 'discount', apply: e.target.checked })}/> Apply 10% sandbox discount to rent</label>}
            <Action type="submit">Simulate payment · {money(amountDue(r))} <ArrowRight size={16}/></Action></form> : <p className={muted}>Waiting for the borrower’s sandbox payment.</p>}
        </Block>}
        {(status === 'PAID' || status === 'READY_FOR_HANDOVER') && <Block heading="Handover · mock verification" icon={<CalendarDays size={20}/>}>
          <p className={muted}>Session-only QR and OTP. The code confirms this demo handoff, not anyone’s identity.</p>
          {r.handoff && <p className="text-sm font-semibold text-forest">{dateText(r.handoff.day)} at {r.handoff.time} · {r.handoff.place}</p>}
          {borrower ? (r.handoff ? <div className="flex flex-wrap items-center gap-3 rounded-lg bg-mosswash p-3"><svg role="img" aria-label="Handover QR code" viewBox="-4 -4 29 29" shapeRendering="crispEdges" className="size-32 shrink-0 bg-white"><path d={handoverQr(r.handoff.code)} fill="black"/></svg><div className="min-w-0 flex-1 basis-40"><p className={muted}>Scan with a device camera or tell the lender the one-time code.</p><p className="mt-1 text-2xl font-bold tracking-widest text-forest" aria-label={`One-time code ${r.handoff.code}`}>{r.handoff.code}</p></div></div> : <p className={muted}>Payment is recorded. The lender will schedule the handover.</p>) :
            <><form className="space-y-3" onSubmit={submit({ kind: 'schedule', day, time, place })}><div className="grid gap-2 sm:grid-cols-2"><Field id="handoff-day" label="Handover date" type="date" min={r.quote.start > today ? r.quote.start : today} max={addDays(r.quote.end, -1)} value={day} onChange={e => setDay(e.target.value)} required/><Field id="handoff-time" label="Local time" type="time" value={time} onChange={e => setTime(e.target.value)} required/></div><Field id="handoff-place" label="Handover location" value={place} maxLength={140} onChange={e => setPlace(e.target.value)} required/><Action type="submit" variant={r.handoff ? 'secondary' : 'primary'}>{r.handoff ? 'Reschedule handover' : 'Schedule handover'}</Action></form>
            {r.handoff && <form className="space-y-2 border-t border-rule pt-3" onSubmit={submit({ kind: 'verify', code })}><Field id="handoff-code" label="Borrower’s demo OTP" hint="Enter the code manually or paste the result from a QR scan." inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value)} required/><Action type="submit"><ShieldCheck size={17}/> Verify mock handover</Action></form>}</>}
        </Block>}
        {r.handoffVerifiedAt && <p className="flex items-center gap-2 rounded-lg bg-mosswash px-3 py-2 text-sm font-semibold text-forest"><ShieldCheck size={17}/> Mock handover confirmed · {dateText(dateKey(new Date(r.handoffVerifiedAt)))}</p>}
        {(status === 'ACTIVE' || status === 'OVERDUE') && <Block heading={status === 'OVERDUE' ? 'Overdue rental' : 'Active rental'} icon={status === 'OVERDUE' ? <CircleAlert size={20}/> : <BookOpen size={20}/>}>
          <p className={muted}>Return {status === 'OVERDUE' ? 'was due' : 'is due'} {dateText(r.quote.end)}. {status === 'OVERDUE' && `Late fee: ${money(r.book.terms ? toPaise(r.book.terms.lateFee) : r.quote.daily)} per overdue day, capped with other deductions at the deposit.`}</p>
          {r.extension && <div className="space-y-2 rounded-lg bg-mosswash p-3"><p className={muted}>Extension pending to {dateText(r.extension.end)} · {money(r.extension.additional)} additional sandbox charge.</p>{!borrower && status === 'ACTIVE' && <div className="flex flex-wrap gap-2"><Action onClick={() => handle({ kind: 'decideExtension', yes: true })}>Approve extension</Action><Action variant="secondary" onClick={() => handle({ kind: 'decideExtension', yes: false })}>Decline extension</Action></div>}</div>}
          {borrower && status === 'ACTIVE' && !r.extension && r.book.terms?.extension !== 'Extensions not offered' && r.quote.days < r.book.maxDays && <form className="space-y-2" onSubmit={submit({ kind: 'extend', end: extension })}><Field id="extension-end" label="New return date" type="date" min={addDays(r.quote.end, 1)} max={addDays(r.quote.start, r.book.maxDays)} value={extension} onChange={e => { setExtension(e.target.value); setConfirmed(false) }} required/><label className="flex min-h-11 items-center gap-2 text-sm text-muted"><input type="checkbox" className="size-4 shrink-0 accent-forest" required checked={confirmed} disabled={extra === undefined} onChange={e => setConfirmed(e.target.checked)}/> {extra === undefined ? 'Choose a valid later date to see the demo charge.' : `Authorize a ${money(extra)} demo charge if the lender approves.`}</label><Action type="submit" variant="secondary" disabled={!confirmed || extra === undefined}>Request extension</Action></form>}
          {borrower && <Action onClick={() => handle({ kind: 'return' })}>Initiate return <ArrowRight size={16}/></Action>}
        </Block>}
        {status === 'RETURN_REQUESTED' && <Block heading="Return & condition check" icon={<ShieldCheck size={20}/>}>{borrower ? <p className={muted}>Arrange the physical return with the lender. They will record the book’s condition after receiving it.</p> : <><p className={muted}>Listed condition: {r.book.condition}. {r.book.physical?.notes}</p><ConditionForm after deposit={r.quote.deposit} save={(report, damage) => handle({ kind: 'inspect', note: report.notes, report, damage: toPaise(damage) })}/></>}</Block>}
        {(status === 'RETURNED' || status === 'COMPLETED') && <Block heading={status === 'COMPLETED' ? 'Rental complete' : 'Refund & lender settlement'} icon={<IndianRupee size={20}/>}>
          <p className={muted}>{r.verification?.note}</p><p className={muted}>Damage: {money(r.verification?.damage ?? 0)} · Late charge: {money(r.verification?.late ?? 0)}. Total deductions cannot exceed the deposit.</p>
          <p className="text-sm font-semibold text-forest">Deposit refund: {money(r.refund ?? depositBack)} {r.refund === undefined ? '(pending)' : '(recorded)'}</p>
          {r.settlement !== undefined ? <p className="text-sm font-semibold text-forest">Lender settlement: {money(r.settlement)} · Recorded</p> : !borrower && (r.refund === undefined ? <Action onClick={() => handle({ kind: 'refund' })}>Record deposit refund</Action> : <Action onClick={() => handle({ kind: 'settle' })}>Settle lender & complete</Action>)}
          <p className={muted}>Settlement deducts {percent(r.quote.lenderBps)} lender commission from rent, then adds delivery and any retained deposit. No money is transferred.</p>
        </Block>}
        {status === 'COMPLETED' && <Block heading="Mutual reviews" icon={<Star size={20}/>}>
          <p className={muted}>Borrower and lender can each review once. Reviews are revealed and counted in ratings after both sides submit.</p>
          {(['borrower', 'lender'] as const).map(side => (side === role || mutualReviewsPublished(r)) && r.reviews[side] && <p className={`${muted} [overflow-wrap:anywhere]`} key={side}><strong className="text-forest">{side === 'borrower' ? 'Lender rating from borrower' : 'Borrower rating from lender'} · {r.reviews[side].rating}/5</strong> — {r.reviews[side].text}</p>)}
          {!r.reviews[role] ? <form className="space-y-2" onSubmit={submit({ kind: 'review', rating: Number(rating), text: review })}><label className="block text-sm font-semibold text-forest">Rate the {borrower ? 'lender' : 'borrower'}<select className={`${fieldClass} mt-1`} value={rating} required onChange={e => setRating(e.target.value)}><option value="">Choose a rating</option>{[5, 4, 3, 2, 1].map(value => <option value={value} key={value}>{value} / 5</option>)}</select></label><label className="block text-sm font-semibold text-forest">Review<textarea className={`${fieldClass} mt-1 py-2`} maxLength={600} rows={3} value={review} onChange={e => setReview(e.target.value)} required/></label><Action type="submit">Submit review</Action></form> : <p className={muted} role="status">{mutualReviewsPublished(r) ? 'Both reviews are now visible.' : 'Your review is recorded. Waiting for the other participant.'}</p>}
        </Block>}
        {status === 'DISPUTED' && <Block heading="Rental on hold" icon={<CircleAlert size={20}/>}><p className={muted}>Rental actions and pending settlement are paused. Open the Dispute Center to follow the case and try mock mediation.</p></Block>}
        {(status === 'CANCELLED' || status === 'REJECTED') && <Block heading={status === 'CANCELLED' ? 'Rental cancelled' : 'Request declined'}><p className={`${muted} [overflow-wrap:anywhere]`}>{r.events.at(-1)?.note}</p>{r.cancellationRefund !== undefined && <p className="text-sm font-semibold text-forest">Sandbox cancellation refund: {money(r.cancellationRefund)}</p>}<ActionLink href={routeHref('/marketplace')}>Browse other copies <ArrowRight size={16}/></ActionLink></Block>}
        <div className="flex flex-wrap gap-2">{canCancel(r) && <Action variant="secondary" onClick={() => open('cancel')}>Cancel rental</Action>}<ActionLink variant="secondary" href={routeHref(disputeUrl(`rental=${encodeURIComponent(r.id)}`))}>{status === 'DISPUTED' ? 'Open dispute case' : 'Report a rental issue'} <ArrowRight size={16}/></ActionLink></div>
      </div>
      <div className="min-w-0 space-y-4"><Pricing r={r}/>
        {!['REQUESTED', 'ACCEPTED', 'AWAITING_PAYMENT', 'REJECTED', 'CANCELLED'].includes(status) && <Block heading="Before & after condition" icon={<ShieldCheck size={19}/>}>
          <p className={muted}>Photographs and checklist observations are shared with both rental participants in this session. They are not independently verified.</p>
          {r.condition?.before ? <ConditionSnapshot heading="Before handover" report={r.condition.before}/> : !borrower && ['PAID', 'READY_FOR_HANDOVER'].includes(status) ? <ConditionForm deposit={r.quote.deposit} save={report => handle({ kind: 'condition.before', report })}/> : <p className={muted}>No before-handover report on file.</p>}
          {r.condition?.after ? <ConditionSnapshot heading="After return" report={r.condition.after}/> : <p className={muted}>{r.verification ? `Return inspection notes: ${r.verification.note}` : 'No after-return report on file.'}</p>}
        </Block>}
        {(!['REQUESTED', 'REJECTED'].includes(status) || r.payments.some(p => p.success)) && <Block heading="Rental documents" icon={<FileText size={19}/>}><p className={muted}>Mock documents, not proof of a real transaction.</p><div className="flex flex-wrap gap-2"><Action variant="secondary" onClick={() => setDocument('agreement')}>Rental agreement</Action>{r.payments.some(p => p.success) && <Action variant="secondary" onClick={() => setDocument('receipt')}>Transaction receipt</Action>}</div></Block>}<Timeline rental={r}/></div>
    </div>
    {dialog && <Dialog title={dialog === 'reject' ? 'Reject this request?' : 'Cancel this rental?'} onClose={() => { setDialog(null); setError('') }}><form className="space-y-3" onSubmit={e => { e.preventDefault(); if (handle({ kind: dialog, reason })) setDialog(null) }}>
      {dialog === 'cancel' && <p className={muted}>Sandbox refund: {money(cancellationRefund(r, role))} of {money(paidAmount(r))} paid. {cancellationTerms(r)}.</p>}
      {error && <ErrorState message={error}/>}<label className="block text-sm font-semibold text-forest">Reason<textarea value={reason} onChange={e => setReason(e.target.value)} required maxLength={600} rows={3} className={`${fieldClass} mt-1 py-2`}/></label><Action type="submit">{dialog === 'cancel' ? 'Confirm cancellation' : 'Confirm rejection'}</Action>
    </form></Dialog>}
    {document && <Dialog title={document === 'receipt' ? 'Sandbox transaction receipt' : 'Mock rental agreement'} onClose={() => setDocument(null)}><pre className="whitespace-pre-wrap break-words rounded-lg bg-mosswash p-3 font-sans text-sm leading-6 text-forest">{docs[document]}</pre><Action className="mt-3" onClick={() => download(`${r.id}-${document}`, docs[document])}><Download size={17}/> Download text copy</Action></Dialog>}
  </div>
}

export default function RentalWorkspace({ rentals, email, id, view, tab, onCommand, onMessage }: { rentals: Rental[]; email: string; id: string | null; view: Role; tab: string | null; onCommand: (id: string, role: Role, command: Command) => string | undefined; onMessage: (id: string) => string | undefined }) {
  const visible = rentals.filter(r => rentalRoles(r, email).length)
  const active = id ? visible.find(r => r.id === id) : undefined
  const role = active && !rentalRoles(active, email).includes(view) ? rentalRoles(active, email)[0] : view
  const [sort, setSort] = useState('Latest update')
  const mine = visible.filter(r => view === 'borrower' ? r.borrower === email : r.lender === email || (r.borrower === email && !r.lender))
  const filter = rentalTabs.find(item => item === tab) ?? 'All'
  const visibleRows = mine.filter(r => filter === 'All' || rentalTab(r) === filter).sort((a, b) => sort === 'Return date' ? a.quote.end.localeCompare(b.quote.end) : (b.events.at(-1)?.at ?? '').localeCompare(a.events.at(-1)?.at ?? ''))
  if (active) return <RentalDetail key={`${active.id}:${role}`} rental={active} roles={rentalRoles(active, email)} role={role} send={command => onCommand(active.id, role, command)} onMessage={() => onMessage(active.id)}/>
  return <div className="mt-5 space-y-4">
    <div className="flex flex-wrap items-center gap-2" aria-label="Rental dashboards"><ActionLink variant={view === 'borrower' ? 'primary' : 'secondary'} aria-current={view === 'borrower' ? 'page' : undefined} href={routeHref('/account/rentals?view=borrower')}><BookOpen size={17}/> Borrowing</ActionLink><ActionLink variant={view === 'lender' ? 'primary' : 'secondary'} aria-current={view === 'lender' ? 'page' : undefined} href={routeHref('/account/rentals?view=lender')}><Handshake size={17}/> Lending</ActionLink></div>
    <p className={muted}>Rental changes are shared by both views in this session. Demo rental roles do not change your chat identity. No real money moves.</p>
    {id && <ErrorState message="That rental wasn’t found for this reader."/>}
    <div className="grid gap-2 sm:grid-cols-3">{[['All rentals', mine.length], ['In progress', mine.filter(r => !isClosed(r)).length], ['Completed', mine.filter(r => r.status === 'COMPLETED').length]].map(([name, count]) => <div key={name} className="rounded-lg border border-rule bg-white/65 p-3.5"><p className="text-sm font-semibold text-muted">{name}</p><p className="mt-1 font-editorial text-3xl font-semibold text-forest">{count}</p></div>)}</div>
    <FilterLinks label="Rental statuses" options={rentalTabs.map(name => ({ name, count: name === 'All' ? mine.length : mine.filter(r => rentalTab(r) === name).length }))} selected={filter} url={name => routeHref(`/account/rentals?view=${view}&tab=${name}`)}/>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className={title}>{view === 'borrower' ? 'Your borrowed books' : 'Incoming & outgoing loans'}</h2><label className="flex items-center gap-2 text-sm text-muted">Sort by<select className={`${fieldClass} w-auto`} value={sort} onChange={e => setSort(e.target.value)}><option>Latest update</option><option>Return date</option></select></label></div>
    {visibleRows.length ? <DataTable compact caption={`${filter} ${view} rentals`} columns={['Book', 'Return date', 'Status']} rows={visibleRows.map(r => [<div><ActionLink href={rentalHref(r.id, view)} className="text-left [overflow-wrap:anywhere]">{r.book.title} <ArrowRight size={15} className="shrink-0"/></ActionLink>{r.scenario && <p className={muted}>{r.scenario}</p>}</div>, dateText(r.quote.end), <Status r={r}/>])}/> : <Empty title={`No ${filter === 'All' ? '' : `${filter.toLowerCase()} `}rentals in this view`}><p>Borrow from the marketplace or list a book to start lending.</p><ActionLink href={routeHref('/marketplace')}>Explore books <ArrowRight size={16}/></ActionLink></Empty>}
  </div>
}

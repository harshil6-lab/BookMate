import { ArrowRight, BadgeCheck, Camera, Check, ClipboardCheck, Flag, ImagePlus, LockKeyhole, Scale, ShieldCheck, Star, Users, X } from 'lucide-react'
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Community } from './communityState'
import type { VerificationRequest } from './adminModel'
import { postVisible } from './communityState'
import { imageService } from './listingServices'
import { dateText } from './listingDetails'
import { Action, ActionLink, Field, routeHref } from './publicUi'
import { Badge, Empty, ErrorState, fieldClass, IconButton } from './ui'
import type { Rental } from './rentalLifecycle'
import type { ChatCommand, ContactSettings } from './realtime'
import { caseStatus, conditionChecks, disputeCategories, disputeStatuses, observations, reviewerActions, scorePolicy, terminalCase, trustSummary, type Checklist, type ConditionInput, type ConditionReport, type Dispute, type DisputeInput, type DisputeStatus, type Evidence } from './trustModel'

const card = 'min-w-0 rounded-xl border border-rule bg-white p-4 sm:p-5'
const title = 'font-editorial text-2xl leading-tight font-semibold text-forest'
const muted = 'text-sm leading-relaxed text-muted [overflow-wrap:anywhere]'
const label = 'block text-sm font-semibold text-forest'
const stamp = (at: string) => new Date(at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
const rentalUrl = (id: string, lender = false) => routeHref(`/account/rentals?id=${encodeURIComponent(id)}${lender ? '&view=lender' : ''}`)
export const disputeUrl = (query = '') => `/account/disputes${query ? `?${query}` : ''}`

function SafetyHeader({ disputes = false }: { disputes?: boolean }) {
  const Icon = disputes ? Scale : ShieldCheck
  return <header className="relative isolate overflow-hidden rounded-xl bg-forest px-5 py-6 text-paper sm:px-8 sm:py-8">
    <svg aria-hidden="true" viewBox="0 0 220 190" fill="none" className="pointer-events-none absolute -right-3 -bottom-5 -z-10 hidden h-[115%] text-[#dfc48c] sm:block" opacity=".5">
      <circle cx="146" cy="99" r="76" stroke="currentColor"/><circle cx="146" cy="99" r="65" stroke="currentColor" strokeDasharray="2 5"/><circle cx="146" cy="99" r="56" stroke="currentColor"/>
      <path d="M146 61c-14 8-27 11-34 13v23c0 20 13 35 34 46 21-11 34-26 34-46V74c-7-2-20-5-34-13Zm-14 39 10 10 20-22m-96 20v16m-8-8h16m120-65v14m-7-7h14" stroke="currentColor" strokeWidth="1.5"/>
    </svg>
    <p className="flex items-center gap-2 text-sm font-semibold tracking-[.14em] text-[#f0d39f] uppercase"><Icon size={18}/> BookLoop Trust &amp; Safety</p>
    <h1 className="mt-2 font-editorial text-4xl font-semibold tracking-tight sm:text-5xl">{disputes ? 'Dispute Center' : 'Trust Profile'}</h1>
    <p className="mt-2 max-w-[33ch] text-sm leading-relaxed sm:max-w-[60%] sm:text-base">{disputes ? 'Document a rental issue and follow what happens next.' : 'See what builds trust across your rentals and reading community.'}</p>
    <nav aria-label="Trust and safety sections" className="mt-4 flex flex-wrap gap-2">
      {[['Trust profile', '/account/trust', !disputes], ['Dispute center', '/account/disputes', disputes]].map(([text, path, current]) => <a key={String(path)} href={routeHref(String(path))} aria-current={current ? 'page' : undefined} className={`inline-flex min-h-11 items-center rounded-md border px-3 text-sm font-semibold ${current ? 'border-paper bg-paper text-forest' : 'border-paper/60 text-paper hover:bg-white/10'}`}>{text}</a>)}
    </nav>
  </header>
}
function Panel({ heading, icon, children }: { heading: string; icon?: ReactNode; children: ReactNode }) {
  return <section className={card}><h2 className={`${title} flex items-center gap-2`}>{icon}{heading}</h2><div className="mt-3 space-y-3">{children}</div></section>
}

function Photo({ photo }: { photo: Evidence }) {
  const [failed, setFailed] = useState(false)
  return <figure className="min-w-0 rounded-lg border border-rule bg-paper p-1.5">
    {failed ? <div className="grid h-24 place-items-center text-center text-sm text-muted">Image unavailable</div> : <a href={photo.src} download={photo.name} aria-label={`Download ${photo.name}`} className="block rounded-md"><img src={photo.src} alt={photo.name} className="h-24 w-full rounded-md object-cover" onError={() => setFailed(true)}/></a>}
    <figcaption className={`mt-1 ${muted}`}>{photo.name}</figcaption>
  </figure>
}
export function EvidencePicker({ photos, change, busy, setBusy }: { photos: Evidence[]; change: (photos: Evidence[]) => void; busy: boolean; setBusy: (busy: boolean) => void }) {
  const [error, setError] = useState('')
  const uploading = useRef(false)
  return <div className="space-y-2">
    {photos.length > 0 && <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">{photos.map((photo, index) => <li key={`${photo.name}:${index}`} className="min-w-0"><Photo photo={photo}/><IconButton label={`Remove ${photo.name}`} disabled={busy} onClick={() => change(photos.filter((_, i) => i !== index))}><X size={17}/></IconButton></li>)}</ul>}
    {photos.length < 3 && <label className="relative inline-flex min-h-11 items-center gap-2 rounded-md border border-rule bg-white px-3 text-sm font-semibold text-forest focus-within:ring-2 focus-within:ring-forest"><ImagePlus size={17}/>{busy ? 'Preparing photos…' : 'Attach photos'}
      <input type="file" multiple aria-label="Attach evidence photos" accept="image/jpeg,image/png,image/webp" disabled={busy} className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed" onChange={async event => {
        const files = Array.from(event.target.files ?? [])
        event.target.value = ''
        if (!files.length || uploading.current) return
        setError('')
        if (photos.length + files.length > 3) { setError('Attach up to three photos total.'); return }
        uploading.current = true; setBusy(true)
        try { change([...photos, ...await Promise.all(files.map(file => imageService.upload(file)))]) }
        catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not prepare those photos.') }
        finally { uploading.current = false; setBusy(false) }
      }}/></label>}
    <p className={muted}>Optional · up to 3 JPG, PNG or WebP photos, 8 MB per original. Don’t include IDs, faces, addresses, or payment details.</p>
    {error && <ErrorState message={error}/>}
  </div>
}

export function ConditionSnapshot({ report, heading }: { report: ConditionReport; heading: string }) {
  return <div className="min-w-0 rounded-lg border border-rule bg-paper p-3">
    <h3 className={label}>{heading}</h3><p className={muted}>Recorded by lender · {stamp(report.at)}</p>
    <p className={`mt-2 whitespace-pre-wrap ${muted}`}>{report.notes}</p>
    <dl className="mt-2 divide-y divide-rule">{conditionChecks.map(key => <div key={key} className="flex flex-wrap justify-between gap-x-2 py-1.5 text-sm"><dt className="text-muted">{key}</dt><dd className="font-semibold text-forest">{report.checklist[key]}</dd></div>)}</dl>
    {report.photos.length ? <ul className="mt-2 grid grid-cols-2 gap-2">{report.photos.map((photo, index) => <li key={`${photo.name}:${index}`}><Photo photo={photo}/></li>)}</ul> : <p className={`mt-2 ${muted}`}>No photos attached.</p>}
  </div>
}

export function ConditionForm({ after = false, deposit, save }: { after?: boolean; deposit: number; save: (data: ConditionInput, damage: number) => void }) {
  const [checks, setChecks] = useState(() => Object.fromEntries(conditionChecks.map(key => [key, 'Not checked'])) as Checklist)
  const [notes, setNotes] = useState('')
  const [damage, setDamage] = useState('0')
  const [photos, setPhotos] = useState<Evidence[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const id = useId()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (!notes.trim() || !conditionChecks.some(key => checks[key] !== 'Not checked')) { setError('Add notes and select an observation for at least one checklist item.'); return }
    setError(''); save({ checklist: checks, notes, photos }, Number(damage))
  }
  return <form className="space-y-3" onSubmit={submit}>
    <fieldset><legend className={label}>Condition checklist</legend><div className="mt-2 grid gap-2 sm:grid-cols-2">{conditionChecks.map(key => <label className={label} key={key}>{key}<select className={`${fieldClass} mt-1`} value={checks[key]} onChange={e => setChecks({ ...checks, [key]: e.target.value as Checklist[typeof key] })}>{observations.map(value => <option key={value}>{value}</option>)}</select></label>)}</div></fieldset>
    <label className={label}>Condition notes<textarea className={`${fieldClass} mt-1 py-2`} rows={3} required maxLength={600} value={notes} onChange={e => setNotes(e.target.value)}/></label>
    <EvidencePicker photos={photos} change={setPhotos} busy={busy} setBusy={setBusy}/>
    {after && <Field id={id} type="number" min={0} max={deposit / 100} step=".01" label="Proposed damage deduction (₹)" value={damage} onChange={e => setDamage(e.target.value)} required/>}
    {error && <ErrorState message={error}/>}
    <Action type="submit" disabled={busy}><ClipboardCheck size={17}/> {after ? 'Confirm return & save condition' : 'Save before-handover report'}</Action>
  </form>
}

export function SafetySettings({ prefs, send, contacts }: { prefs: ContactSettings; send: (command: ChatCommand) => string | undefined; contacts: { id: string; name: string }[] }) {
  const [target, setTarget] = useState('')
  const [feedback, setFeedback] = useState('')
  const available = contacts.filter(c => !prefs.blocked.includes(c.id))
  return <div className="grid gap-3 lg:grid-cols-2">
    <Panel heading="Messaging privacy" icon={<LockKeyhole size={20}/>}>
      {([['hidePresence', 'Hide online and typing status', 'Other readers won’t see your online or typing status.'], ['hideReadReceipts', 'Hide read receipts', 'Others may see Delivered but won’t see when you’ve read a message.']] as const).map(([key, text, detail]) => <label key={key} className="flex min-h-11 items-start gap-2 rounded-lg bg-paper p-3"><input className="mt-0.5 size-5 shrink-0 accent-forest" type="checkbox" checked={Boolean(prefs[key])} onChange={e => setFeedback(send({ action: 'privacy.update', key, hidden: e.target.checked }) ?? 'Privacy preference saved in this session.')}/><span className={label}>{text}<span className={`block font-normal ${muted}`}>{detail}</span></span></label>)}
    </Panel>
    <Panel heading="Blocked readers" icon={<Users size={20}/>}>
      <p className={muted}>Blocking stops private messages in both directions and hides messages in shared group chats. Existing rentals aren’t cancelled.</p>
      {prefs.blocked.length ? <ul className="divide-y divide-rule">{prefs.blocked.map(id => <li key={id} className="flex flex-wrap items-center justify-between gap-2"><span className={muted}>{contacts.find(c => c.id === id)?.name ?? 'BookLoop reader'}</span><Action variant="quiet" onClick={() => setFeedback(send({ action: 'reader.block', target: id }) ?? 'Reader unblocked.')}>Unblock</Action></li>)}</ul> : <p className={muted}>No blocked readers.</p>}
      {available.length > 0 && <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); if (available.some(c => c.id === target)) { setFeedback(send({ action: 'reader.block', target }) ?? 'Reader blocked.'); setTarget('') } }}><label className={`${label} min-w-0 flex-1`}>Reader to block<select className={`${fieldClass} mt-1`} value={target} onChange={e => setTarget(e.target.value)} required><option value="">Choose a reader</option>{available.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><Action type="submit" variant="secondary" disabled={!target}>Block reader</Action></form>}
    </Panel>
    <p className={feedback ? muted : 'sr-only'} role="status">{feedback}</p>
  </div>
}

export default function TrustWorkspace({ name, email, rentals, community, viewer, verification, verify, reportCounts, safety }: {
  name: string; email: string; rentals: Rental[]; community: Community; viewer: string; verification?: VerificationRequest; verify: () => void
  reportCounts: { cases: number; readers: number; posts: number }; safety: ReactNode
}) {
  const data = trustSummary(rentals, email)
  const ownPosts = community.posts.filter(post => post.author === viewer && postVisible(community, post, viewer))
  const followers = Object.values(community.follows).filter(ids => ids.includes(viewer)).length
  return <div className="space-y-4">
    <SafetyHeader/>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <Panel heading="Rental trust score" icon={<ShieldCheck size={20}/>}>
        <p className={muted}>{name} · Private account view</p>
        <p className="font-editorial text-3xl font-semibold text-forest">{data.score === null ? 'New member — insufficient rental history' : <>{data.score} <span className="text-xl font-normal">/ 100</span></>}</p>
        {data.score !== null && <meter className="block h-3 w-full accent-forest" aria-label="Rental trust score" min={0} max={100} value={data.score}/>}
        <details><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-forest">How this score is calculated</summary><p className={muted}>A score appears after {scorePolicy.minimumCompleted} completed rentals and at least one measured signal. On-time borrower returns count for 60%; published ratings received count for 40%. If one signal is missing, the other is used on its own. Verification, popularity and unresolved reports aren’t scored.</p></details>
      </Panel>
      <Panel heading="Account verification" icon={<BadgeCheck size={20}/>}>
        <div role="status"><Badge>{verification?.status === 'Approved' ? 'Verified · mock only' : verification?.status === 'Pending' ? 'Awaiting mock review' : verification?.status === 'Declined' ? 'Mock check declined' : 'Not verified'}</Badge>
          {verification?.reviewedAt && <p className={`mt-2 ${muted}`}>Demo decision recorded {stamp(verification.reviewedAt)}.</p>}
        </div>
        <p className={muted}>Requests go to BookLoop’s session-only admin sandbox. The check does not verify your identity or email, and does not request IDs, selfies, passwords, or codes.</p>
        {(!verification || verification.status === 'Declined') && <Action onClick={verify}><ShieldCheck size={17}/> Request mock verification</Action>}
      </Panel>
    </div>
    <dl className="grid grid-cols-2 gap-2 xl:grid-cols-4">
      {[
        ['Completed rentals', String(data.completed), 'Borrowing and lending'],
        ['On-time returns', data.returns.length ? `${data.onTime} / ${data.returns.length}` : 'No returns yet', 'Recorded as borrower'],
        ['Borrower rating', data.borrowerRating === null ? 'Not rated' : `${data.borrowerRating.toFixed(1)} / 5`, `${data.borrowerReviews} published reviews`],
        ['Lender rating', data.lenderRating === null ? 'Not rated' : `${data.lenderRating.toFixed(1)} / 5`, `${data.lenderReviews} published reviews`],
      ].map(([heading, value, detail]) => <div className={card} key={heading}><dt className={label}>{heading}</dt><dd className="mt-1 font-editorial text-xl font-semibold text-forest">{value}</dd><dd className={`mt-1 ${muted}`}>{detail}</dd></div>)}
    </dl>
    <div className="grid gap-3 xl:grid-cols-2">
      <Panel heading="Return history" icon={<Check size={20}/>}>
        {data.returns.length ? <ul className="divide-y divide-rule">{data.returns.map(r => <li key={r.id} className="py-1"><ActionLink href={rentalUrl(r.id)}>{r.book.title} <ArrowRight size={15}/></ActionLink><p className={muted}>{r.returnedOn! <= r.quote.end ? 'On time' : 'Late'} · Received {dateText(r.returnedOn!)} · Due {dateText(r.quote.end)}</p></li>)}</ul> : <p className={muted}>No returns have been confirmed by a lender yet.</p>}
        <ActionLink href={routeHref('/account/rentals')}>Open rentals <ArrowRight size={15}/></ActionLink>
      </Panel>
      <Panel heading="Condition verification history" icon={<Camera size={20}/>}>
        {data.condition.length ? <ul className="divide-y divide-rule">{data.condition.map(r => <li className="py-1" key={r.id}><ActionLink href={rentalUrl(r.id, r.lender === email)}>{r.book.title} <ArrowRight size={15}/></ActionLink><p className={muted}>{r.condition?.before ? 'Before recorded' : 'No before report'} · {r.condition?.after ? 'After recorded' : r.verification ? 'Return inspection noted' : 'No after report'}</p></li>)}</ul> : <p className={muted}>Photos and checklists appear here when added to a rental.</p>}
      </Panel>
      <Panel heading="Community reputation" icon={<Star size={20}/>}>
        <p className={muted}>Community activity is shown separately from rental reliability.</p><div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-forest"><span>{followers} followers</span><span>{ownPosts.length} visible posts</span><span>{ownPosts.reduce((sum, post) => sum + post.likes.length, 0)} reactions received</span></div>
        <ActionLink href={routeHref(`/community/reader/${encodeURIComponent(viewer)}`)}>View reader profile <ArrowRight size={15}/></ActionLink>
      </Panel>
      <Panel heading="Reporting tools" icon={<Flag size={20}/>}>
        <p className={muted}>{reportCounts.cases} open rental cases · {reportCounts.readers} chat reports submitted · {reportCounts.posts} community reports submitted</p>
        <ul className="flex flex-wrap gap-x-4"><li><ActionLink href={routeHref(disputeUrl())}>Rental disputes <ArrowRight size={15}/></ActionLink></li><li><ActionLink href={routeHref('/account/messages')}>Report from chat</ActionLink></li><li><ActionLink href={routeHref('/community')}>Report a community post</ActionLink></li></ul>
        <p className={muted}>Use the conversation or post options to report behavior. Reports are not published or scored.</p>
      </Panel>
    </div>
    {safety}
    <p className={muted}>Demo only. Trust history, reports, verification and privacy changes stay in this session and reset on reload.</p>
  </div>
}

function CaseActions({ item, update }: { item: Dispute; update: (id: string, status: DisputeStatus, note: string, reviewer: boolean) => string | undefined }) {
  const status = caseStatus(item)
  const [next, setNext] = useState<DisputeStatus | ''>('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const options = reviewerActions[status]
  const response = status === 'Awaiting response'
  if (!options.length && !response) return null
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const target = response ? 'Under review' : next
    if (target) setError(update(item.id, target, note, !response) ?? '')
  }
  const form = <form className="space-y-2" onSubmit={submit}>
    {!response && <label className={label}>Next case status<select className={`${fieldClass} mt-1`} value={next} required onChange={e => setNext(e.target.value as DisputeStatus)}><option value="">Choose a status</option>{options.map(value => <option key={value}>{value}</option>)}</select></label>}
    <label className={label}>{response ? 'Your response' : 'Reviewer note'}<textarea className={`${fieldClass} mt-1 py-2`} rows={3} value={note} onChange={e => setNote(e.target.value)} required minLength={8} maxLength={1400}/></label>
    {error && <ErrorState message={error}/>}
    <Action type="submit" variant={response ? 'primary' : 'secondary'}>{response ? 'Submit response' : 'Run mock review action'}</Action>
  </form>
  return response ? <div className="rounded-lg bg-mosswash p-3"><p className={`mb-2 ${muted}`}>A response was requested. Either rental participant can add context and return the case to review.</p>{form}</div> :
    <details className="rounded-lg border border-rule bg-paper px-3 pb-2"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-forest">Demo reviewer controls</summary><p className={`mb-2 ${muted}`}>These controls demonstrate the workflow only. No support agent is contacted and no money is moved.</p>{form}</details>
}

export function DisputeCenter({ cases, rentals, selectedId, rentalRef, email, file, update }: {
  cases: Dispute[]; rentals: Rental[]; selectedId: string | null; rentalRef: string | null; email: string
  file: (request: DisputeInput) => string | undefined; update: (id: string, status: DisputeStatus, note: string, reviewer: boolean) => string | undefined
}) {
  const [filter, setFilter] = useState<DisputeStatus | 'All cases'>('All cases')
  const [rentalId, setRentalId] = useState(rentals.some(r => r.id === rentalRef) ? rentalRef! : '')
  const [category, setCategory] = useState<DisputeInput['category'] | ''>('')
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState<Evidence[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const selected = cases.find(item => item.id === selectedId)
  const related = rentals.find(r => r.id === selected?.rentalId)
  const matching = cases.filter(item => filter === 'All cases' || caseStatus(item) === filter)
  const existing = cases.find(item => item.rentalId === rentalId && !terminalCase(item))
  return <div className="space-y-4">
    <SafetyHeader disputes/>
    <p className="rounded-lg border border-rule bg-mosswash p-3 text-sm leading-relaxed text-forest">Session demo · Case details and photos are visible to rental participants in this session only. No support ticket is sent. Do not share personal or payment information.</p>
    <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
      <Panel heading="Your cases" icon={<Scale size={20}/>}>
        <label className={label}>Filter cases<select className={`${fieldClass} mt-1`} value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>{['All cases', ...disputeStatuses].map(status => <option key={status}>{status}</option>)}</select></label>
        <p className={muted} role="status">{matching.length} {matching.length === 1 ? 'case' : 'cases'} shown</p>
        {!matching.length ? <p className={muted}>No cases match this filter.</p> : <ul className="space-y-2">{matching.map(item => <li key={item.id}><a href={routeHref(disputeUrl(`case=${encodeURIComponent(item.id)}`))} aria-current={item.id === selectedId ? 'true' : undefined} className={`block min-h-11 rounded-lg border border-rule p-3 hover:bg-mosswash ${item.id === selectedId ? 'bg-mosswash' : 'bg-white'}`}><span className={label}>{item.category}</span><span className={`block ${muted}`}>{rentals.find(r => r.id === item.rentalId)?.book.title ?? item.rentalId} · {caseStatus(item)}</span></a></li>)}</ul>}
        {selected && <ActionLink href={routeHref(disputeUrl())}>Start a new case <ArrowRight size={16}/></ActionLink>}
      </Panel>
      {selected ? <Panel heading={selected.category}>
        <div className="flex flex-wrap items-center gap-2"><Badge>{caseStatus(selected)}</Badge><span className={muted}>{selected.id.toUpperCase()}</span></div>
        <ActionLink href={rentalUrl(selected.rentalId, related?.lender === email)}>{related?.book.title ?? 'Rental'} · {selected.rentalId.toUpperCase()} <ArrowRight size={16}/></ActionLink>
        <p className={`whitespace-pre-wrap ${muted}`}>{selected.description}</p>
        <p className={muted}>{selected.holdsRental && !terminalCase(selected) ? 'Rental actions and pending settlement are on hold until this case is resolved.' : 'No rental hold is active for this case.'}</p>
        {selected.evidence.length > 0 && <ul aria-label="Case evidence" className="grid grid-cols-2 gap-2 sm:grid-cols-3">{selected.evidence.map((photo, i) => <li key={`${photo.name}:${i}`}><Photo photo={photo}/></li>)}</ul>}
        <h3 className={label}>Status timeline</h3>
        <ol className="divide-y divide-rule border-y border-rule">{selected.timeline.map((event, i) => <li key={`${event.at}:${i}`} aria-current={i === selected.timeline.length - 1 ? 'step' : undefined} className="flex items-start gap-2 py-2"><span className="mt-1 grid size-6 shrink-0 place-items-center rounded-full bg-mosswash text-forest"><Check size={14}/></span><div className="min-w-0"><p className={label}>{event.status}</p><p className={`whitespace-pre-wrap ${muted}`}>{event.note}</p><p className={muted}>{event.actor} · <time dateTime={event.at}>{stamp(event.at)}</time></p></div></li>)}</ol>
        <CaseActions key={`${selected.id}:${caseStatus(selected)}`} item={selected} update={update}/>
      </Panel> : <Panel heading="File a rental dispute" icon={<Flag size={20}/>}>
        {selectedId && <ErrorState message="This case could not be found for your account."/>}
        {!rentals.length ? <Empty title="No rentals to reference"><p>Once a rental is linked to your account, you can file a case here.</p><ActionLink href={routeHref('/account/rentals')}>View rentals</ActionLink></Empty> :
          <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (!busy && category) setError(file({ rentalId, category, description, evidence: photos }) ?? '') }}>
            <label className={label}>Rental reference<select className={`${fieldClass} mt-1`} value={rentalId} required onChange={e => { setRentalId(e.target.value); setError('') }}><option value="">Select a rental</option>{rentals.map(r => <option key={r.id} value={r.id}>{r.book.title} · {r.id.toUpperCase()}</option>)}</select></label>
            {existing ? <div className="rounded-lg bg-paper p-3"><p className={muted}>This rental already has an open case.</p><ActionLink href={routeHref(disputeUrl(`case=${encodeURIComponent(existing.id)}`))}>Open existing case <ArrowRight size={16}/></ActionLink></div> : <>
              <label className={label}>Issue category<select className={`${fieldClass} mt-1`} value={category} onChange={e => setCategory(e.target.value as typeof category)} required><option value="">Choose an issue</option>{disputeCategories.map(value => <option key={value}>{value}</option>)}</select></label>
              <label className={label}>What happened?<textarea className={`${fieldClass} mt-1 py-2`} rows={4} required minLength={8} maxLength={1400} value={description} onChange={e => setDescription(e.target.value)}/></label>
              <EvidencePicker photos={photos} change={setPhotos} busy={busy} setBusy={setBusy}/>
              <p className={muted}>Submitting a case on an eligible active rental pauses its workflow until mock resolution. Completed or cancelled rentals are not reopened.</p>
              {error && <ErrorState message={error}/>}
              <Action type="submit" disabled={busy}>Submit demo dispute <ArrowRight size={16}/></Action>
            </>}
          </form>}
      </Panel>}
    </div>
  </div>
}

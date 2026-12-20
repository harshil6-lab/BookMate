import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, CloudCheck, ImagePlus, Info, Save, Search, Sparkles, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { ReaderProfile } from './authService'
import { bookFromDraft, categories, inr, type Book, type ListingDraft } from './catalog'
import { aiApi, type Metadata, type Price } from './ai/api'
import { ModerationAdvice, useAiAction } from './ai/Advice'
import InspectionViewer, { DetailPhoto } from './InspectionViewer'
import { addDays, dateKey, dateText } from './listingDetails'
import { freeRates, money, percent, rentalAmounts, toPaise } from './money'
import { buildListing, draftKey, imageService, loadDraft, photoSlots, type BookSuggestion, type PhotoSlot, type WizardDraft } from './listingServices'
import { marketplace, listingPayload } from './marketplace/api'
import { Action, ActionLink, Field, kicker, pageWidth, routeHref } from './publicUi'
import { Badge, ErrorState, fieldClass, IconButton } from './ui'

const steps = [
  ['Identify the book', 'Find a catalog match or start with the details printed on your copy.'],
  ['Book information', 'Help readers find the right title and edition.'],
  ['Physical condition', 'Tell readers what to expect when they open your copy.'],
  ['Photos & 3D preview', 'Show your actual copy, including wear or markings.'],
  ['Rental pricing', 'Set your fees, rental duration, and lending terms.'],
  ['Availability & location', 'Choose when and where readers can borrow your book.'],
  ['Review & publish', 'Check what borrowers will see before you share your copy.'],
] as const
const tips = [
  ['Where’s the ISBN?', 'Check the barcode on the back cover or the copyright page. Older books may not have one.'],
  ['Check your edition', 'Use the copyright page to confirm publisher, edition and year. Leave unknown details blank.'],
  ['Be specific about wear', 'Mention where marks appear, whether the binding is loose, and if any pages are difficult to read.'],
  ['Use even lighting', 'Photograph the cover and spine straight on. Include close-ups of any defects you disclose.'],
  ['Keep deposits separate', 'A refundable deposit is not earnings. Borrowers see the deposit and fees separately.'],
  ['Choose a public spot', 'List an approximate pickup point. Don’t enter a private address or phone number.'],
  ['One final check', 'Check the title, edition, condition, photos and lending terms. You can still go back to edit.'],
] as const
const conditionFlags = [['highlighting', 'Highlighting'], ['handwriting', 'Handwritten notes'], ['coverDamage', 'Cover damage'], ['missingPages', 'Missing pages']] as const
const gradeOptions = [['Like new', 'Clean, intact, and barely used.'], ['Good', 'Light signs of use; complete and readable.'], ['Well read', 'Visible wear, but comfortable to read.'], ['Fair', 'Noticeable defects; disclose them below.']]
const shell = 'rounded-xl border border-rule bg-white/75'
const muted = 'text-sm leading-relaxed text-muted'
const labelClass = 'text-sm font-semibold text-forest'
const fields = 'grid gap-4 sm:grid-cols-2'
const whole = (value: string, min: number, max: number) => value.trim() !== '' && /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max
const has = (value: string) => value.trim().length > 0
const validIsbn = (value: string) => {
  const isbn = value.replace(/[-\s]/g, '').toUpperCase()
  return /^\d{9}[\dX]$/.test(isbn) ? [...isbn].reduce((sum, char, index) => sum + (char === 'X' ? 10 : Number(char)) * (10 - index), 0) % 11 === 0
    : /^\d{13}$/.test(isbn) && [...isbn].reduce((sum, char, index) => sum + Number(char) * (index % 2 ? 3 : 1), 0) % 10 === 0
}
function validate(step: number, d: WizardDraft, today: string): string {
  if (step <= 1 && (!has(d.title) || !has(d.author))) return 'Enter the book title and author.'
  if (step <= 1 && has(d.isbn) && !validIsbn(d.isbn)) return 'Enter a valid ISBN-10 or ISBN-13, or leave it blank.'
  if (step === 1) {
    if (!has(d.description) || !categories.slice(1).some(item => item === d.category)) return 'Add the category and a short description.'
    if (d.year && !whole(d.year, 1000, new Date().getFullYear() + 1)) return 'Enter a valid publication year.'
    if (d.pages && !whole(d.pages, 1, 20000)) return 'Page count must be a whole number between 1 and 20,000.'
  }
  if (step === 2 && (!d.grade || d.conditionNotes.trim().length < 10)) return 'Choose a condition grade and write at least 10 characters about your copy.'
  if (step === 4) {
    if (!d.free && !whole(d.rate, 1, 5000)) return 'Enter a whole-rupee daily rate from ₹1 to ₹5,000 or choose free lending.'
    if ((d.value && !whole(d.value, 0, 100000)) || ![d.deposit, d.late].every(value => whole(value, 0, 100000))) return 'Enter non-negative whole-rupee amounts up to ₹100,000.'
    if (!whole(d.min, 1, 60) || !whole(d.max, 1, 60) || Number(d.min) > Number(d.max)) return 'Choose a duration of 1–60 days. The maximum must be at least the minimum.'
  }
  if (step === 5) {
    if (!has(d.city) || !has(d.pickup)) return 'Enter a city and an approximate public pickup point.'
    if (d.delivery && (!has(d.deliveryArea) || !whole(d.deliveryFee, 0, 100000))) return 'Add a delivery area and a valid whole-rupee delivery fee.'
    let run = 0
    for (let i = 0; i <= 60; i++) {
      run = d.blocked.includes(addDays(today, i)) ? 0 : run + 1
      if (run > Number(d.min)) return ''
    }
    return 'Leave at least one continuous window long enough for the minimum rental, including the return date.'
  }
  return ''
}

function BlockCalendar({ today, dates, toggle }: { today: string; dates: string[]; toggle: (day: string) => void }) {
  const [month, setMonth] = useState(today)
  const date = new Date(`${month.slice(0, 7)}-01T12:00:00`)
  const at = (offset: number, day = 1) => new Date(date.getFullYear(), date.getMonth() + offset, day)
  const last = addDays(today, 60)
  return <div className="rounded-lg border border-rule p-3 sm:p-4">
    <p className={labelClass}>Availability calendar</p><p className={`mt-1 ${muted}`}>Tap a date to block or reopen it. Borrowers can book within the next 60 days.</p>
    <div className="mt-2 flex items-center justify-between gap-2"><IconButton label="Previous month" disabled={month.slice(0, 7) <= today.slice(0, 7)} onClick={() => setMonth(dateKey(at(-1)))} className="disabled:opacity-40"><ChevronLeft size={19}/></IconButton><span aria-live="polite" className={labelClass}>{date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</span><IconButton label="Next month" disabled={dateKey(at(1)) > last} onClick={() => setMonth(dateKey(at(1)))} className="disabled:opacity-40"><ChevronRight size={19}/></IconButton></div>
    <div className="grid grid-cols-7 gap-px text-center">{['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => <span className="py-1 text-sm font-medium text-muted" key={day}>{day}</span>)}
      {Array.from({ length: date.getDay() }, (_, index) => <span key={`empty-${index}`}/>)}
      {Array.from({ length: at(1, 0).getDate() }, (_, index) => {
        const day = dateKey(at(0, index + 1))
        const blocked = dates.includes(day)
        return <Action key={day} variant={blocked ? 'primary' : 'quiet'} className={`min-w-0 px-0 ${blocked ? 'line-through' : ''}`} aria-label={`${dateText(day)}${blocked ? ', blocked' : ''}`} aria-pressed={blocked} disabled={day < today || day > last} onClick={() => toggle(day)}>{index + 1}</Action>
      })}
    </div><p className={`mt-2 ${muted}`} role="status">{dates.filter(day => day >= today && day <= last).length} blocked dates</p>
  </div>
}

function ReviewBlock({ title, edit, children }: { title: string; edit: () => void; children: ReactNode }) {
  return <section className="rounded-lg border border-rule p-4"><div className="flex items-center justify-between gap-2"><h3 className="font-editorial text-xl font-semibold text-forest">{title}</h3><Action variant="quiet" onClick={edit} aria-label={`Edit ${title.toLowerCase()}`}>Edit</Action></div><div className={muted}>{children}</div></section>
}

function ListingAssistant({ draft, subject }: { draft: WizardDraft; subject: string }) {
  const advice = useAiAction<Price>()
  return <section className="rounded-xl border border-forest/20 bg-mosswash p-4" aria-label="AI rental pricing assistant">
    <div className="flex flex-wrap items-center gap-2"><Sparkles size={18} className="text-forest"/><h3 className={labelClass}>AI rental pricing assistant</h3><Badge>Advisory</Badge></div>
    <p className={`mt-1 ${muted}`}>Check observed prices for comparable copies. Your daily rate stays editable.</p>
    {advice.busy ? <Action variant="quiet" onClick={advice.stop}>Stop analysis</Action> :
      <Action className="mt-2" variant="secondary" disabled={!draft.category || !draft.city} onClick={() => void advice.run(signal => aiApi(subject).price({
        title: draft.title || undefined, author: draft.author || undefined, isbn: draft.isbn || undefined,
        category: draft.category, city: draft.city, condition: draft.grade || undefined, days: Number(draft.min) || 1,
      }, signal))}>Check comparable rates</Action>}
    {advice.error && <p role="alert" className={muted}>{advice.error}</p>}
    {advice.result?.status === 'insufficient' && <p className={muted} role="status">Insufficient comparable inventory for this duration.</p>}
    {advice.result?.status === 'observed' && <div role="status" className="mt-3 rounded-lg border border-rule bg-white p-3"><p className={labelClass}>{money(advice.result.lowPaise)}–{money(advice.result.highPaise)} per day</p>
      <p className={muted}>{advice.result.count} comparable copies. {advice.result.explanation}</p></div>}
  </section>
}

export default function ListingForm({ profile, email, lenderBps, onPublish }: { profile: ReaderProfile; email: string; lenderBps: number; onPublish: (book: ListingDraft, status: 'available' | 'draft', photos: WizardDraft['photos']) => Promise<void> }) {
  const [initial] = useState(() => loadDraft(email, profile))
  const [draft, setDraft] = useState(initial.draft)
  const [step, setStep] = useState(initial.step)
  const [furthest, setFurthest] = useState(initial.step)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<BookSuggestion[]>([])
  const cover = useAiAction<{ metadata: Metadata }>()
  const [appliedAI, setAppliedAI] = useState(false)
  const [candidate, setCandidate] = useState<BookSuggestion | null>(null)
  const [searchNote, setSearchNote] = useState('')
  const [work, setWork] = useState('')
  const [failure, setFailure] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [status, setStatus] = useState(initial.resumed ? 'Draft restored' : 'Auto-save is on')
  const [today] = useState(() => dateKey(new Date()))
  const heading = useRef<HTMLHeadingElement>(null)
  const alert = useRef<HTMLDivElement>(null)
  const publishing = useRef(false)
  const listingId = useRef<string | null>(null)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    if (publishing.current || (!initial.resumed && draft === initial.draft && step === 0)) return
    try { localStorage.setItem(draftKey(email), JSON.stringify({ draft, step })); setStatus('Draft saved on this device') }
    catch { setStatus('Draft not saved · browser storage is full or unavailable') }
  }, [draft, step, email, initial])
  const set = <K extends keyof WizardDraft>(key: K, value: WizardDraft[K]) => { setConfirmed(false); setDraft(current => ({ ...current, [key]: value })) }
  const showError = (text: string) => { setFailure(text); requestAnimationFrame(() => alert.current?.focus()) }
  const move = (next: number) => { setFailure(''); setStep(next); setFurthest(current => Math.max(current, next)); requestAnimationFrame(() => { heading.current?.scrollIntoView({ block: 'nearest' }); heading.current?.focus({ preventScroll: true }) }) }
  const save = () => {
    try { localStorage.setItem(draftKey(email), JSON.stringify({ draft, step })); setStatus('Draft saved on this device'); setFailure(''); window.location.hash = '/account/listings' }
    catch { showError('This draft could not be saved on this device. Try removing a photo or freeing browser storage.') }
  }
  async function operate(label: string, task: () => Promise<void>) {
    if (work) return
    setWork(label); setFailure('')
    try { await task() } catch (error) { if (mounted.current) showError(error instanceof Error ? error.message : 'Something went wrong. Try again.') }
    finally { if (mounted.current) setWork('') }
  }
  async function find(term: string): Promise<BookSuggestion[]> {
    const exactIsbn = term.replace(/[-\s]/g, '').toUpperCase()
    const byIsbn = /^\d{9}[\dX]$|^\d{13}$/.test(exactIsbn)
    const books = await marketplace.findBooks(byIsbn ? exactIsbn : undefined)
    const input = term.toLowerCase()
    return books.filter(book => byIsbn || `${book.title} ${book.authors.join(' ')}`.toLowerCase().includes(input))
      .slice(0, 5).map(book => ({
        title: book.title, author: book.authors.join('; '), category: book.category, isbn: book.isbn ?? '',
        language: book.language ?? '', binding: book.binding ?? '', publisher: book.publisher ?? '',
        description: book.description ?? '', edition: book.edition ?? '', pages: book.pages?.toString() ?? '',
        subtitle: book.subtitle ?? '', year: book.year?.toString() ?? '',
      }))
  }
  const search = () => void operate('Searching…', async () => {
    const term = query.trim()
    if (term.length < 2) { showError('Enter at least two characters to search.'); return }
    setCandidate(null)
    const results = await find(term)
    if (mounted.current) { setMatches(results); setSearchNote(results.length ? 'Choose a match to preview its metadata.' : 'No catalog match. Try a different search or enter the details manually.') }
  })
  const extract = () => {
    setAppliedAI(false)
    const photos = Object.fromEntries((['front', 'spine', 'back'] as const).flatMap(slot => draft.photos[slot] ? [[slot, draft.photos[slot]]] : []))
    void cover.run(signal => aiApi(email).listing(photos, signal))
  }
  const applyCover = () => {
    const suggestions = cover.result?.metadata
    if (!suggestions) return
    setConfirmed(false)
    setDraft(current => {
      const next = { ...current }
      const caps = { title: 120, author: 240, isbn: 24, language: 40, publisher: 90, edition: 60, description: 1200 }
      for (const key of Object.keys(caps) as (keyof typeof caps)[]) {
        if (!next[key].trim() && suggestions[key].value) next[key] = suggestions[key].value!.slice(0, caps[key])
      }
      const genre = categories.slice(1).find(category => category.toLowerCase() === suggestions.genre.value?.toLowerCase())
      if (!next.category && genre) next.category = genre
      if (!next.conditionNotes.trim() && suggestions.condition.value) next.conditionNotes = suggestions.condition.value
      return next
    })
    setAppliedAI(true)
  }
  const coverPanel = <div className="rounded-lg border border-rule bg-paper p-3 sm:p-4">
    <div className="mb-3 flex flex-wrap items-center gap-2"><Sparkles size={18} className="text-forest"/><p className={labelClass}>Cover-assisted identification</p><Badge>AI advisory</Badge></div>
    <p className={muted}>Analyze your cover, spine, and back photos. Only add photos you want processed by AI, and check each suggestion before applying it.</p>
    {cover.busy ? <Action variant="quiet" onClick={cover.stop}>Stop analysis</Action> :
      <Action variant="secondary" className="mt-2" disabled={!(draft.photos.front || draft.photos.spine || draft.photos.back)} onClick={extract}>Analyze photos</Action>}
    {cover.error && <p className={muted} role="alert">{cover.error}</p>}
    {cover.result && <div className="mt-2 space-y-2"><dl className="space-y-1 text-sm">{Object.entries(cover.result.metadata).map(([key, suggestion]) =>
      <div key={key} className="flex flex-wrap gap-2"><dt className="font-semibold capitalize">{key}</dt><dd>{suggestion.value ?? 'Unknown'} · {suggestion.confidence}</dd></div>)}</dl>
      <Action variant="secondary" disabled={appliedAI} onClick={applyCover}>{appliedAI ? 'Suggestions added to empty fields' : 'Apply to empty fields'}</Action></div>}
  </div>

  const input = (key: keyof WizardDraft, name: string, attrs: { type?: string; min?: number; max?: number; maxLength?: number; placeholder?: string; disabled?: boolean } = {}) => <Field id={`wizard-${key}`} label={name} value={String(draft[key])} onChange={event => set(key, event.target.value)} {...attrs}/>
  const select = <K extends keyof WizardDraft>(key: K, name: string, options: readonly string[]) => <label className={`block ${labelClass}`}>{name}<select id={`wizard-${key}`} value={String(draft[key])} className={`${fieldClass} mt-1.5`} onChange={event => set(key, event.target.value as WizardDraft[K])}>{options.map(option => <option key={option} value={option}>{option || (key === 'binding' ? 'Not provided' : 'Choose a category')}</option>)}</select></label>
  const area = (key: 'description' | 'conditionNotes', name: string, placeholder: string) => <label className={`block ${labelClass}`}>{name}<textarea className={`${fieldClass} mt-1.5 block py-2.5`} rows={3} maxLength={1200} value={draft[key]} placeholder={placeholder} onChange={event => set(key, event.target.value)}/></label>
  const toggle = (key: 'free' | 'delivery' | typeof conditionFlags[number][0], label: string) => <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md border border-rule px-3 text-sm font-medium text-ink"><input type="checkbox" checked={draft[key]} onChange={event => set(key, event.target.checked)} className="size-4 shrink-0 accent-forest"/>{label}</label>
  const photo = (slot: PhotoSlot, name: string) => {
    const current = draft.photos[slot]
    return <div className="min-w-0 rounded-lg border border-rule p-3" key={slot}>
      <div className="flex min-w-0 items-center gap-3">{current ? <DetailPhoto key={current.src} src={current.src} label={`${name} preview`} className="size-14 shrink-0 rounded object-cover"/> : <span className="grid size-14 shrink-0 place-items-center rounded bg-mosswash text-forest"><ImagePlus size={21}/></span>}
        <div className="min-w-0"><p className={labelClass}>{name}</p><p className={`${muted} truncate`}>{current?.name ?? 'JPG, PNG or WebP'}</p></div></div>
      <div className="mt-2 flex flex-wrap gap-x-2"><label className="relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded px-1 text-sm font-semibold text-forest hover:underline focus-within:ring-2 focus-within:ring-forest"><Upload size={15}/>{current ? 'Replace' : 'Upload photo'}<input aria-label={`${current ? 'Replace' : 'Upload'} ${name.toLowerCase()}`} type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(work)} className="absolute inset-0 cursor-pointer opacity-0" onChange={event => {
        const file = event.target.files?.[0]; event.target.value = ''
        if (file) void operate('Preparing photo…', async () => { const uploaded = await imageService.upload(file); if (mounted.current) { setConfirmed(false); setDraft(previous => ({ ...previous, photos: { ...previous.photos, [slot]: uploaded } })) } })
      }}/></label>{current && <Action variant="quiet" className="px-2" aria-label={`Remove ${name.toLowerCase()}`} disabled={Boolean(work)} onClick={() => { const next = { ...draft.photos }; delete next[slot]; set('photos', next) }}>Remove</Action>}</div>
    </div>
  }
  const preview = () => {
    const input = buildListing(draft, profile, 'wizard-preview')
    const book = bookFromDraft(input)
    return <InspectionViewer book={{ ...book, dimensions: listingPayload(input).book.dimensions }}/>
  }
  const exampleDays = Math.max(1, Math.min(Number(draft.max) || 7, Math.max(Number(draft.min) || 1, 7)))
  const { rent, commission, lenderEarnings } = rentalAmounts(toPaise(draft.free ? 0 : Number(draft.rate) || 0), exampleDays, 0, 0, { ...freeRates, lenderBps })
  const earnings = <div className="rounded-lg border border-forest/15 bg-mosswash p-4" aria-live="polite"><p className={labelClass}>Estimated earnings · {exampleDays} days</p><p className="mt-1 font-editorial text-3xl font-semibold text-forest">{money(lenderEarnings)}</p><p className={`mt-1 ${muted}`}>{money(rent)} rental income − {money(commission)} demo platform commission ({percent(lenderBps)}). Deposit and delivery are excluded.</p></div>
  function submit(event: FormEvent | null, target: 'available' | 'draft' = 'available') {
    event?.preventDefault()
    if (work || publishing.current) return
    if (step < 6) { const error = validate(step, draft, today); if (error) showError(error); else move(step + 1); return }
    for (let index = 0; index < 6; index++) {
      const error = validate(index, draft, today)
      if (error) { move(index); showError(error); return }
    }
    if (target === 'available' && !confirmed) { showError('Confirm the listing terms before publishing.'); return }
    listingId.current ??= crypto.randomUUID()
    const book = buildListing(draft, profile, listingId.current)
    publishing.current = true
    void operate(target === 'draft' ? 'Saving draft…' : 'Publishing…', async () => {
      try {
        await onPublish(book, target, draft.photos)
        try { localStorage.removeItem(draftKey(email)) } catch { /* the listing was saved remotely */ }
      } finally { publishing.current = false }
    })
  }
  return <div className={`${pageWidth} pb-12`}>
    <nav aria-label="Breadcrumb" className="flex min-h-13 flex-wrap items-center gap-2 text-sm text-muted"><ActionLink href={routeHref('/account/listings')}><ArrowLeft size={16}/> My Listings</ActionLink><ChevronRight size={15}/><span aria-current="page">List a book</span></nav>
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-forest px-5 py-6 text-paper sm:px-8 sm:py-8">
      <div><p className="flex items-center gap-2 text-xs font-bold tracking-[.18em] text-[#f0d39f] uppercase"><BookOpen size={17}/> Lender studio</p><h1 className="mt-2 font-editorial text-4xl font-semibold tracking-tight sm:text-5xl">List a book</h1><p className="mt-2 text-sm leading-relaxed">Show borrowers what makes your copy worth picking up.</p></div>
      <Action onClick={save} disabled={Boolean(work)} variant="secondary" className="border-paper/50 text-paper hover:bg-white/10"><Save size={17}/> Save & exit</Action>
    </header>
    <div className="mt-5 grid items-start gap-4 md:grid-cols-[12.5rem_minmax(0,1fr)] xl:grid-cols-[14rem_minmax(0,1fr)_15rem] xl:gap-6">
      <aside className={`${shell} p-3 md:sticky md:top-4`} aria-label="Listing progress">
        <div className="px-2 py-1.5"><p className="text-sm font-semibold text-forest">Listing progress</p><progress aria-label="Listing progress" value={step + 1} max={7} className="mt-2 block h-1.5 w-full accent-forest"/></div>
        <ol className="mt-2 flex flex-wrap gap-1 md:grid">{steps.map(([title], index) => <li key={title} className="min-w-0"><button type="button" disabled={index > furthest || Boolean(work)} aria-current={index === step ? 'step' : undefined} aria-label={`Step ${index + 1}: ${title}`} onClick={() => { if (index > step) { for (let i = step; i < index; i++) { const error = validate(i, draft, today); if (error) { move(i); showError(error); return } } } move(index) }} className={`flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm font-semibold ${index === step ? 'bg-mosswash text-forest' : 'text-muted enabled:hover:bg-mosswash'}`}><span className={`grid size-7 shrink-0 place-items-center rounded-full border text-xs ${index === step ? 'border-forest bg-forest text-white' : 'border-rule bg-paper text-forest'}`}>{index < step ? <Check size={14}/> : index + 1}</span><span className="sr-only md:not-sr-only">{title}</span></button></li>)}</ol>
      </aside>
      <form noValidate onSubmit={submit} className={`${shell} min-w-0`} aria-busy={Boolean(work)}>
        <div className="border-b border-rule p-4 sm:p-6"><p className={kicker}>Step {step + 1} of 7</p><h2 ref={heading} tabIndex={-1} className="mt-2 font-editorial text-3xl font-semibold tracking-tight text-forest">{steps[step][0]}</h2><p className={`mt-2 ${muted}`}>{steps[step][1]}</p></div>
        <div className="space-y-4 p-4 sm:p-6">
          {failure && <div ref={alert} tabIndex={-1}><ErrorState message={failure}/></div>}
          {step === 0 && <>
            <div className="flex flex-wrap items-end gap-2"><Field className="min-w-0 flex-1" id="wizard-lookup" label="ISBN, book title or author" placeholder="e.g. The Psychology of Money" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); search() } }}/><Action variant="secondary" disabled={Boolean(work)} onClick={search}><Search size={17}/> Search</Action></div>
            {searchNote && <p role="status" className={muted}>{searchNote}</p>}
            {matches.length > 0 && <ul className="divide-y divide-rule rounded-lg border border-rule">{matches.map(item => <li key={item.title + item.author}><Action variant="quiet" className="w-full justify-between text-left" onClick={() => setCandidate(item)}><span>{item.title} <span className="font-normal text-muted">· {item.author}</span></span><ArrowRight size={16} className="shrink-0"/></Action></li>)}</ul>}
            {photo('front', 'Front cover')}{coverPanel}
            {candidate && <div className="rounded-lg border border-forest/20 bg-mosswash p-3"><p className={labelClass}>Metadata preview</p><p className="mt-1 font-editorial text-xl font-semibold text-forest">{candidate.title}</p>{candidate.subtitle && <p className={muted}>{candidate.subtitle}</p>}<p className={muted}>{[candidate.author, candidate.isbn && `ISBN ${candidate.isbn}`, candidate.publisher, candidate.year, candidate.edition, candidate.language, candidate.category, candidate.binding, candidate.pages && `${candidate.pages} pages`].filter(Boolean).join(' · ')}</p><p className={`mt-1 ${muted}`}>{candidate.description}</p><Action className="mt-2" onClick={() => { setConfirmed(false); setDraft(current => ({ ...current, ...candidate, language: candidate.language || current.language })); setCandidate(null); setSearchNote('Metadata applied. Correct any details below or in the next step.'); setFailure('') }}>Use these details</Action></div>}
            <div className="border-t border-rule pt-4"><p className="mb-3 font-editorial text-xl font-semibold text-forest">Enter or correct details manually</p><div className={fields}>{input('title', 'Book title', { maxLength: 120 })}{input('author', 'Author', { maxLength: 100 })}{input('isbn', 'ISBN (optional)', { maxLength: 24 })}</div></div>
          </>}
          {step === 1 && <><div className={fields}>{input('title', 'Book title', { maxLength: 120 })}{input('subtitle', 'Subtitle (optional)', { maxLength: 120 })}{input('author', 'Authors (separate with ;)', { maxLength: 240 })}{input('isbn', 'ISBN (optional)', { maxLength: 24 })}{input('publisher', 'Publisher (optional)', { maxLength: 90 })}{input('edition', 'Edition (optional)', { maxLength: 60 })}{input('year', 'Publication year (optional)', { type: 'number', min: 1000 })}{input('language', 'Language (optional)', { maxLength: 40 })}{select('category', 'Category', ['', ...categories.slice(1)])}{input('pages', 'Page count (optional)', { type: 'number', min: 1 })}{select('binding', 'Binding', ['', 'Paperback', 'Hardcover'])}{input('dimensions', 'Height × width × depth (optional)', { placeholder: 'e.g. 20 × 13 × 2 cm', maxLength: 65 })}</div>{area('description', 'Book description', 'What is this book about?')}</>}
          {step === 2 && <><fieldset><legend className={`mb-2 ${labelClass}`}>Condition grade</legend><div className={fields}>{gradeOptions.map(([grade, desc]) => <label className={`flex min-h-16 cursor-pointer items-start gap-2 rounded-lg border p-3 ${draft.grade === grade ? 'border-forest bg-mosswash' : 'border-rule'}`} key={grade}><input className="mt-1 size-4 shrink-0 accent-forest" type="radio" name="grade" checked={draft.grade === grade} onChange={() => set('grade', grade)}/><span className={labelClass}>{grade}<span className={`block font-normal ${muted}`}>{desc}</span></span></label>)}</div></fieldset><fieldset><legend className={`mb-2 ${labelClass}`}>Mark any defects that apply</legend><div className={fields}>{conditionFlags.map(([key, name]) => <div key={key}>{toggle(key, name)}</div>)}</div></fieldset>{input('other', 'Other defects (optional)', { maxLength: 180 })}{area('conditionNotes', 'Detailed condition description', 'e.g. Corners are worn; two chapters have pencil notes.')}</>}
          {step === 3 && <><p className={muted}>Photos are optional. Saving to your account uploads them privately. Choose originals under 8 MB.</p><div className={fields}>{photoSlots.map(([key, name]) => photo(key, name))}</div>{coverPanel}<label className={`block ${labelClass}`}>Model thickness · {Math.round(draft.thickness * 100)}%<input type="range" min=".65" max="1.5" step=".05" value={draft.thickness} className="block h-11 w-full accent-forest" onChange={event => set('thickness', Number(event.target.value))}/></label>{preview()}</>}
          {step === 4 && <>{toggle('free', 'Offer free lending') }<div className={fields}>{input('value', 'Original book value (₹, optional)', { type: 'number', min: 0 })}{input('rate', 'Daily rental rate (₹)', { type: 'number', min: 1, disabled: draft.free })}{input('deposit', 'Refundable deposit (₹)', { type: 'number', min: 0 })}{input('late', 'Late fee per day (₹)', { type: 'number', min: 0 })}{input('min', 'Minimum duration (days)', { type: 'number', min: 1, max: 60 })}{input('max', 'Maximum duration (days)', { type: 'number', min: 1, max: 60 })}{select('extension', 'Extension policy', ['By request before the return date', 'Extensions not offered'])}{select('cancellation', 'Cancellation policy', ['Free cancellation before handover', 'Free cancellation up to 24 hours before handover'])}</div>{earnings}</>}
          {step === 1 && <ModerationAdvice subject={email} surface="listing" text={draft.description}/>}
          {step === 4 && <ListingAssistant draft={draft} subject={email}/>}
          {step === 5 && <><div className={fields}>{input('city', 'City', { maxLength: 70 })}{input('campus', 'Campus (optional)', { maxLength: 100 })}{input('pickup', 'Approximate pickup location', { placeholder: 'e.g. Library main entrance', maxLength: 120 })}{select('handover', 'Handover preference', ['Meet at a public pickup point', 'Campus library handover', 'Arrange handover by chat'])}</div><BlockCalendar today={today} dates={draft.blocked} toggle={day => set('blocked', draft.blocked.includes(day) ? draft.blocked.filter(item => item !== day) : [...draft.blocked, day])}/>{toggle('delivery', 'Offer local delivery')}{draft.delivery && <div className={fields}>{input('deliveryArea', 'Delivery area', { maxLength: 100 })}{input('deliveryFee', 'Delivery fee (₹)', { type: 'number', min: 0 })}</div>}</>}
          {step === 6 && <>
            <ReviewBlock title="Book information" edit={() => move(1)}><p className="font-editorial text-2xl font-semibold text-forest">{draft.title}</p>{draft.subtitle && <p>{draft.subtitle}</p>}<p>By {draft.author} · {draft.language} · {draft.category}</p><p>{[draft.isbn && `ISBN ${draft.isbn}`, draft.publisher, draft.edition, draft.year, draft.binding, draft.pages && `${draft.pages} pages`, draft.dimensions].filter(Boolean).join(' · ')}</p><p className="mt-2 whitespace-pre-line break-words">{draft.description}</p></ReviewBlock>
            <ReviewBlock title="Condition report" edit={() => move(2)}><p className="font-semibold text-forest">{draft.grade}</p><p className="whitespace-pre-line break-words">{draft.conditionNotes}</p><p>{[...conditionFlags.filter(([key]) => draft[key]).map(([, name]) => name), draft.other].filter(Boolean).join(' · ') || 'No defects selected.'}</p></ReviewBlock>
            <ReviewBlock title="Photographs and 3D" edit={() => move(3)}>{preview()}<p className="mt-2">{Object.keys(draft.photos).length} uploaded photos</p><div className="mt-2 flex flex-wrap gap-2">{photoSlots.map(([key, name]) => { const item = draft.photos[key]; return item && <figure key={key} className="w-20"><DetailPhoto src={item.src} label={name} className="aspect-square w-full rounded object-cover"/><figcaption>{name}</figcaption></figure> })}</div></ReviewBlock>
            <ReviewBlock title="Rental pricing" edit={() => move(4)}><p>{draft.free ? 'Free lending' : `${inr.format(Number(draft.rate))}/day`} · {inr.format(Number(draft.deposit))} deposit · {draft.min}–{draft.max} days</p><p>{draft.value !== '' && `${inr.format(Number(draft.value))} original value · `}{inr.format(Number(draft.late))} late fee/day</p><p>{draft.extension} · {draft.cancellation}</p><div className="mt-3">{earnings}</div></ReviewBlock>
            <ReviewBlock title="Availability and location" edit={() => move(5)}><p>{[draft.pickup, draft.campus, draft.city].filter(Boolean).join(' · ')}</p><p>{draft.handover}{draft.delivery && ` · Delivery in ${draft.deliveryArea} for ${inr.format(Number(draft.deliveryFee))}`}</p><p>{draft.blocked.filter(day => day >= today).length ? `Blocked: ${draft.blocked.filter(day => day >= today).sort().map(dateText).join(', ')}` : 'No upcoming dates blocked.'}</p></ReviewBlock>
            <label className="flex min-h-11 items-start gap-2.5 rounded-md border border-rule bg-paper p-3 text-sm font-medium text-forest"><input className="mt-0.5 size-4 shrink-0 accent-forest" type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/> I can lend this copy, and the condition, photographs, pricing and availability are accurate.</label>
          </>}
          {work && <p role="status" className={muted}>{work}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule p-4 sm:px-6"><Action variant="quiet" onClick={() => move(step - 1)} disabled={step === 0 || Boolean(work)}><ArrowLeft size={17}/> Back</Action>{step === 6 && <Action variant="secondary" disabled={Boolean(work)} onClick={() => submit(null, 'draft')}>Save private draft</Action>}<Action type="submit" disabled={Boolean(work)}>{step === 6 ? 'Publish listing' : 'Continue'} <ArrowRight size={17}/></Action></div>
      </form>
      <aside className="space-y-3 md:col-start-2 xl:col-start-3 xl:row-start-1">
        <div className="rounded-xl border border-forest/15 bg-mosswash p-4"><div className="flex items-center gap-2 text-forest"><Info size={18}/><p className="text-sm font-semibold">Lender tip</p></div><p className="mt-2 font-editorial text-xl font-semibold text-forest">{tips[step][0]}</p><p className={`mt-2 ${muted}`}>{tips[step][1]}</p></div>
        <div className={`${shell} flex items-start gap-2 p-3 text-sm text-muted`} role="status"><CloudCheck size={18} className="mt-0.5 shrink-0 text-forest"/>{status}</div>
      </aside>
    </div>
  </div>
}

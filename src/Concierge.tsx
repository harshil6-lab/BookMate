import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Boxes, Clock3, Code2, GraduationCap, Highlighter, MapPin, Plus, RotateCcw, Scale, Send, SlidersHorizontal, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Book } from './catalog'
import { highlightingEvidence, type Match } from './conciergeService'
import { aiApi, type Filters, type Result, type Turn } from './ai/api'
import { dateText, listingPath } from './listingDetails'
import { CssBook } from './MarketBookCard'
import { money, percent, toPaise } from './money'
import { Action, ActionLink, pageWidth, routeHref } from './publicUi'
import { Badge, fieldClass } from './ui'

type Item = Pick<Turn, 'id' | 'prompt' | 'filters'> & { error?: string; result?: Result }
type Props = { subject: string; inventory: Book[]; homeCity?: string; onPreview: (book: Book) => void }
const starters = [
  { title: 'Operating systems', detail: 'Under ₹200 for 2 weeks', prompt: 'Find operating systems books under ₹200 for 2 weeks', Icon: Boxes },
  { title: 'Java backend', detail: 'Books for backend development', prompt: 'Recommend Java backend development books', Icon: Code2 },
  { title: 'Novels nearby', detail: 'Available around my city', prompt: 'Find available novels nearby', Icon: MapPin },
  { title: 'Machine learning', detail: 'For first-time learners', prompt: 'Find beginner-friendly machine learning books', Icon: GraduationCap },
  { title: 'Compare two books', detail: 'See costs side by side', prompt: 'Compare Clean Code and Python Crash Course for 7 days', Icon: Scale },
  { title: 'Lightly marked copies', detail: 'Minimal or no highlighting', prompt: 'Find copies with minimal highlighting', Icon: Highlighter },
]
const surface = 'rounded-2xl border border-rule bg-white'
const label = 'text-sm font-semibold text-forest'
const followups = ['Compare these results', 'Sort by lowest charges', 'What about for 7 days?']

function LibraryOrbits() {
  return <svg aria-hidden="true" viewBox="0 0 435 224" fill="none" className="absolute right-0 bottom-0 hidden h-full w-auto text-[#ddba79] sm:block">
    <defs><pattern id="concierge-dots" width="13" height="13" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="currentColor" opacity=".22"/></pattern></defs>
    <path fill="url(#concierge-dots)" d="M106 0h329v224H106z"/>
    <g stroke="currentColor" strokeWidth="1" opacity=".55">
      <circle cx="290" cy="112" r="100"/><circle cx="290" cy="112" r="82"/><circle cx="290" cy="112" r="118" strokeDasharray="2 6"/>
      <ellipse cx="288" cy="118" rx="133" ry="35" transform="rotate(-23 288 118)"/>
      <path d="M132 72v18m-9-9h18m241 65v20m-10-10h20M359 28v12m-6-6h12M195 170v10m-5-5h10"/>
    </g>
    <g stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round">
      <path fill="#173f35" d="M289 79c-22-17-44-19-70-12v72c27-7 49-3 70 13 23-16 47-20 71-13V67c-27-7-47-4-71 12Z"/>
      <path d="M289 79v73m-70-78-8 2v72c31-7 53-3 78 13 24-16 48-20 79-13V76l-8-2m-127 12c14-2 28 0 44 8m-44 5c14-2 28 0 44 8m-44 5c14-2 28 0 44 8m70-34c-15-2-28 0-44 8m44 5c-15-2-28 0-44 8m44 5c-15-2-28 0-44 8"/>
      <path fill="#ddba79" d="M290 31c0 10-5 15-15 15 10 0 15 5 15 15 0-10 5-15 15-15-10 0-15-5-15-15Z"/>
    </g>
  </svg>
}

function Breakdown({ match }: { match: Match }) {
  const { quote } = match
  return <dl className="mt-3 space-y-1 rounded-lg bg-paper p-2.5 text-sm">
    {[[`Rental · ${quote.days}d`, quote.rent], [`Platform fee (${percent(quote.borrowerBps)})`, quote.fee], ['Refundable deposit', quote.deposit], ['Total at pickup', quote.total]].map(([key, value], index) =>
      <div key={key} className={`flex flex-wrap justify-between gap-x-2 ${index === 3 ? 'border-t border-rule pt-1 font-bold text-forest' : 'text-muted'}`}><dt>{key}</dt><dd>{money(Number(value))}</dd></div>)}
  </dl>
}

function CompareTable({ matches }: { matches: Match[] }) {
  const rows: [string, (match: Match) => string][] = [
    ['Author', m => m.book.author], ['Edition', m => m.book.edition], ['Condition', m => m.book.condition],
    ['Highlighting', m => highlightingEvidence(m.book)], ['Pickup city', m => m.book.city],
    ['Pickup & return', m => `${dateText(m.quote.start)} – ${dateText(m.quote.end)} (${m.quote.days}d)`],
    ['Daily rent', m => money(m.quote.daily)], ['Rental subtotal', m => money(m.quote.rent)],
    ['Borrower platform fee', m => `${money(m.quote.fee)} (${percent(m.quote.borrowerBps)})`],
    ['Refundable deposit', m => money(m.quote.deposit)], ['Total at pickup', m => money(m.quote.total)],
  ]
  return <div className="mt-4 rounded-xl border border-rule bg-white p-3 sm:p-4">
    <table className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere]">
      <caption className="mb-2 text-left font-editorial text-xl font-semibold text-forest">Compare copies</caption>
      <thead><tr><th scope="col" className="w-[30%] px-1.5 py-2 text-muted">Details</th>{matches.map(m => <th className="px-1.5 py-2 text-forest" scope="col" key={m.book.id}><a className="inline-flex min-h-11 items-center underline" href={routeHref(listingPath(m.book))}>{m.book.title}</a></th>)}</tr></thead>
      <tbody>{rows.map(([name, value]) => <tr key={name} className="border-t border-rule"><th scope="row" className="px-1.5 py-2 align-top font-semibold text-forest">{name}</th>{matches.map(m => <td className="px-1.5 py-2 align-top" key={m.book.id}>{value(m)}</td>)}</tr>)}</tbody>
    </table>
    <p className="mt-2 text-sm text-muted">Pickup only. For a like-for-like quote, set one rental duration for both copies.</p>
  </div>
}

function Results({ matches, compare, preview }: { matches: Match[]; compare?: boolean; preview: Props['onPreview'] }) {
  const [selection, setSelection] = useState(() => compare ? matches.slice(0, 2).map(m => m.book.id) : [])
  const chosen = matches.filter(m => selection.includes(m.book.id))
  return <>
    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {matches.map(match => {
        const { book, quote } = match
        const marked = selection.includes(book.id)
        return <article key={book.id} className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-rule bg-white">
          <div className="relative h-36" style={{ background: book.tint }}><CssBook book={book}/><span className="absolute bottom-2 left-2"><Badge>Available for these dates</Badge></span></div>
          <div className="flex flex-1 flex-col p-3">
            <h4 className="font-editorial text-xl leading-snug font-semibold text-forest [overflow-wrap:anywhere]"><a className="inline-flex min-h-11 items-center hover:underline" href={routeHref(listingPath(book))}>{book.title}</a></h4>
            <p className="text-sm text-muted">{book.author} · {book.condition}</p>
            <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-sm text-muted"><MapPin size={14}/>{book.city}<span aria-hidden="true">·</span><strong className="text-forest">{money(quote.daily)} / day</strong></p>
            {'reason' in match && typeof match.reason === 'string' && <p className="mt-2 text-sm text-muted">{match.reason}</p>}
            <Breakdown match={match}/>
            <p className="mt-2 text-sm text-muted">{highlightingEvidence(book)}</p>
            <div className="mt-auto flex flex-wrap gap-1 pt-2">
              <Action variant="quiet" className="gap-1 px-2" aria-label={`Open 3D preview of ${book.title}`} onClick={() => preview(book)}><Boxes size={16}/> 3D preview</Action>
              <Action variant={marked ? 'primary' : 'secondary'} className="gap-1 px-2" aria-pressed={marked} aria-label={`Compare ${book.title} from ${book.city}`} onClick={() => setSelection(ids => ids.includes(book.id) ? ids.filter(id => id !== book.id) : [...ids.slice(-1), book.id])}><Scale size={16}/> Compare</Action>
            </div>
          </div>
        </article>
      })}
    </div>
    {chosen.length === 2 ? <CompareTable matches={chosen}/> : (chosen.length > 0 || compare) && <p role="status" className="mt-3 text-sm text-muted">{matches.length < 2 ? 'Only one available copy matches. Try a broader search to compare.' : 'Select one more copy to compare.'}</p>}
    <ActionLink className="mt-3" href={routeHref('/marketplace')}>Explore marketplace <ArrowUpRight size={16}/></ActionLink>
  </>
}

export default function Concierge({ subject, inventory, homeCity, onPreview }: Props) {
  const [draft, setDraft] = useState('')
  const [activeId, setActiveId] = useState<string>()
  const [budget, setBudget] = useState('')
  const [days, setDays] = useState('')
  const [city, setCity] = useState('')
  const [active, setActive] = useState<Item | null>(null)
  const [history, setHistory] = useState<Item[]>([])
  const [notice, setNotice] = useState('')
  const [validation, setValidation] = useState('')
  const [loading, setLoading] = useState(Boolean(subject))
  const [attempt, setAttempt] = useState(0)
  const controller = useRef<AbortController | null>(null)
  const answer = useRef<HTMLElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const selected = history.find(turn => turn.id === activeId) ?? history.at(-1)
  const result = selected?.result
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    if (!subject) return
    const abort = new AbortController()
    setLoading(true)
    void aiApi(subject).history(abort.signal).then(value => {
      if (!abort.signal.aborted) setHistory(value.turns)
    }).catch(error => {
      if (!abort.signal.aborted) setValidation(error instanceof Error ? error.message : 'Conversation history is unavailable.')
    }).finally(() => { if (!abort.signal.aborted) setLoading(false) })
    return () => abort.abort()
  }, [subject, attempt])

  async function run(prompt: string, filters: Filters, id: string = crypto.randomUUID()) {
    if (!subject || controller.current || loading) return
    const ctrl = new AbortController()
    const item = { id, prompt, filters }
    controller.current = ctrl
    setActive(item); setNotice('Checking marketplace inventory…')
    try {
      const response = await aiApi(subject).ask(prompt, filters, id, ctrl.signal)
      if (ctrl.signal.aborted) return
      const result = { ...response.result, matches: response.result.matches.map(match => {
        const book = inventory.find(book => book.id === match.book.id)
        return book ? { ...match, book: { ...match.book, inspection: book.inspection, image: book.image } } : match
      }) }
      setHistory(previous => [...previous.filter(item => item.id !== id), { ...response.turn, result }].slice(-16))
      setActiveId(id); setNotice(result.summary)
    } catch (error) {
      if (ctrl.signal.aborted) return
      setHistory(previous => [...previous.filter(value => value.id !== id), { ...item, error: error instanceof Error ? error.message : 'AI is unavailable.' }].slice(-16))
      setActiveId(id)
    } finally {
      if (controller.current === ctrl) { controller.current = null; setActive(null) }
    }
  }
  function send(prompt: string) {
    if (!subject) { setValidation('Sign in to ask the concierge.'); return }
    if (controller.current || loading) return
    const value = prompt.trim()
    if (!value) { setValidation('Enter a question or choose a suggested prompt.'); input.current?.focus(); return }
    if ((budget && (!Number.isFinite(Number(budget)) || Number(budget) < 0 || Number(budget) > 100_000)) ||
      (days && (!Number.isInteger(Number(days)) || Number(days) < 1 || Number(days) > 60))) {
      setValidation('Enter a budget from ₹0 to ₹1,00,000 and a duration from 1 to 60 days.'); return
    }
    setDraft(''); setValidation('')
    void run(value, { budgetPaise: budget === '' ? undefined : toPaise(Number(budget)), days: days === '' ? undefined : Number(days), city: city || undefined })
  }
  async function clear() {
    try { await aiApi(subject).clear(); setHistory([]); setActiveId(undefined); setNotice('Conversation deleted.') }
    catch (error) { setValidation(error instanceof Error ? error.message : 'Could not delete this conversation.') }
  }
  function stop() {
    controller.current?.abort(); controller.current = null; setActive(null); setNotice('Response stopped.'); input.current?.focus()
  }
  const submit = (event: FormEvent) => { event.preventDefault(); send(draft) }
  const current = active ?? selected
  const cities = [...new Set(inventory.map(book => book.city).filter(Boolean))].sort()
  const criteria = current?.filters
  return <div className={`${pageWidth} py-5 sm:py-8`}>
    <header className="relative isolate overflow-hidden rounded-2xl bg-forest px-5 py-7 text-paper sm:px-8 sm:py-9 lg:px-10">
      <LibraryOrbits/>
      <div className="relative max-w-xl sm:max-w-[58%]">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold tracking-[.16em] text-[#f1d6a3] uppercase"><Sparkles size={17}/> The BookMate reading room</p>
        <h1 className="mt-2 font-editorial text-4xl leading-tight font-semibold tracking-tight sm:text-5xl lg:text-6xl">AI Concierge</h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed sm:text-base">Tell me what you’d like to read, what you can spend, and how long you need it. I’ll look for a copy you can actually borrow.</p>
        <div className="mt-4 flex flex-wrap gap-2 text-sm"><span className="rounded-full bg-[#f3dfb7] px-3 py-1 font-semibold text-ink">Amazon Bedrock</span><span className="rounded-full border border-paper/50 px-3 py-1">BookMate inventory only</span></div>
      </div>
    </header>
    <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_19rem]">
      <section className={`${surface} min-w-0`} aria-labelledby="concierge-chat">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-2 sm:px-6">
          <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full bg-mosswash text-forest"><Sparkles size={19}/></span><div><h2 id="concierge-chat" className="font-editorial text-xl font-semibold text-forest">Discovery desk</h2><p className="text-sm text-muted">Answers grounded in marketplace listings</p></div></div>
          <Action variant="quiet" disabled={!history.length || Boolean(active)} onClick={() => void clear()}><Plus size={17}/> New chat</Action>
        </div>
        <section ref={answer} tabIndex={-1} aria-label="Current conversation" className="p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest sm:p-6">
          {loading && <p role="status" className="text-sm text-muted">Loading conversation history…</p>}
          {!subject && <ActionLink href="#/signin?next=%2Fconcierge" className="mb-3">Sign in to use AI Concierge</ActionLink>}
          {!current ? <>
            <div className="rounded-xl border border-rule bg-paper p-4 sm:p-6"><p className="text-sm font-semibold text-forest">Your next read starts here</p><h3 className="mt-2 font-editorial text-2xl font-semibold text-forest sm:text-3xl">What are you looking for?</h3><p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">Ask in your own words, or try a prompt below. I can find available copies, check costs, and compare listings side by side.</p></div>
            <h3 className="mt-5 mb-2 text-sm font-bold text-forest">Suggested prompts</h3>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{starters.map(({ title, detail, prompt, Icon }) => <button key={title} type="button" className="group flex min-h-16 items-center gap-2.5 rounded-xl border border-rule p-2.5 text-left hover:border-forest/40 hover:bg-mosswash" onClick={() => send(prompt)}>
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-mosswash text-forest"><Icon size={18}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-forest">{title}</span><span className="block text-sm text-muted">{detail}</span></span><ArrowUpRight size={15} className="shrink-0 text-forest"/>
            </button>)}</div>
          </> : <>
            <p className="ml-auto w-fit max-w-full rounded-xl rounded-tr-sm bg-forest px-4 py-3 text-sm text-white [overflow-wrap:anywhere]">{current.prompt}</p>
            {criteria && (criteria.days !== undefined || criteria.budgetPaise !== undefined || criteria.city) && <p className="mt-2 text-right text-sm text-muted">{[criteria.days !== undefined && `${criteria.days} days`, criteria.budgetPaise !== undefined && `${money(criteria.budgetPaise)} ${criteria.perDay ? 'per day' : 'max rental charges'}`, criteria.city].filter(Boolean).join(' · ')}</p>}
            <div className="mt-5 flex items-center gap-2 text-sm font-semibold text-forest"><Sparkles size={17}/> BookMate Concierge <Badge>AI-assisted</Badge></div>
            {active ? <p aria-hidden="true" className="mt-2 min-h-12 text-sm leading-relaxed text-muted">Checking marketplace inventory…<span className="ml-1 inline-block size-1.5 rounded-full bg-forest motion-safe:animate-pulse"/></p> :
              current.error ? <div className="mt-2 rounded-lg border border-rule bg-paper p-4"><p className={label}>{current.error}</p><p className="mt-1 text-sm text-muted">Your question is still here. Try the same request again.</p><Action className="mt-3" variant="secondary" onClick={() => void run(current.prompt, current.filters, current.id)}><RotateCcw size={16}/> Retry response</Action></div> :
              result ? <><p className="mt-2 text-sm leading-relaxed text-muted">{result.summary}</p>
                {result.matches.length > 0 ? <Results key={current.id} matches={result.matches} compare={criteria?.compare} preview={onPreview}/> : <ActionLink className="mt-2" href={routeHref('/marketplace')}>Browse marketplace <ArrowUpRight size={16}/></ActionLink>}
                <div className="mt-3 flex flex-wrap gap-2" aria-label="Follow-up prompts">{(result.matches.length ? followups : ['Show all available books', 'What about for 7 days?']).map(prompt => <Action key={prompt} variant="secondary" onClick={() => send(prompt)}>{prompt} <ArrowRight size={14}/></Action>)}</div></> : <Action className="mt-2" variant="secondary" onClick={() => void run(current.prompt, current.filters, current.id)}>Check saved results</Action>}
          </>}
        </section>
        <form id="concierge-compose" noValidate onSubmit={submit} className="border-t border-rule bg-paper/60 p-4 sm:p-6">
          <label className={label} htmlFor="concierge-question">Ask the concierge</label>
          <div className="mt-2 flex flex-wrap items-end gap-2 sm:flex-nowrap"><textarea ref={input} id="concierge-question" value={draft} onChange={event => { setDraft(event.target.value); setValidation('') }} rows={2} maxLength={600} placeholder="e.g. Compare two fiction books for a week" className={`${fieldClass} min-w-0 flex-1 py-2.5`} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(draft) } }}/>
          {active ? <Action variant="secondary" onClick={stop}>Stop response</Action> : <Action type="submit" disabled={!subject || loading}><Send size={17}/> Send</Action>}</div>
          {validation && <p role="alert" className="mt-2 text-sm font-semibold text-[#813d30]">{validation}</p>}
          <p className="mt-2 text-sm text-muted">Enter to send · Shift + Enter for a new line. Quotes are estimates; confirm dates on the listing.</p>
        </form>
        <p role="status" className="sr-only">{notice}</p>
      </section>
      <aside className="space-y-3">
        <section className={`${surface} p-4`} aria-labelledby="concierge-preferences">
          <h2 id="concierge-preferences" className="flex items-center gap-2 font-editorial text-xl font-semibold text-forest"><SlidersHorizontal size={18}/> Search preferences</h2>
          <p className="mt-1 text-sm text-muted">Optional defaults for your next question. Details in your question take priority.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
            <label className={label}>Rental budget (₹)<input className={`${fieldClass} mt-1`} type="number" min="0" max="1000000" step=".01" placeholder="No limit" value={budget} onChange={event => setBudget(event.target.value)}/></label>
            <label className={label}>Rental duration (days)<input className={`${fieldClass} mt-1`} type="number" min="1" max="60" placeholder="Copy minimum" value={days} onChange={event => setDays(event.target.value)}/></label>
            <label className={label}>Pickup city<select className={`${fieldClass} mt-1`} value={city} onChange={event => setCity(event.target.value)}><option value="">{homeCity ? `Any city · nearby: ${homeCity}` : 'Any city'}</option>{cities.map(location => <option key={location}>{location}</option>)}</select></label>
          </div>
          <p className="mt-2 text-sm text-muted">Budget includes rent and the borrower platform fee. Refundable deposit is separate.</p>
          {selected && <Action className="mt-2" variant="secondary" disabled={Boolean(active)} onClick={() => send(selected.prompt)}>Apply to last question <ArrowDown size={15}/></Action>}
        </section>
        <section className={`${surface} p-4`} aria-labelledby="concierge-history">
          <h2 id="concierge-history" className="flex items-center gap-2 font-editorial text-xl font-semibold text-forest"><Clock3 size={18}/> Conversation history</h2>
          {history.length ? <ol className="mt-2 max-h-64 overflow-y-auto">{[...history].reverse().map(turn => <li key={turn.id}><Action variant="quiet" disabled={Boolean(active)} aria-current={turn.id === selected?.id ? 'true' : undefined} className={`w-full justify-start text-left [overflow-wrap:anywhere] ${turn.id === selected?.id ? 'bg-mosswash' : ''}`} onClick={() => { setActiveId(turn.id); answer.current?.scrollIntoView({ block: 'nearest' }); answer.current?.focus({ preventScroll: true }) }}>{turn.prompt}</Action></li>)}</ol> : <p className="mt-2 text-sm text-muted">Your questions will appear here.</p>}
          <p className="mt-2 text-sm text-muted">Your account keeps up to 16 recent questions for 30 days. New chat deletes saved history.</p>
        </section>
        <section className="rounded-2xl border border-rule bg-mosswash p-4">
          <h2 className="flex items-center gap-2 font-editorial text-xl font-semibold text-forest"><BookOpen size={18}/> Lending a book?</h2>
          <p className="mt-1 text-sm text-muted">Get help drafting your listing and find a suggested daily rate based on comparable copies.</p>
          <ActionLink className="mt-2" href={routeHref('/account/list-a-book')}>Open listing assistant <ArrowUpRight size={16}/></ActionLink>
        </section>
        {validation && subject && <Action variant="quiet" onClick={() => { setValidation(''); setAttempt(value => value + 1) }}>Reload history</Action>}
      </aside>
    </div>
  </div>
}

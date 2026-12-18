import { ArrowRight, ArrowUpRight, BookOpen, ChevronDown, Clock3, Code2, GraduationCap, Heart, LayoutGrid, List, MapPin, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ReaderProfile } from './authService'
import { catalog, categories, cities, defaultFilters, distanceFrom, inr, sortOptions, type Book, type CatalogQuery, type Category, type MarketFilters, type MarketSort } from './catalog'
import MarketBookCard, { type MarketActions } from './MarketBookCard'
import { Action, ActionLink, pageWidth, routeHref } from './publicUi'
import { Dialog, Empty, ErrorState, fieldClass, IconButton, Skeleton } from './ui'

const categoryNav = ['All books', 'Academics', 'Fiction', 'Programming', 'Competitive Exams', 'Business', 'Self-development', 'Literature', 'Non-fiction'] as const
const icons = [LayoutGrid, GraduationCap, BookOpen, Code2, GraduationCap]
const pageSize = 6
const fieldLabel = 'block text-sm font-semibold text-forest'
const marketGrid = 'grid grid-cols-1 gap-4 min-[500px]:grid-cols-2 xl:grid-cols-3'
const filterLabels: Record<keyof MarketFilters, string> = { category: 'Category', genre: 'Genre', subject: 'Academic subject', priceMin: 'Minimum daily price', priceMax: 'Maximum daily price', depositMin: 'Minimum deposit', depositMax: 'Maximum deposit', condition: 'Condition', language: 'Language', edition: 'Edition', binding: 'Format', city: 'City', university: 'Campus', days: 'Rental duration', availability: 'Availability', rating: 'Lender rating', verified: 'Verified lenders', free: 'Free lending' }

function ShelfDrawing() {
  return <svg aria-hidden="true" viewBox="0 0 430 230" fill="none" className="pointer-events-none absolute -right-7 -bottom-9 hidden h-[103%] w-auto text-gold md:block lg:right-0 lg:bottom-0">
    <g stroke="currentColor" strokeWidth="1" opacity=".68">
      <path d="M73 181a134 134 0 0 1 268 0M95 181a112 112 0 0 1 224 0M35 186h368m-344 8h316m-277 8h232"/>
      <path d="M142 173v-63l35-6 8 6v63m-43-63 10 8v55m0-55 33-8m-25 18 18-4m-18 11 18-4m7 42v-91l36-7 8 6v92m-44-91 10 7v84m0-84 34-8m-26 24 20-4m-20 11 20-4m-20 11 14-3m12 57V53l44-11 9 8v123m-53-120 11 9v111m0-111 42-12m-34 25 26-7m-26 14 26-7m-26 14 18-5m17 32 27-12 25 68m-52-56 11 3 24 53m-24-53 16-15m-10 25 12-6m-8 13 12-6"/>
      <path d="M109 47v18m-9-9h18m211-22v26m-13-13h26m17 41v14m-7-7h14M62 113v14m-7-7h14m296 17v16m-8-8h16"/>
    </g>
  </svg>
}

function MarketSearch({ value, recent, onSubmit, onClear }: { value: string; recent: string[]; onSubmit: (value: string) => void; onClear: () => void }) {
  const [draft, setDraft] = useState(value)
  const [expanded, setExpanded] = useState(false)
  const [active, setActive] = useState(-1)
  const input = useRef<HTMLInputElement>(null)
  const justSubmitted = draft === value
  const options = draft.trim() && !justSubmitted ? catalog.suggest(draft).map(item => ({ value: item.title, caption: item.author })) : recent.map(term => ({ value: term, caption: '' }))
  const open = expanded && options.length > 0
  function commit(term: string) {
    setDraft(term.trim()); setExpanded(false); setActive(-1); onSubmit(term)
  }
  return <form role="search" className="relative z-20 mt-5 max-w-[690px]" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false) }} onSubmit={event => { event.preventDefault(); commit(open && active >= 0 ? options[active].value : draft) }}>
    <div className="flex min-w-0 items-center gap-1.5 rounded-lg bg-white p-1.5 text-ink shadow-sm focus-within:ring-2 focus-within:ring-gold sm:gap-2">
      <Search size={21} className="ml-2 shrink-0 text-forest" aria-hidden="true"/>
      <input ref={input} role="combobox" aria-label="Search for books" aria-autocomplete="list" aria-expanded={open} aria-controls={open ? 'market-search-options' : undefined} aria-activedescendant={open && active >= 0 ? `market-search-option-${active}` : undefined}
        autoComplete="off" value={draft} placeholder="Title, author, ISBN, subject or keyword" className="min-h-11 min-w-0 flex-1 text-sm placeholder:text-muted"
        onFocus={() => setExpanded(true)} onChange={event => { setDraft(event.target.value); setExpanded(true); setActive(-1) }}
        onKeyDown={event => {
          if (event.key === 'Escape') { setExpanded(false); setActive(-1); event.preventDefault() }
          if (options.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault(); setExpanded(true)
            setActive(current => event.key === 'ArrowDown' ? (current + 1) % options.length : current <= 0 ? options.length - 1 : current - 1)
          }
        }}/>
      {draft && <IconButton label="Clear book search" onClick={() => { commit(''); input.current?.focus() }}><X size={17}/></IconButton>}
      <button type="submit" className="min-h-11 shrink-0 rounded-md bg-gold px-3 text-sm font-bold text-ink transition-colors hover:bg-[#d8b779] sm:px-5">Search</button>
    </div>
    {open && <div className="absolute inset-x-0 top-full mt-2 rounded-lg border border-rule bg-white text-ink shadow-xl">
      <div className="flex min-h-11 items-center justify-between gap-2 border-b border-rule px-3.5"><p className="text-sm font-semibold text-forest">{justSubmitted || !draft.trim() ? 'Recent searches' : 'Suggested books'}</p>
        {(justSubmitted || !draft.trim()) && <button type="button" onClick={onClear} className="min-h-11 text-sm font-semibold text-forest hover:underline">Clear history</button>}
      </div>
      <div id="market-search-options" role="listbox" aria-label="Book search suggestions">
        {options.map((option, index) => <div id={`market-search-option-${index}`} key={option.value} role="option" aria-selected={active === index} className={`flex min-h-11 cursor-pointer items-center gap-2.5 px-3.5 py-2 text-sm hover:bg-mosswash ${active === index ? 'bg-mosswash' : ''}`} onMouseDown={event => event.preventDefault()} onClick={() => commit(option.value)}>
          {option.caption ? <BookOpen size={16} className="shrink-0 text-forest"/> : <Clock3 size={16} className="shrink-0 text-forest"/>}<span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{option.value}</span>{option.caption && <span className="text-muted">{option.caption}</span>}
        </div>)}
      </div>
    </div>}
  </form>
}

function FilterSelect({ label, value, values, onChange }: { label: string; value: string; values: readonly (string | [string, string])[]; onChange: (value: string) => void }) {
  return <label className={fieldLabel}>{label}<select className={`${fieldClass} mt-1.5 block`} value={value} onChange={event => onChange(event.target.value)}>
    {values.map(option => { const [key, title] = typeof option === 'string' ? [option, option] : option; return <option key={key} value={key}>{title}</option> })}
  </select></label>
}

function Range({ label, start, end, setStart, setEnd }: { label: string; start: string; end: string; setStart: (value: string) => void; setEnd: (value: string) => void }) {
  return <fieldset><legend className={`${fieldLabel} mb-1.5`}>{label}</legend><div className="grid grid-cols-2 gap-2">
    <input type="number" aria-label={`${label} minimum`} min={0} className={fieldClass} placeholder="Min ₹" value={start} onChange={event => setStart(event.target.value)}/>
    <input type="number" aria-label={`${label} maximum`} min={0} className={fieldClass} placeholder="Max ₹" value={end} onChange={event => setEnd(event.target.value)}/>
  </div></fieldset>
}

function FilterGroup({ title, expanded = false, children }: { title: string; expanded?: boolean; children: ReactNode }) {
  return <details className="group border-t border-rule" open={expanded || undefined}>
    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold text-forest [&::-webkit-details-marker]:hidden">{title}<ChevronDown size={16} className="group-open:rotate-180"/></summary>
    <div className="space-y-3 pb-4">{children}</div>
  </details>
}

function Filters({ filters: f, update, inventory }: { filters: MarketFilters; update: <K extends keyof MarketFilters>(key: K, value: MarketFilters[K]) => void; inventory: Book[] }) {
  const values = (key: 'genre' | 'subject' | 'condition' | 'language' | 'edition' | 'city' | 'university', list = inventory) => Array.from(new Set(list.map(book => book[key]).filter(Boolean))).sort()
  const select = (key: 'genre' | 'subject' | 'condition' | 'language' | 'edition' | 'binding' | 'city' | 'university' | 'days' | 'availability' | 'rating', empty: string, options: (string | [string, string])[]) =>
    <FilterSelect label={filterLabels[key]} value={f[key]} values={[[ '', empty], ...options]} onChange={value => update(key, value)}/>
  return <>
    <FilterGroup title="Category & subject" expanded>
      <FilterSelect label="Category" values={categories} value={f.category} onChange={value => update('category', value as Category)}/>
      {select('genre', 'All genres', values('genre'))}
      {select('subject', 'All subjects', values('subject'))}
    </FilterGroup>
    <FilterGroup title="Price & deposit" expanded>
      <Range label="Daily rental price" start={f.priceMin} end={f.priceMax} setStart={value => update('priceMin', value)} setEnd={value => update('priceMax', value)}/>
      <Range label="Security deposit" start={f.depositMin} end={f.depositMax} setStart={value => update('depositMin', value)} setEnd={value => update('depositMax', value)}/>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium"><input type="checkbox" className="size-4 accent-forest" checked={f.free} onChange={event => update('free', event.target.checked)}/> Free lending only</label>
    </FilterGroup>
    <FilterGroup title="Book details">
      {select('condition', 'All conditions', values('condition'))}{select('language', 'All languages', values('language'))}
      {select('edition', 'All editions', values('edition'))}{select('binding', 'All formats', ['Hardcover', 'Paperback'])}
    </FilterGroup>
    <FilterGroup title="Pickup & availability">
      {select('city', 'All cities', values('city'))}
      {select('university', 'All campuses', values('university', f.city ? inventory.filter(book => book.city === f.city) : inventory))}
      {select('days', 'Any rental duration', [['1', '1 day'], ['3', '3 days'], ['7', '1 week'], ['14', '2 weeks'], ['21', '3 weeks'], ['30', '30 days']])}
      {select('availability', 'Any availability', ['Available', 'On loan'])}
    </FilterGroup>
    <FilterGroup title="Lender preferences">
      {select('rating', 'Any rating', [['4', '4.0 stars and above'], ['4.5', '4.5 stars and above'], ['4.8', '4.8 stars and above'], ['5', '5.0 stars']])}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium"><input type="checkbox" className="size-4 accent-forest" checked={f.verified} onChange={event => update('verified', event.target.checked)}/> Verified lenders only</label>
    </FilterGroup>
  </>
}

function useListings(query: CatalogQuery, invalid: boolean) {
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState(() => ({ query, books: catalog.search(query), error: '', retry: 0 }))
  const loading = result.query !== query || result.retry !== retry
  useEffect(() => {
    if (!loading || invalid) return
    const controller = new AbortController()
    catalog.load(query, controller.signal).then(books => setResult({ query, books, error: '', retry })).catch(() => {
      if (!controller.signal.aborted) setResult({ query, books: [], error: 'Listings couldn’t be loaded. Try again to refresh the marketplace.', retry })
    })
    return () => controller.abort()
  }, [query, retry, loading, invalid])
  return { ...result, loading, retryLoad: () => setRetry(value => value + 1) }
}

function jump(id: string) {
  const target = document.getElementById(id)
  target?.scrollIntoView({ block: 'start' })
  target?.focus({ preventScroll: true })
}

function suggestionsFor(books: Book[], profile: ReaderProfile | null, actions: MarketActions, viewed: Book[]) {
  const interests = new Map<Book['category'], number>()
  profile?.categories.forEach(category => interests.set(category, 5))
  viewed.forEach(book => interests.set(book.category, (interests.get(book.category) ?? 0) + 2))
  books.filter(book => actions.saved.has(book.id)).forEach(book => interests.set(book.category, (interests.get(book.category) ?? 0) + 3))
  const known = new Set([...viewed, ...books.filter(book => actions.saved.has(book.id))].map(book => book.workId))
  const terms = profile?.interests.toLowerCase().match(/\p{L}{4,}/gu) ?? []
  const rank = (book: Book) => (interests.get(book.category) ?? 0) + (profile?.city === book.city ? 3 : 0)
    + terms.filter(term => `${book.title} ${book.keywords} ${book.genre} ${book.category}`.toLowerCase().includes(term)).length * 2 + book.popularity / 100
  const candidates = books.filter(book => !known.has(book.workId) && book.availability === 'Available').sort((a, b) => rank(b) - rank(a))
  return { personalized: interests.size > 0 || Boolean(profile?.city), books: candidates.filter((book, index) => index === candidates.findIndex(other => other.workId === book.workId)).slice(0, 3) }
}

export default function Marketplace({ actions, search, onSearch, initialCategory, recentSearches, clearHistory, viewed, profile, promoted }: { actions: MarketActions; search: string; onSearch: (value: string) => void; initialCategory: Category; recentSearches: string[]; clearHistory: () => void; viewed: Book[]; profile: ReaderProfile | null; promoted: ReadonlySet<string> }) {
  const [filters, setFilters] = useState<MarketFilters>({ ...defaultFilters, category: initialCategory })
  const [sort, setSort] = useState<MarketSort>('relevance')
  const [origin, setOrigin] = useState(profile?.city && cities.includes(profile.city) ? profile.city : 'Bengaluru')
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [limit, setLimit] = useState(pageSize)
  const [drawer, setDrawer] = useState(false)
  const query = useMemo(() => ({ text: search, filters, sort, origin }), [search, filters, sort, origin])
  const badRange = (min: string, max: string) => [min, max].some(value => Number(value) < 0) || Boolean(min && max && Number(min) > Number(max))
  const invalid = badRange(filters.priceMin, filters.priceMax) || badRange(filters.depositMin, filters.depositMax)
  const { books, loading, error, retryLoad } = useListings(query, invalid)
  const isPromoted = (book: Book) => book.availability === 'Available' && !book.paused && promoted.has(book.id)
  const ordered = sort === 'relevance' ? [...books].sort((a, b) => Number(isPromoted(b)) - Number(isPromoted(a))) : books
  const inventory = catalog.list()
  const recommended = suggestionsFor(inventory, profile, actions, viewed)
  const active = (Object.keys(filters) as (keyof MarketFilters)[]).filter(key => filters[key] !== defaultFilters[key])
  const update = <K extends keyof MarketFilters>(key: K, value: MarketFilters[K]) => {
    setLimit(pageSize)
    setFilters(current => ({ ...current, [key]: value, ...(key === 'city' ? { university: '' } : {}) }))
  }
  const reset = () => { setFilters(defaultFilters); setLimit(pageSize) }
  const resetSearch = () => { reset(); onSearch(''); setSort('relevance') }
  const filterPanel = <Filters filters={filters} update={update} inventory={inventory}/>
  const cardsClass = view === 'grid' ? marketGrid : 'grid gap-3'
  const searchTerm = search.trim()
  return <div className={`${pageWidth} pb-12`}>
    <nav aria-label="Breadcrumb" className="flex min-h-12 items-center gap-2 text-sm text-muted"><ActionLink href={routeHref('/')} className="font-medium">Home</ActionLink><span aria-hidden="true">/</span><span aria-current="page">Marketplace</span></nav>
    <section aria-labelledby="market-title" className="relative isolate rounded-xl bg-forest px-5 py-6 text-paper sm:px-8 sm:py-8 lg:px-10">
      <div className="absolute inset-0 -z-10 overflow-hidden rounded-xl"><ShelfDrawing/></div>
      <div className="flex items-start justify-between gap-3">
        <div><p className="flex items-center gap-2 text-xs font-bold tracking-[.18em] text-[#f0d39f] uppercase"><BookOpen size={16}/> The community bookshelf</p>
          <h1 id="market-title" className="mt-2 font-editorial text-[clamp(2rem,4.4vw,3.65rem)] leading-tight font-semibold tracking-tight">Book Marketplace</h1>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-paper sm:text-base">Find your next read and borrow it from a real reader.</p>
        </div>
        <a href={routeHref('/account/bookshelf?tab=Wishlist')} className="hidden min-h-11 shrink-0 items-center gap-2 rounded-md border border-paper/40 bg-forest px-3 text-sm font-semibold hover:bg-[#245548] sm:inline-flex"><Heart size={16}/> Wishlist <span className="rounded-full bg-paper px-1.5 text-xs font-bold text-forest">{actions.saved.size}</span></a>
      </div>
      <MarketSearch key={search === '' ? 'empty-search' : 'market-search'} value={search} recent={recentSearches} onSubmit={term => { setLimit(pageSize); onSearch(term.trim()) }} onClear={clearHistory}/>
    </section>
    <nav aria-label="Marketplace categories" className="mt-4 flex flex-wrap gap-2 border-b border-rule pb-4">
      {categoryNav.map((item, index) => { const Icon = icons[index]; const selected = filters.category === item; return <button type="button" key={item} aria-pressed={selected} onClick={() => update('category', item)} className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-semibold transition-colors ${selected ? 'border-forest bg-forest text-white' : 'border-rule bg-white/55 text-forest hover:border-forest/40 hover:bg-mosswash'}`}>{Icon && <Icon size={16} aria-hidden="true"/>}{item === 'Competitive Exams' ? 'Exam prep' : item}</button> })}
    </nav>
    <div className="mt-5 grid items-start gap-5 md:grid-cols-[200px_minmax(0,1fr)] lg:grid-cols-[230px_minmax(0,1fr)] xl:grid-cols-[248px_minmax(0,1fr)] xl:gap-6">
      <aside aria-label="Marketplace filters" className="hidden min-w-0 rounded-xl border border-rule bg-white/65 px-4 md:block">
        <div className="flex min-h-14 items-center justify-between gap-1"><h2 className="inline-flex items-center gap-2 font-editorial text-xl font-semibold text-forest"><SlidersHorizontal size={17}/> Filters</h2><button type="button" onClick={reset} className="min-h-11 text-sm font-semibold text-forest hover:underline">Clear all</button></div>{filterPanel}
      </aside>
      <section aria-labelledby="results-title" className="min-w-0">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2.5">
          <div className="min-w-0"><h2 id="results-title" className="font-editorial text-3xl font-semibold tracking-tight text-forest">{searchTerm ? 'Search results' : 'Explore the shelves'}</h2>
            <p role="status" className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">{invalid ? 'Check your filter ranges' : loading ? 'Updating listings…' : error ? 'Listings unavailable' : `${books.length} ${books.length === 1 ? 'listing' : 'listings'} found${searchTerm ? ` for “${searchTerm}”` : ''}`}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Action variant="secondary" onClick={() => setDrawer(true)} aria-haspopup="dialog" className="md:hidden"><SlidersHorizontal size={16}/> Filters{active.length > 0 && ` (${active.length})`}</Action>
            <ActionLink variant="secondary" href={routeHref('/account/bookshelf?tab=Wishlist')} className="sm:hidden"><Heart size={16}/> Wishlist ({actions.saved.size})</ActionLink>
            <label className="flex items-center gap-2 text-sm text-muted"><span className="sr-only sm:not-sr-only">Sort by</span><select aria-label="Sort by" value={sort} onChange={event => { setSort(event.target.value as MarketSort); setLimit(pageSize) }} className={`${fieldClass} w-auto max-w-full`}>{sortOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <div role="group" aria-label="Result layout" className="flex rounded-md border border-rule bg-white">
              <IconButton label="Grid view" aria-pressed={view === 'grid'} onClick={() => setView('grid')} className={`rounded-l-md rounded-r-none ${view === 'grid' ? 'bg-mosswash' : ''}`}><LayoutGrid size={17}/></IconButton>
              <IconButton label="List view" aria-pressed={view === 'list'} onClick={() => setView('list')} className={`rounded-l-none rounded-r-md ${view === 'list' ? 'bg-mosswash' : ''}`}><List size={19}/></IconButton>
            </div>
          </div>
        </div>
        {sort === 'distance' && <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted"><MapPin size={17}/><label className="flex flex-wrap items-center gap-2">Approximate distance from <select className={`${fieldClass} w-auto`} value={origin} onChange={event => { setOrigin(event.target.value); setLimit(pageSize) }}>{cities.slice(1).map(city => <option key={city}>{city}</option>)}</select></label></div>}
        {active.length > 0 && <div aria-label="Active filters" className="mb-4 flex flex-wrap gap-2">{active.map(key => {
          const value = filters[key]
          const label = typeof value === 'boolean' ? filterLabels[key] : `${filterLabels[key]}: ${key === 'days' ? `${value} days` : key.includes('Min') || key.includes('Max') ? inr.format(Number(value)) : value}`
          return <button type="button" key={key} aria-label={`Remove filter ${label}`} onClick={() => update(key, defaultFilters[key])} className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-md bg-mosswash px-3 text-left text-sm font-medium text-forest">{label}<X size={14} className="shrink-0"/></button>
        })}</div>}
        {invalid ? <ErrorState message="Enter a non-negative range whose minimum isn’t greater than its maximum." onRetry={() => setFilters(current => ({ ...current, priceMin: '', priceMax: '', depositMin: '', depositMax: '' }))}/> :
          loading ? <div className={cardsClass} aria-busy="true">{Array.from({ length: view === 'grid' ? 3 : 2 }, (_, index) => <Skeleton key={index} label="Loading listings"/>)}</div> :
          error ? <ErrorState message={error} onRetry={retryLoad}/> :
          books.length ? <><div className={cardsClass}>{ordered.slice(0, limit).map(book => <MarketBookCard key={book.id} book={book} actions={actions} list={view === 'list'} promoted={isPromoted(book)} distanceKm={sort === 'distance' ? distanceFrom(book, origin) : undefined}/>)}</div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted">Showing {Math.min(limit, books.length)} of {books.length} listings</p>{limit < books.length && <Action variant="secondary" onClick={() => setLimit(current => current + pageSize)}>Load more <ChevronDown size={17}/></Action>}</div></> :
          <Empty title="No listings found"><p>Try a broader search or remove a filter to find more copies.</p><Action variant="secondary" className="mt-3" onClick={resetSearch}>Clear search and filters</Action></Empty>}
      </section>
    </div>
    <div className="mt-10 flex flex-wrap gap-2 border-t border-rule pt-4">
      <Action variant="quiet" className="-ml-4" onClick={() => jump('recommended-market')}><Sparkles size={16}/> Recommendations <ArrowUpRight size={15}/></Action>
      <Action variant="quiet" onClick={() => jump('recent-market')}><Clock3 size={16}/> Recently viewed <ArrowUpRight size={15}/></Action>
    </div>
    <section id="recommended-market" tabIndex={-1} aria-labelledby="recommended-title" className="mt-4 scroll-m-5">
      <h2 id="recommended-title" className="font-editorial text-3xl font-semibold tracking-tight text-forest">{recommended.personalized ? 'Picked for you' : 'Popular with readers'}</h2>
      <p className="mt-2 text-sm text-muted">{recommended.personalized ? 'Based on your reading interests, location, and activity in this session.' : 'Explore a few popular copies. Your views and wishlist will shape these picks.'}</p>
      {recommended.books.length ? <div className={`mt-4 ${marketGrid}`}>{recommended.books.map(book => <MarketBookCard key={book.id} book={book} actions={actions} compact/>)}</div> : <div className="mt-4"><Empty title="You’ve explored this shelf">New recommendations will appear when more copies are listed.</Empty></div>}
    </section>
    <section id="recent-market" tabIndex={-1} aria-labelledby="recent-title" className="mt-9 scroll-m-5">
      <h2 id="recent-title" className="font-editorial text-3xl font-semibold tracking-tight text-forest">Recently viewed</h2>
      <div className="mt-4">{viewed.length ? <div className={marketGrid}>{viewed.slice(0, 3).map(book => <MarketBookCard key={book.id} book={book} actions={actions} compact/>)}</div> : <Empty title="Nothing viewed yet">Open a quick view to keep a copy handy here. <button type="button" className="inline-flex min-h-11 items-center gap-1 font-semibold text-forest hover:underline" onClick={() => { document.getElementById('market-title')?.scrollIntoView(); document.querySelector<HTMLInputElement>('[aria-label="Search for books"]')?.focus({ preventScroll: true }) }}>Find a book <ArrowRight size={15}/></button></Empty>}</div>
    </section>
    {drawer && <Dialog drawer title="Filters" onClose={() => setDrawer(false)}>
      <div className="mb-2 flex items-center justify-between gap-2"><span className="text-sm text-muted">{active.length} active {active.length === 1 ? 'filter' : 'filters'}</span><Action variant="quiet" onClick={reset}>Clear all</Action></div>
      {filterPanel}<div className="sticky bottom-0 border-t border-rule bg-paper py-3"><Action className="w-full" onClick={() => setDrawer(false)}>Show results <ArrowRight size={16}/></Action></div>
    </Dialog>}
  </div>
}

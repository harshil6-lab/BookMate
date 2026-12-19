import { ArrowRight, BookOpen, Layers, Plus, Sparkles, Target } from 'lucide-react'
import { useState } from 'react'
import type { ReaderProfile } from './authService'
import { categories, inr, type Book, type ListingDraft } from './catalog'
import { dateKey, listingPath } from './listingDetails'
import MarketBookCard, { type MarketActions } from './MarketBookCard'
import { Action, ActionLink, Field, routeHref } from './publicUi'
import { Badge, Confirmation, DataTable, Dialog, Empty, ErrorState, fieldClass } from './ui'
import { description, FilterLinks, Panel, sectionHeading, surface } from './ReaderDashboard'
import { inCustody, listingHasOpenRental, listingTab, listingTabs, monthBins, readingStatuses, type ReadingEntry, type ReadingStatus } from './readerData'
import type { Rental } from './rentalLifecycle'
import type { WizardDraft } from './listingServices'
import { money } from './money'

const tabs = (route: string, name: string) => routeHref(`/account/${route}?tab=${encodeURIComponent(name)}`)
const titleLink = (book: Book) => <ActionLink href={routeHref(listingPath(book))} className="text-left [overflow-wrap:anywhere]">{book.title}</ActionLink>
function ListingEdit({ book, close, save }: { book: Book; close: () => void; save: (book: Book) => Promise<string | undefined> }) {
  const [title, setTitle] = useState(book.title)
  const [author, setAuthor] = useState(book.authors?.join("; ") ?? book.author)
  const [price, setPrice] = useState(String(book.price))
  const [deposit, setDeposit] = useState(String(book.deposit))
  const [value, setValue] = useState(book.metadata?.originalValue?.toString() ?? '')
  const [note, setNote] = useState(book.note)
  const [city, setCity] = useState(book.city)
  const [pickup, setPickup] = useState(book.area)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <Dialog title="Edit listing" onClose={close}><form className="space-y-3" onSubmit={async e => {
    e.preventDefault()
    if (!title.trim() || !author.trim()) { setError('Enter a book title and author.'); return }
    if (busy) return
    setBusy(true)
    const issue = await save({ ...book, title: title.trim(), author: author.trim(), city: city.trim(), area: pickup.trim(), price: Number(price), deposit: Number(deposit), note: note.trim(), metadata: { ...book.metadata, originalValue: value === '' ? undefined : Number(value) } })
    setBusy(false)
    if (issue) setError(issue); else close()
  }}>
    {error && <ErrorState message={error}/>}
    <Field id="listing-edit-title" label="Book title" required maxLength={120} value={title} onChange={e => setTitle(e.target.value)}/>
    <Field id="listing-edit-author" label="Author" required maxLength={100} value={author} onChange={e => setAuthor(e.target.value)}/>
    <div className="grid gap-3 sm:grid-cols-2"><Field id="listing-edit-city" label="City" required maxLength={70} value={city} onChange={e => setCity(e.target.value)}/>
      <Field id="listing-edit-pickup" label="Approximate public pickup location" required maxLength={120} value={pickup} onChange={e => setPickup(e.target.value)}/></div>
    <div className="grid gap-3 sm:grid-cols-2"><Field id="listing-edit-rate" label="Daily rental rate (₹)" type="number" min={0} max={100000} required value={price} onChange={e => setPrice(e.target.value)}/><Field id="listing-edit-deposit" label="Refundable deposit (₹)" type="number" min={0} max={100000} required value={deposit} onChange={e => setDeposit(e.target.value)}/></div>
    <Field id="listing-edit-value" label="Reference purchase price (₹, optional)" type="number" min={0} max={100000} value={value} onChange={e => setValue(e.target.value)}/>
    <label className="block text-sm font-semibold text-forest">Description<textarea rows={3} maxLength={1200} className={`${fieldClass} mt-1 py-2`} value={note} onChange={e => setNote(e.target.value)}/></label>
    <Action type="submit" disabled={busy}>{busy ? "Saving?" : "Save changes"}</Action>
  </form></Dialog>
}

const newBulkRow = () => ({ id: crypto.randomUUID(), title: '', author: '', price: '5', deposit: '0', category: 'Fiction' as Book['category'] })
function BulkListings({ profile, close, publish }: { profile: ReaderProfile; close: () => void; publish: (drafts: ListingDraft[]) => Promise<string | undefined> }) {
  const [rows, setRows] = useState(() => [newBulkRow(), newBulkRow()])
  const [pickup, setPickup] = useState('')
  const [error, setError] = useState('')
  const set = (id: string, fields: Partial<ReturnType<typeof newBulkRow>>) => setRows(current => current.map(row => row.id === id ? { ...row, ...fields } : row))
  const [busy, setBusy] = useState(false)
  return <Dialog title="Bulk listings" onClose={close}><form className="space-y-3" onSubmit={async e => {
    e.preventDefault()
    if (!pickup.trim() || rows.some(r => !r.title.trim() || !r.author.trim() || !/^\d+$/.test(r.price) || !/^\d+$/.test(r.deposit) || Number(r.price) > 5000 || Number(r.deposit) > 100000)) { setError('Fill in each book’s title, author, rate, and deposit, plus a shared public pickup area.'); return }
    if (busy) return
    setBusy(true)
    const issue = await publish(rows.map(r => ({ id: r.id, title: r.title.trim(), author: r.author.trim(), price: Number(r.price), deposit: Number(r.deposit), category: r.category,
      city: profile.city, university: profile.institution, area: pickup.trim(), tint: '#e5e8dd', cover: '#274c40', note: 'Condition details are not yet provided. Ask the lender about this physical copy.', owner: { name: profile.name, photo: profile.photo || undefined } })))
    setBusy(false)
    if (issue) setError(issue); else close()
  }}>
    <p className={description}>Publish 2–5 physical copies at once. All copies start with public pickup and 1–14 day rentals. Add more details from My Listings or use the full listing form for individual copies.</p>
    {error && <ErrorState message={error}/>}
    <Field id="bulk-pickup" label="Shared public pickup area" required maxLength={80} value={pickup} onChange={e => setPickup(e.target.value)}/>
    {rows.map((row, index) => <fieldset key={row.id} className="space-y-2 rounded-lg border border-rule p-3"><legend className="px-1 text-sm font-semibold text-forest">Copy {index + 1}</legend>
      <div className="grid gap-2 sm:grid-cols-2"><Field id={`bulk-title-${row.id}`} label="Title" required maxLength={120} value={row.title} onChange={e => set(row.id, { title: e.target.value })}/><Field id={`bulk-author-${row.id}`} label="Author" required maxLength={100} value={row.author} onChange={e => set(row.id, { author: e.target.value })}/>
        <Field id={`bulk-rate-${row.id}`} label="Daily rate (₹)" type="number" required min={0} max={5000} value={row.price} onChange={e => set(row.id, { price: e.target.value })}/><Field id={`bulk-deposit-${row.id}`} label="Deposit (₹)" type="number" required min={0} max={100000} value={row.deposit} onChange={e => set(row.id, { deposit: e.target.value })}/></div>
      <label className="block text-sm font-semibold text-forest">Category<select className={`${fieldClass} mt-1`} value={row.category} onChange={e => set(row.id, { category: e.target.value as Book['category'] })}>{categories.slice(1).map(item => <option key={item}>{item}</option>)}</select></label>
      {rows.length > 2 && <Action variant="quiet" onClick={() => setRows(current => current.filter(item => item.id !== row.id))} aria-label={`Remove copy ${index + 1}`}>Remove copy</Action>}
    </fieldset>)}
    <div className="flex flex-wrap gap-2"><Action variant="secondary" disabled={rows.length >= 5} onClick={() => setRows(current => [...current, newBulkRow()])}><Plus size={16}/> Add copy</Action><Action type="submit" disabled={busy}>Publish {rows.length} copies</Action></div>
  </form></Dialog>
}
export function Listings({ books, rentals, draft, tab, views, onSave, onDelete, onDiscard, pro, profile, promoted, onBulk, onPromote }: { books: Book[]; rentals: Rental[]; draft?: WizardDraft; tab: string | null; views: Record<string, number>; onSave: (book: Book, verb: string) => Promise<string | undefined>; onDelete: (book: Book) => Promise<string | undefined>; onDiscard: () => void; pro: boolean; profile: ReaderProfile; promoted: ReadonlySet<string>; onBulk: (drafts: ListingDraft[]) => Promise<string | undefined>; onPromote: (id: string) => Promise<string | undefined> }) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('Recent')
  const [modal, setModal] = useState<{ type: 'edit' | 'delete' | 'analytics'; book: Book } | { type: 'discard' | 'bulk' } | null>(null)
  const [promotionNote, setPromotionNote] = useState('')
  const [mutationIssue, setMutationIssue] = useState('')
  const [mutating, setMutating] = useState(false)
  const mutate = async (action: () => Promise<string | undefined>, done?: () => void) => {
    if (mutating) return
    setMutating(true); setMutationIssue('')
    const issue = await action()
    setMutating(false)
    if (issue) setMutationIssue(issue); else done?.()
  }
  const selected = listingTabs.find(item => item === tab) ?? 'Published'
  const options = listingTabs.map(name => ({ name, count: books.filter(book => listingTab(book, rentals) === name).length + (name === 'Draft' ? Number(Boolean(draft)) : 0) }))
  const list = books.filter(book => listingTab(book, rentals) === selected && `${book.title} ${book.author}`.toLowerCase().includes(query.trim().toLowerCase()))
  if (sort === 'Recent') list.sort((a, b) => a.daysAgo - b.daysAgo)
  if (sort === 'Title') list.sort((a, b) => a.title.localeCompare(b.title))
  if (sort === 'Rate') list.sort((a, b) => b.price - a.price)
  const close = () => setModal(null)
  const details = modal?.type === 'analytics' ? rentals.filter(r => r.book.id === modal.book.id) : []
  const currentBook = modal?.type === 'analytics' ? books.find(book => book.id === modal.book.id) : undefined
  return <div className="mt-5 space-y-4">
    <div className="flex flex-wrap gap-2"><ActionLink variant="primary" href="#/account/list-a-book"><Plus size={16}/> {draft ? 'Continue listing draft' : 'List a book'}</ActionLink>{pro && <Action variant="secondary" onClick={() => setModal({ type: 'bulk' })}><Layers size={16}/> Bulk listings</Action>}<ActionLink href="#/account/rentals?view=lender">Manage rental requests <ArrowRight size={16}/></ActionLink></div>
    {pro && <p className={description}>Lender Pro: promoted copies appear first in marketplace relevance results that match the shopper’s filters.</p>}
    {mutationIssue && <ErrorState message={mutationIssue}/>}
    {promotionNote && <p role="status" className={description}>{promotionNote}</p>}
    <FilterLinks label="Listing statuses" options={options} selected={selected} url={name => tabs('listings', name)}/>
    {selected === 'Draft' && draft && <div className={surface}><p className={sectionHeading}>{draft.title || 'Untitled book'}</p><p className={`mt-1 ${description}`}>Unpublished draft saved on this device.</p><div className="mt-2 flex flex-wrap gap-2"><ActionLink href="#/account/list-a-book">Resume editing <ArrowRight size={15}/></ActionLink><Action variant="quiet" onClick={() => setModal({ type: 'discard' })}>Discard draft</Action></div></div>}
    <>
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]"><Field id="filter-listings" label="Search your listings" type="search" value={query} onChange={e => setQuery(e.target.value)}/>
        <label className="block text-sm font-semibold text-forest">Sort by<select className={`${fieldClass} mt-1.5`} value={sort} onChange={e => setSort(e.target.value)}>{['Recent', 'Title', 'Rate'].map(name => <option key={name}>{name}</option>)}</select></label></div>
      {list.length ? <DataTable compact caption={`${selected} listings`} columns={['Book', 'Status', 'Rate', 'Actions']} rows={list.map(book => {
        const locked = listingHasOpenRental(book.id, rentals)
        const featured = promoted.has(book.id)
        return [<div>{titleLink(book)}<p className={description}>{book.author}</p></div>, <div className="space-y-1"><Badge>{listingTab(book, rentals)}</Badge>{book.paused && selected !== 'Unavailable' && <Badge>Paused</Badge>}{featured && !book.paused && <Badge>Promoted</Badge>}</div>, book.price ? `${inr.format(book.price)}/day` : 'Free',
          <div className="flex flex-wrap gap-1"><Action variant="quiet" onClick={() => setModal({ type: 'analytics', book })} aria-label={`View analytics for ${book.title}`}>Analytics</Action><Action variant="quiet" disabled={locked} onClick={() => setModal({ type: 'edit', book })} aria-label={`Edit ${book.title}`}>Edit</Action><Action variant="quiet" disabled={locked || mutating} onClick={() => void mutate(() => onSave(book, book.listingStatus === "draft" ? "Listing published" : book.paused ? "Listing resumed" : "Listing paused"))}>{book.listingStatus === "draft" ? "Publish" : book.paused ? "Resume" : "Pause"}</Action><Action variant="quiet" disabled={locked} onClick={() => setModal({ type: 'delete', book })} aria-label={`Delete ${book.title}`}>Delete</Action>{pro && (featured || (!book.paused && book.availability === 'Available')) && <Action variant="quiet" aria-pressed={featured} aria-label={`${featured ? 'Stop promoting' : 'Promote'} ${book.title}`} disabled={mutating} onClick={() => void mutate(async () => { setPromotionNote(await onPromote(book.id) ?? (featured ? 'Promotion removed.' : 'Listing promotion saved.')); return undefined })}>{featured ? 'Stop promotion' : <><Sparkles size={15}/> Promote</>}</Action>}{locked && <p className={`${description} basis-full`}>Editing and deletion unlock after open rentals close.</p>}</div>]
      })}/> : <Empty title={query ? 'No matching listings' : `No ${selected.toLowerCase()} listings`}><p>{query ? 'Try a different title or author.' : 'Copies appear in this tab as their availability changes.'}</p></Empty>}
    </>
    {modal?.type === 'edit' && <ListingEdit book={modal.book} close={close} save={book => onSave(book, 'Listing updated')}/>}
    {modal?.type === 'bulk' && pro && <BulkListings profile={profile} close={close} publish={onBulk}/>}
    {modal?.type === 'delete' && <Confirmation title="Delete this listing?" message={`Remove ${modal.book.title} from the marketplace. Existing rental history stays intact.`} confirmLabel="Delete listing" onClose={close} onConfirm={() => { const book = modal.book; close(); void mutate(() => onDelete(book)) }}/>}
    {modal?.type === 'discard' && <Confirmation title="Discard this draft?" message="Your unpublished listing will be removed from this device." confirmLabel="Discard draft" onClose={close} onConfirm={() => { onDiscard(); close() }}/>}
    {currentBook && <Dialog title={`Listing analytics: ${currentBook.title}`} onClose={close}><p className={`mb-4 ${description}`}>Detail views counted in this tab. Rental counts come from this copy’s rental history.</p>
      <dl className="grid grid-cols-2 gap-2">{[['Detail views', views[currentBook.id] ?? 0], ['Rental requests', details.length], ['Currently lent', details.filter(inCustody).length], ['Completed rentals', details.filter(r => r.status === 'COMPLETED').length], ['Sandbox earnings', money(details.reduce((total, r) => total + (r.settlement ?? 0), 0))]].map(([label, count]) => <div key={label} className="rounded-lg bg-mosswash p-3"><dt className={description}>{label}</dt><dd className="font-editorial text-2xl font-semibold text-forest">{count}</dd></div>)}</dl>
    </Dialog>}
  </div>
}

const shelfTabs = ['Currently reading', 'Completed books', 'Want to read', 'Wishlist', 'Owned books'] as const
type ShelfModal = { kind: 'entry'; entry?: ReadingEntry } | { kind: 'goal' } | null
function EntryForm({ entry, initialStatus, books, onSave, close }: { entry?: ReadingEntry; initialStatus: ReadingStatus; books: Book[]; onSave: (entry: ReadingEntry) => void; close: () => void }) {
  const [title, setTitle] = useState(entry?.title ?? '')
  const [author, setAuthor] = useState(entry?.author ?? '')
  const [status, setStatus] = useState(entry?.status ?? initialStatus)
  const [progress, setProgress] = useState(String(entry?.progress ?? 0))
  const [error, setError] = useState('')
  return <Dialog title={entry ? 'Update reading progress' : 'Add a book to your shelf'} onClose={close}><form className="space-y-3" onSubmit={e => {
    e.preventDefault()
    if (!title.trim()) { setError('Enter a book title.'); return }
    const result = status === 'Completed books' || (status === 'Currently reading' && Number(progress) === 100) ? 'Completed books' : status
    const copy = books.find(book => book.title.toLowerCase() === title.trim().toLowerCase() && (!author || book.author.toLowerCase() === author.trim().toLowerCase()))
    onSave({ id: entry?.id ?? crypto.randomUUID(), bookId: copy?.id, title: title.trim(), author: author.trim() || copy?.author || '', status: result,
      progress: result === 'Completed books' ? 100 : result === 'Currently reading' ? Math.min(99, Number(progress)) : 0,
      finished: result === 'Completed books' ? entry?.finished ?? dateKey(new Date()) : undefined,
    }); close()
  }}>
    {error && <ErrorState message={error}/>}
    <Field id="shelf-title" label="Book title" required maxLength={120} list="shelf-suggestions" value={title} onChange={e => { setTitle(e.target.value); const match = books.find(book => book.title === e.target.value); if (match) setAuthor(match.author) }}/>
    <datalist id="shelf-suggestions">{Array.from(new Set(books.map(book => book.title))).map(name => <option key={name} value={name}/>)}</datalist>
    <Field id="shelf-author" label="Author (optional)" maxLength={100} value={author} onChange={e => setAuthor(e.target.value)}/>
    <label className="block text-sm font-semibold text-forest">Shelf<select className={`${fieldClass} mt-1.5`} value={status} onChange={e => setStatus(e.target.value as ReadingStatus)}>{readingStatuses.map(name => <option key={name}>{name}</option>)}</select></label>
    {status === 'Currently reading' && <Field id="shelf-progress" label="Reading progress (%)" type="number" min={0} max={100} required hint="At 100%, the book moves to Completed books." value={progress} onChange={e => setProgress(e.target.value)}/>}
    <Action type="submit">Save to bookshelf</Action>
  </form></Dialog>
}
function GoalForm({ goal, onSave, close }: { goal: number; onSave: (goal: number) => void; close: () => void }) {
  const [target, setTarget] = useState(String(goal || 8))
  return <Dialog title="Set your annual reading goal" onClose={close}><form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(Number(target)); close() }}>
    <Field id="reading-target" label="Books to finish this year" type="number" min={1} max={365} required value={target} onChange={e => setTarget(e.target.value)}/>
    <Action type="submit">Save reading goal</Action>
  </form></Dialog>
}
export function Bookshelf({ tab, entries, goal, wishlist, owned, catalogBooks, actions, signedIn, saveEntry, removeEntry, saveGoal, clearWishlist, plus }: { tab: string | null; entries: ReadingEntry[]; goal: number; wishlist: Book[]; owned: Book[]; catalogBooks: Book[]; actions: MarketActions; signedIn: boolean; saveEntry: (entry: ReadingEntry) => void; removeEntry: (id: string) => void; saveGoal: (goal: number) => void; clearWishlist: () => void; plus: boolean }) {
  const [modal, setModal] = useState<ShelfModal>(null)
  const [removing, setRemoving] = useState<ReadingEntry | null>(null)
  const selected = shelfTabs.find(item => item === tab) ?? (signedIn ? 'Currently reading' : 'Wishlist')
  const year = String(new Date().getFullYear())
  const finished = entries.filter(e => e.status === 'Completed books' && e.finished?.startsWith(year)).length
  const results = entries.filter(e => e.status === selected)
  const ownedBooks = owned.filter(book => !entries.some(e => e.status === 'Owned books' && e.bookId === book.id))
  const current = entries.filter(e => e.status === 'Currently reading')
  const average = current.length ? Math.round(current.reduce((sum, e) => sum + e.progress, 0) / current.length) : 0
  return <div className="mt-5 space-y-4">
    {signedIn && <Panel title={`${year} reading goal`} aside={<Action variant="secondary" onClick={() => setModal({ kind: 'goal' })}><Target size={16}/> {goal ? 'Edit goal' : 'Set a goal'}</Action>}>
      <p className={description}>{goal ? `${finished} of ${goal} books completed${finished >= goal ? ' · Goal reached!' : ''}` : 'Choose how many books you’d like to finish this year.'}</p>
      {goal > 0 && <progress aria-label="Annual reading goal progress" className="mt-2 block h-2.5 w-full max-w-xl accent-forest" value={Math.min(finished, goal)} max={goal}/>}
    </Panel>}
    {plus && <Panel title="Reading analytics" aside={<Badge>Reader Plus</Badge>}><p className={description}>{current.length} {current.length === 1 ? 'book' : 'books'} in progress · {average}% average progress. Monthly completions are based on dates recorded in your bookshelf.</p>
      <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">{monthBins(dateKey(new Date()), 6).map(bin => <li key={bin.key} className="rounded-lg bg-mosswash p-2 text-center"><span className="block text-sm text-muted">{bin.label}</span><strong className="font-editorial text-2xl text-forest">{entries.filter(entry => entry.status === 'Completed books' && entry.finished?.startsWith(bin.key)).length}</strong></li>)}</ul>
    </Panel>}
    <FilterLinks label="Bookshelf sections" options={(signedIn ? shelfTabs : ['Wishlist']).map(name => ({ name, count: name === 'Wishlist' ? wishlist.length : entries.filter(e => e.status === name).length + (name === 'Owned books' ? ownedBooks.length : 0) }))} selected={signedIn ? selected : 'Wishlist'} url={name => tabs('bookshelf', name)}/>
    {selected === 'Wishlist' || !signedIn ? <>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className={description}>Books saved from the marketplace appear here.</p>{wishlist.length > 0 && <Action variant="secondary" onClick={clearWishlist}>Clear wishlist</Action>}</div>
      {wishlist.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{wishlist.map(book => <article key={book.id} className="min-w-0"><MarketBookCard book={book} actions={actions}/>{signedIn && <Action variant="quiet" className="mt-1" onClick={() => setModal({ kind: 'entry', entry: entries.find(entry => entry.bookId === book.id) ?? { id: crypto.randomUUID(), title: book.title, author: book.author, bookId: book.id, status: 'Want to read', progress: 0 } })}>Track on bookshelf</Action>}</article>)}</div> : <Empty title="Your wishlist is empty"><ActionLink href="#/marketplace">Browse the marketplace <ArrowRight size={16}/></ActionLink></Empty>}
    </> : <>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className={sectionHeading}>{selected}</h2><Action variant="primary" onClick={() => setModal({ kind: 'entry' })}><Plus size={17}/> Add book</Action></div>
      {results.length || (selected === 'Owned books' && ownedBooks.length) ? <ul className="divide-y divide-rule rounded-xl border border-rule bg-white/75 px-4">{results.map(entry => <li key={entry.id} className="flex flex-wrap items-center gap-3 py-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-mosswash text-forest"><BookOpen size={18}/></span><div className="min-w-0 flex-1 basis-40"><p className="text-sm font-semibold text-forest [overflow-wrap:anywhere]">{entry.title}</p><p className={description}>{entry.author}</p>{entry.status === 'Currently reading' && <div className="mt-1 flex max-w-sm items-center gap-2"><progress aria-label={`${entry.title} reading progress`} value={entry.progress} max={100} className="h-2 min-w-0 flex-1 accent-forest"/><span className={description}>{entry.progress}%</span></div>}</div><div className="flex flex-wrap gap-1"><Action variant="secondary" aria-label={`Update ${entry.title}`} onClick={() => setModal({ kind: 'entry', entry })}>Update</Action><Action variant="quiet" aria-label={`Remove ${entry.title}`} onClick={() => setRemoving(entry)}>Remove</Action></div>
      </li>)}{selected === 'Owned books' && ownedBooks.map(book => <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={book.id}>{titleLink(book)}<Badge>From your listings</Badge></li>)}</ul>
        : <Empty title={`Nothing on this shelf yet`}><p>Add a book to start tracking it here.</p></Empty>}
    </>}
    {modal?.kind === 'entry' && <EntryForm entry={modal.entry} initialStatus={selected === 'Wishlist' ? 'Want to read' : selected} books={catalogBooks} onSave={saveEntry} close={() => setModal(null)}/>}
    {modal?.kind === 'goal' && <GoalForm goal={goal} onSave={saveGoal} close={() => setModal(null)}/>}
    {removing && <Confirmation title="Remove this reading entry?" message={`Remove ${removing.title} from your reading tracker. Any wishlist save or listing will stay unchanged.`} confirmLabel="Remove entry" onClose={() => setRemoving(null)} onConfirm={() => { removeEntry(removing.id); setRemoving(null) }}/>}
  </div>
}

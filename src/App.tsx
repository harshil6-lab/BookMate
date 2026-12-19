import { ArrowRight, Bell, BookOpen, Bookmark, Check, CircleHelp, Crown, LogIn, LogOut, MapPin, Menu, Plus, Search, Sparkles, Users, X } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { accountRoutes, publicRoutes } from './routes'
import { categories, inr, type Book, type ListingDraft } from './catalog'
import { marketplace } from './marketplace/api'
import { useMarket } from './marketplace/useMarket'
import { Avatar, Badge, buttonClass, Confirmation, CoverFallback, Dialog, Empty, ErrorState, fieldClass, IconButton, Skeleton } from './ui'
import AuthPages, { authPaths, type AuthPath } from './AuthPages'
import { authService } from './auth/cognito'
import type { AuthenticatedReader as Reader } from './auth/identity'
import { demoReaderEmail } from './demoIdentity'
import Landing, { listPath, membershipPath } from './Landing'
import ListingForm from './ListingForm'
import { Action, ActionLink, sectionHref, withNext } from './publicUi'
import Marketplace from './Marketplace'
import Concierge, { type ConciergeTurn } from './Concierge'
import { CssBook } from './MarketBookCard'
import BookDetails from './BookDetails'
import { addDays, calculateRental, dateKey, lenderName, listingPath, unavailable } from './listingDetails'
import { draftKey, loadDraft } from './listingServices'
import RentalWorkspace, { rentalHref, rentalRoles } from './RentalWorkspace'
import { canDispute, createRental, decorateOverdue, labels, reservationConflict, transition, type Command, type Rental, type Role } from './rentalLifecycle'
import { seedRentals } from './rentalScenarios'
import ReaderDashboard, { Impact } from './ReaderDashboard'
import { Bookshelf, Listings } from './LibraryWorkspace'
import { demoReader, emptyReader, listingHasOpenRental, readerFeed, readerSummary, type ReaderData } from './readerData'
import CommunityHub from './CommunityHub'
import { communityChange, communityPath, demoPerson, postVisible, seedCommunity, type Intent } from './communityState'
import Messaging from './Messaging'
import NotificationCenter from './NotificationCenter'
import { filterNotices, rentalNotices } from './notificationModel'
import { chatHref, clubThread, createMockRealtime, demoContactNames, getSettings, hasChatAccess, privateThread, unreadChat, type ChatCommand, type Notice, type Thread } from './realtime'
import { Billing, Earnings, MembershipWorkspace } from './FinanceWorkspace'
import { accountRates, changePlan, completePayout, emptyFinance, hasPlan, plans, requestPayout, type FinanceAccount, type PaidPlan, type PlanAction } from './finance'
import TrustWorkspace, { DisputeCenter, SafetySettings, disputeUrl } from './TrustWorkspace'
import { advanceCase, canReadCase, fileCase, terminalCase, type Dispute, type DisputeInput, type DisputeStatus } from './trustModel'
import AdminWorkspace, { AdminAccess } from './AdminWorkspace'
import { canRunAdmin, defaultAdminConfig, demoOperator, describeCommand, type AdminCommand, type AuditEntry, type VerificationRequest } from './adminModel'

const BookModel = lazy(() => import('./BookModel'))
const wrap = 'mx-auto w-full max-w-[1424px] px-5 sm:px-8 xl:px-14'
const eyebrow = 'text-xs font-bold uppercase tracking-[0.19em] text-forest'
const heading = 'font-editorial text-[clamp(2rem,4vw,2.65rem)] leading-tight font-semibold tracking-[-.025em] text-forest'
const href = (path: string) => `#${path}`
const getLocation = () => window.location.hash.slice(1) || '/'
const navigate = (destination: string) => { window.location.hash = destination }
const publicNav = [
  { path: '/marketplace', label: 'Marketplace', url: href('/marketplace'), icon: BookOpen },
  { path: '/community', label: 'Community', url: href('/community'), icon: Users },
  { path: '/?section=how-it-works', label: 'How It Works', url: sectionHref('how-it-works'), icon: CircleHelp },
  { path: membershipPath, label: 'Membership', url: href(membershipPath), icon: Crown },
  { path: '/concierge', label: 'AI Concierge', url: href('/concierge'), icon: Sparkles },
]
const financePaths = ['/account/billing', '/account/earnings', membershipPath]
const validNext = (candidate: string | null) => candidate && (['/', '/marketplace'].includes(candidate) || /^\/(?:community|admin)(?:\/[\w%-]+){0,2}$/.test(candidate.split('?')[0]) || /^\/books\/[\w-]+$/.test(candidate) || accountRoutes.some(item => item.path === candidate.split('?')[0])) ? candidate : '/account'

function Brand() {
  return <a href={href('/')} className="inline-flex min-h-11 shrink-0 items-center gap-2.5 text-forest" aria-label="BookLoop home">
    <span className="grid size-9 place-items-center rounded-lg bg-forest text-paper"><BookOpen size={21} strokeWidth={1.7} /></span>
    <span className="font-editorial text-[27px] leading-none font-bold tracking-[-.065em]">BookLoop<span className="text-[#91672c]">.</span></span>
  </a>
}

function ReaderAvatar({ reader }: { reader: Reader | null }) {
  const [failed, setFailed] = useState(false)
  if (!reader) return <Avatar/>
  const name = reader.profile?.name || reader.email
  const initials = name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  return <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-mosswash text-xs font-bold text-forest">
    {reader.profile?.photo && !failed ? <img src={reader.profile.photo} onError={() => setFailed(true)} alt="" className="size-full object-cover"/> : initials}
  </span>
}

function Header({ path, reader, unread, onSearch, onMenu }: { path: string; reader: Reader | null; unread: number; onSearch: () => void; onMenu: (menu: 'account' | 'navigation') => void }) {
  return <header className="border-b border-rule bg-[#fcfaf5]">
    <div className={`${wrap} flex min-h-[73px] items-center justify-between gap-2 lg:gap-5`}>
      <Brand />
      <nav aria-label="Main navigation" className={`hidden items-center gap-3 lg:gap-4 xl:gap-7 ${reader ? 'min-[1120px]:flex' : 'lg:flex'}`}>
        {publicNav.map(({ path: link, label, url }) => { const selected = path === link || (link === '/community' && path.startsWith('/community/')); return <ActionLink key={link} href={url} aria-current={selected ? 'page' : undefined} className={`relative min-h-[73px] whitespace-nowrap hover:no-underline ${selected ? 'after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-forest' : 'text-muted hover:text-forest'}`}>{label}</ActionLink> })}
        {reader && <ActionLink href={href('/account')} aria-current={path === '/account' ? 'page' : undefined}>Dashboard</ActionLink>}
      </nav>
      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
        {reader ? <>
          <IconButton label="Search books" onClick={onSearch}><Search size={20} strokeWidth={1.7} /></IconButton>
          <a href={href('/account/notifications')} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} title="Notifications" className="relative hidden size-11 items-center justify-center rounded-full text-forest hover:bg-forest/8 min-[400px]:inline-flex"><Bell size={19} strokeWidth={1.7}/>{unread > 0 && <span className="absolute top-0.5 right-0 min-w-5 rounded-full bg-[#624318] px-1 text-center text-xs leading-5 font-bold text-white" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}</a>
          <IconButton label="Open account menu" onClick={() => onMenu('account')} aria-haspopup="dialog" className="max-sm:hidden!"><ReaderAvatar reader={reader} key={reader.profile?.photo}/></IconButton>
          <ActionLink href={href(listPath)} variant="primary" className="ml-2 whitespace-nowrap max-sm:hidden!"><Plus size={17} />List a book</ActionLink>
        </> : <>
          <ActionLink href={href('/signin')} variant="quiet" className="whitespace-nowrap max-sm:hidden!">Sign In</ActionLink>
          <ActionLink href={href('/signup')} variant="primary" className="whitespace-nowrap max-[400px]:hidden!">Get Started <ArrowRight size={15} className="hidden sm:block"/></ActionLink>
        </>}
        <IconButton label="Open navigation" onClick={() => onMenu('navigation')} aria-haspopup="dialog" className={reader ? 'min-[1120px]:hidden' : 'lg:hidden'}><Menu size={22} /></IconButton>
      </div>
    </div>
  </header>
}

type ShelfActions = { saved: Set<string>; toggle: (book: Book) => void; open: (book: Book) => void }

function BookArt({ book }: { book: Book }) {
  const [failed, setFailed] = useState(false)
  return <span className="relative grid h-full w-full place-items-center overflow-hidden" style={{ backgroundColor: book.tint }}>
    {book.image && !failed ? <img alt="" onError={() => setFailed(true)} src={`/images/${book.image}`} className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-105" /> : <CoverFallback title={book.title} />}
  </span>
}

function BookCard({ book, saved, toggle, open }: ShelfActions & { book: Book }) {
  const isSaved = saved.has(book.id)
  return <article className="relative min-w-0 overflow-hidden rounded-lg border border-rule bg-[#fffdf8] transition-shadow hover:shadow-md">
    <button type="button" aria-label={`Preview ${book.title}`} onClick={() => open(book)} className="group block w-full text-left focus-visible:-outline-offset-2">
      <span className="block aspect-[1.56]"><BookArt book={book} /></span>
      <span className="block px-4 pt-3.5 pb-3">
        <span className="block text-xs font-semibold tracking-[.08em] text-[#68502d] uppercase">{book.category}</span>
        <span className="mt-1 block font-editorial text-xl leading-tight font-semibold text-ink">{book.title}</span>
        <span className="mt-1 block text-sm text-muted">{book.author}</span>
      </span>
    </button>
    <IconButton label={isSaved ? `Remove ${book.title} from bookshelf` : `Save ${book.title} to bookshelf`} aria-pressed={isSaved} onClick={() => toggle(book)} className="absolute top-2 right-2 bg-[#fffdf8] shadow-sm hover:bg-mosswash"><Bookmark size={17} fill={isSaved ? 'currentColor' : 'none'} /></IconButton>
    <div className="mx-4 flex flex-wrap items-center justify-between gap-1.5 border-t border-rule py-3">
      <span className="inline-flex items-center gap-1 text-sm text-muted"><MapPin size={14} />{book.city}</span>
      <span className="text-sm text-muted"><strong className="font-semibold text-forest">{book.price ? inr.format(book.price) : 'Free'}</strong>{book.price > 0 && ' / day'}</span>
    </div>
  </article>
}

function BookGrid({ books, featured, ...actions }: ShelfActions & { books: Book[]; featured?: boolean }) {
  return <div className={`grid grid-cols-1 gap-4 min-[440px]:grid-cols-2 lg:grid-cols-4 xl:gap-5 ${featured ? 'md:grid-cols-4' : ''}`}>{books.map(book => <BookCard key={book.id} book={book} {...actions} />)}</div>
}

function Footer({ signedIn }: { signedIn: boolean }) {
  const columns = [
    { label: 'Discover', links: [...publicNav.slice(0, 3).map(link => [link.label, link.url]), ['AI Concierge', href('/concierge')]] },
    { label: 'Your shelf', links: [['List Your Book', signedIn ? href(listPath) : withNext('/signup', listPath)], ['My Bookshelf', href('/account/bookshelf')], ['Membership', sectionHref('membership')]] },
    { label: 'Help & account', links: [['FAQs', sectionHref('faq')], [signedIn ? 'Account settings' : 'Sign In', href(signedIn ? '/account/settings' : '/signin')], [signedIn ? 'My Profile' : 'Get Started', href(signedIn ? '/onboarding' : '/signup')]] },
  ]
  return <footer className="border-t border-rule bg-white/45"><div className={`${wrap} pt-8`}>
    <div className="grid grid-cols-2 gap-5 pb-7 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
      <div className="col-span-2 md:col-span-1"><Brand /><p className="mt-2 max-w-55 text-sm leading-relaxed text-muted">Knowledge never stops circulating.</p></div>
      {columns.map(column => <nav key={column.label} aria-label={`Footer: ${column.label}`}><p className="mb-1 text-sm font-semibold text-forest">{column.label}</p><div className="grid">{column.links.map(([label, url]) => <ActionLink key={label} href={url} className="w-fit font-normal text-muted hover:text-forest">{label}</ActionLink>)}</div></nav>)}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule py-2 text-sm text-muted"><p>© {new Date().getFullYear()} BookLoop</p><p>Marketplace and account preview · India</p><ActionLink href={href('/admin')}>Administration sandbox <ArrowRight size={14}/></ActionLink></div>
  </div></footer>
}

function Workspace({ path, children, reader, counts = {} }: { path: string; children: ReactNode; reader: Reader | null; counts?: Record<string, number> }) {
  const workspaceOrder = ['/account', '/account/rentals', '/account/listings', '/account/bookshelf', '/account/impact', '/account/billing', '/account/earnings', membershipPath, '/account/notifications', '/account/messages', '/account/trust', '/account/disputes', '/account/settings']
  const links = workspaceOrder.flatMap(item => accountRoutes.filter(route => route.path === item))
  return <div className={`${wrap} grid gap-5 py-7 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8 lg:py-9`}>
    <aside className={`self-start rounded-lg border border-rule bg-[#fcfaf5] p-3 ${path === '/account/messages' || path === '/account/notifications' || financePaths.includes(path) ? 'hidden lg:block' : ''}`}>
      <div className="flex items-center gap-2 border-b border-rule px-2 pb-3"><ReaderAvatar reader={reader} key={reader?.profile?.photo}/><div className="min-w-0"><div className="truncate text-sm font-semibold text-forest">{reader?.profile?.name ?? 'Guest reader'}</div><div className="text-sm text-muted">{reader ? 'Reader account' : 'Session bookshelf'}</div></div></div>
      <nav aria-label="Reader workspace" className="mt-2 grid grid-cols-2 gap-0.5 sm:grid-cols-3 lg:grid-cols-1">
        {links.map(({ path: link, label, icon: Icon }) => <a key={link} href={href(link)} aria-current={path === link ? 'page' : undefined} className={`flex min-h-11 items-center gap-2 rounded-md px-2 text-sm leading-tight hover:bg-mosswash ${path === link ? 'bg-mosswash font-semibold text-forest' : 'text-muted'}`}><Icon className="shrink-0" size={16}/><span className="min-w-0 flex-1">{label}</span>{counts[link] > 0 && <span className="rounded-full bg-forest px-1.5 py-0.5 text-xs font-bold text-white" aria-label={`${counts[link]} unread`}>{counts[link]}</span>}</a>)}
      </nav>
    </aside>
    <section className="min-w-0">{children}</section>
  </div>
}

function PageTitle({ label, description, tag }: { label: string; description?: string; tag: string }) {
  return <div className="rounded-xl border border-rule bg-[#eee7d9] p-6 sm:p-8"><p className={eyebrow}>{tag}</p><h1 className={`${heading} mt-2`}>{label}</h1>{description && <p className="mt-3 max-w-xl text-sm leading-6 text-muted sm:text-base">{description}</p>}</div>
}

function RoutePreview({ label }: { label: string }) {
  return <div className="mt-5"><Empty title={`${label} is planned`}><p>This route is ready for its next build phase. No live service is connected.</p><a className={`${buttonClass.secondary} mt-4`} href={href('/marketplace')}>Browse the marketplace <ArrowRight size={17}/></a></Empty></div>
}

function BookDialog({ inventory, book, actions, close, startIn3D, onOpenCopy }: { inventory: Book[]; book: Book; actions: ShelfActions; close: () => void; startIn3D?: boolean; onOpenCopy: (book: Book) => void }) {
  const [model, setModel] = useState(Boolean(startIn3D))
  const otherCopies = inventory.filter(copy => copy.workId === book.workId && copy.id !== book.id)
  return <Dialog title={book.title} onClose={close}>
    {model ? <Suspense fallback={<Skeleton label="Loading 3D book preview" />}><BookModel book={book} /></Suspense> : <div className="group h-48 overflow-hidden rounded-md" style={{ backgroundColor: book.tint }}><CssBook book={book}/></div>}
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-muted">By {book.author}</span><Badge>{book.availability}</Badge></div>
    <p className="mt-3 text-sm leading-6 text-ink">{book.note}</p>
    <dl className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-rule bg-white/70 p-3 text-sm">
      {[['Rental price', book.price ? `${inr.format(book.price)} / day` : 'Free lending'], ['Security deposit', book.deposit ? inr.format(book.deposit) : 'No deposit'], ['Edition & format', `${book.edition} · ${book.binding}`], ['Condition & language', `${book.condition} · ${book.language}`], ['Rental duration', `${book.minDays}–${book.maxDays} days`], ['Lender', `${book.rating === null ? 'Not yet rated' : `${book.rating.toFixed(1)} / 5`}${book.verified ? ' · Verified' : ''}`], ...(book.isbn ? [['ISBN', book.isbn]] : [])].map(([label, text]) => <div key={label}><dt className="font-semibold text-forest">{label}</dt><dd className="mt-0.5 text-muted [overflow-wrap:anywhere]">{text}</dd></div>)}
    </dl>
    <p className="mt-3 flex items-start gap-2 text-sm text-muted"><MapPin size={16} className="shrink-0"/>{book.university} · {book.city}</p>
    {otherCopies.length > 0 && <div className="mt-3"><p className="text-sm font-semibold text-forest">Other copies of this book</p>{otherCopies.map(copy => <Action key={copy.id} variant="quiet" className="justify-start text-left" onClick={() => onOpenCopy(copy)}>{copy.city} · {copy.availability} · {copy.price ? `${inr.format(copy.price)}/day` : 'Free'} <ArrowRight size={16}/></Action>)}</div>}
    <div className="mt-5 flex flex-wrap gap-2">
      <ActionLink variant="primary" href={href(listingPath(book))}>View book details <ArrowRight size={16}/></ActionLink>
      {book.availability === 'On loan' && <p className="flex min-h-11 items-center px-2 text-sm font-semibold text-forest">This copy is currently on loan.</p>}
      <button type="button" aria-pressed={actions.saved.has(book.id)} className={buttonClass.secondary} onClick={() => actions.toggle(book)}><Bookmark size={16} fill={actions.saved.has(book.id) ? 'currentColor' : 'none'} />{actions.saved.has(book.id) ? 'Saved to wishlist' : 'Save to wishlist'}</button>
      <button type="button" className={buttonClass.secondary} aria-pressed={model} onClick={() => setModel(!model)}>{model ? 'Show cover' : 'Rotate in 3D'}</button>
    </div>
  </Dialog>
}

export default function App() {
  const [location, setLocation] = useState(getLocation)
  const [path, query = ''] = location.split('?')
  const params = new URLSearchParams(query)
  const [reader, setReader] = useState<Reader | null>(null)
  const [sessionCheck, setSessionCheck] = useState<'checking' | 'ready' | 'failed'>('checking')
  const [sessionAttempt, setSessionAttempt] = useState(0)
  const [community, setCommunity] = useState(seedCommunity)
  const communityStore = useRef(community)
  const communityIds = useRef<Record<string, string>>({ [demoReaderEmail]: demoPerson })
  const communityViewer = reader?.profile ? reader.id : ''
  const clubMembers = (id: string) => communityStore.current.clubs.find(club => club.id === id)?.members ?? []
  const [communications] = useState(() => createMockRealtime(clubMembers))
  const realtime = useSyncExternalStore(communications.subscribe, communications.getSnapshot)
  const sendChat = (command: ChatCommand) => communications.execute(communityViewer, command)
  useEffect(() => () => communications.shutdown(), [communications])
  const updateCommunity = (actor: string, action: Intent) => {
    const changed = communityChange(communityStore.current, actor, action)
    if (changed === communityStore.current) return false
    communityStore.current = changed
    setCommunity(changed)
    return true
  }

  const [rentals, setRentals] = useState(seedRentals)
  const rentalStore = useRef(rentals)
  const [cases, setCases] = useState<Dispute[]>(() => rentals.flatMap(r => r.status === 'DISPUTED' && r.dispute ? [{
    id: `case-${r.id}`, rentalId: r.id, reporter: (r.dispute.role === 'lender' ? r.lender : r.borrower) ?? '',
    category: 'Damaged book' as const, description: r.dispute.reason, evidence: [], holdsRental: true,
    timeline: [{ status: 'Submitted' as const, at: r.events.at(-1)!.at, note: 'Demo condition dispute recorded.', actor: 'Participant' as const }],
  }] : []))
  const caseStore = useRef(cases)
  const updateCases = (next: Dispute[]) => { caseStore.current = next; setCases(next) }
  const [verification, setVerification] = useState<VerificationRequest[]>(() => [
    { id: 'verify-demo-reader', email: demoReaderEmail, at: new Date(Date.now() - 7_200_000).toISOString(), status: 'Pending' },
  ])
  const [adminSession, setAdminSession] = useState(false)
  const [adminConfig, setAdminConfig] = useState(defaultAdminConfig)
  const [adminAudit, setAdminAudit] = useState<AuditEntry[]>([])
  const removedListings: Book[] = []
  const [suspendedPeers, setSuspendedPeers] = useState<string[]>([])
  const [today, setToday] = useState(() => dateKey(new Date()))
  const updateRentals = (next: Rental[]) => { rentalStore.current = next; setRentals(next) }
  useEffect(() => {
    const refresh = () => { const day = dateKey(new Date()); setToday(day); const next = decorateOverdue(rentalStore.current, day); if (next !== rentalStore.current) updateRentals(next) }
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  const [reports, setReports] = useState<{ book: Book; text: string }[]>([])
  const [menu, setMenu] = useState<'navigation' | 'account' | 'search' | null>(null)
  const [search, setSearch] = useState(() => new URLSearchParams(getLocation().split('?')[1]).get('q') ?? '')
  const [draft, setDraft] = useState('')
  const [dataByEmail, setDataByEmail] = useState<Record<string, ReaderData>>({ [demoReaderEmail]: demoReader })
  const [financeByEmail, setFinanceByEmail] = useState<Record<string, FinanceAccount>>(() => {
    const subscribed = new Date(Date.now() - 5 * 86_400_000)
    return { 'demo-borrower': changePlan(emptyFinance, 'reader', 'upgrade', dateKey(subscribed), subscribed) }
  })
  const financeStore = useRef(financeByEmail)
  const [listingViews, setListingViews] = useState<Record<string, number>>({})
  const [draftRefresh, setDraftRefresh] = useState(0)
  const [conciergeHistory, setConciergeHistory] = useState<Record<string, ConciergeTurn[]>>({})
  const readerKey = reader?.id ?? ''
  const detailId = path.startsWith('/books/') ? path.slice(7) : ''
  const market = useMarket(readerKey, detailId)
  const catalogBooks = market.publicList.books
  const savedBooks = market.wishlist.books
  const myListings = market.mine.books
  const listings = [...catalogBooks, ...myListings].map(book => ({ email: book.owner?.id ?? '', book }))
  const pendingWishes = useRef(new Set<string>())
  const eligibleForAdmin = Boolean(reader?.roles.includes('admin'))
  const adminPrincipal = eligibleForAdmin && adminSession && reader ? { ...demoOperator, id: reader.id, label: reader.profile?.name ?? reader.email } : null
  const finance = financeByEmail[readerKey] ?? emptyFinance
  const readerPlus = hasPlan(finance, 'reader', today)
  const lenderPro = hasPlan(finance, 'lender', today)
  const data = dataByEmail[readerKey] ?? emptyReader
  const saved = new Set(savedBooks.map(book => book.id))
  const updateData = (update: (value: ReaderData) => ReaderData) => {
    setDataByEmail(previous => ({ ...previous, [readerKey]: update(previous[readerKey] ?? emptyReader) }))
  }
  const addActivity = (value: ReaderData, title: string, text: string, url: string): ReaderData => ({
    ...value, activity: [{ id: crypto.randomUUID(), title, text, href: url, at: new Date().toISOString() }, ...value.activity].slice(0, 40),
  })
  const setSession = (nextReader: Reader | null) => {
    if (nextReader?.profile) {
      const profile = nextReader.profile
      const firstProfile = !communityIds.current[nextReader.id]
      const id = nextReader.id
      communityIds.current[nextReader.id] = id
      updateCommunity(id, { kind: 'profile', person: { id, name: profile.name, campus: profile.institution || profile.city, bio: profile.interests, interests: profile.categories, tint: '#e8e2cf', photo: profile.photo || undefined } })
      if (firstProfile) communications.publishNotice(id, { id: 'reader-membership', category: 'Subscriptions', title: 'Your Free plan is active', text: 'Browse, borrow, lend, and join reading clubs. Optional upgrades use simulated billing only.', href: href(membershipPath), at: new Date().toISOString() })
    }

    setReader(nextReader)
  }
  useEffect(() => {
    let active = true
    void authService.restoreSession().then(restored => {
      if (active) { setSession(restored); setSessionCheck('ready') }
    }).catch(() => { if (active) setSessionCheck('failed') })
    return () => { active = false }
  }, [sessionAttempt])
  useEffect(() => {
    if (!readerKey) return
    let active = true
    let pending = false
    const check = async () => {
      if (pending) return
      pending = true
      try {
        const restored = await authService.restoreSession()
        if (!active) return
        if (restored?.id !== readerKey) { setReader(null); setAdminSession(false); return }
        setReader(current => current?.id === readerKey ? (restored.profileVersion >= current.profileVersion ? restored : { ...current, roles: restored.roles }) : current)
      } catch {
        if (active) setReader(current => current?.id === readerKey ? { ...current, roles: ['reader'] } : current)
      } finally { pending = false }
    }
    window.addEventListener('focus', check)
    const timer = window.setInterval(check, 60_000)
    return () => { active = false; window.removeEventListener('focus', check); window.clearInterval(timer) }
  }, [readerKey])
  const [recentSearches, setRecentSearches] = useState<string[]>([])
  const [recentViews, setRecentViews] = useState<Book[]>([])
  const [preview, setPreview] = useState<{ book: Book; startIn3D?: boolean } | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [toast, setToast] = useState('')
  useEffect(() => {
    const onRoute = () => {
      const next = getLocation()
      setLocation(next); setMenu(null); setPreview(null); setConfirm(false)
      setSearch(new URLSearchParams(next.split('?')[1]).get('q') ?? '')
    }
    window.addEventListener('hashchange', onRoute)
    return () => window.removeEventListener('hashchange', onRoute)
  }, [])
  useEffect(() => {
    const section = path === '/' ? new URLSearchParams(query).get('section') : null
    const target = section ? document.getElementById(section) : null
    if (target) { target.scrollIntoView(); target.focus({ preventScroll: true }) }
    else { window.scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }) }
  }, [location, path, query])
  useEffect(() => {
    if (!path.startsWith('/books/')) return
    const book = market.detail?.book
    if (book) {
      setRecentViews(current => [book, ...current.filter(item => item.id !== book.id)].slice(0, 10))
      setListingViews(current => ({ ...current, [book.id]: (current[book.id] ?? 0) + 1 }))
    }
  }, [path, market.detail?.book?.id])
  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 3300)
    return () => window.clearTimeout(timeout)
  }, [toast])
  const openBook = (book: Book, startIn3D = false) => {
    setRecentViews(current => [book, ...current.filter(item => item.id !== book.id)].slice(0, 10))
    setPreview({ book, startIn3D })
  }
  const actions: ShelfActions = { saved, open: openBook, toggle: book => {
    if (!readerKey) { navigate('/signin?next=' + encodeURIComponent(listingPath(book))); return }
    if (market.wishlist.loading || pendingWishes.current.has(book.id)) return
    pendingWishes.current.add(book.id)
    const exists = saved.has(book.id)
    void (exists ? marketplace.dropWish(book.id) : marketplace.saveWish(book.id)).then(() => {
      market.wishlist.update(items => exists ? items.filter(item => item.id !== book.id) : [...items, book])
      setToast(exists ? 'Removed from your wishlist.' : 'Saved to your wishlist.')
    }).catch(error => setToast(error instanceof Error ? error.message : 'Could not update the wishlist.'))
      .finally(() => pendingWishes.current.delete(book.id))
  } }
  const clearWishlist = async () => {
    setConfirm(false)
    for (const book of savedBooks) {
      try { await marketplace.dropWish(book.id); market.wishlist.update(items => items.filter(item => item.id !== book.id)) }
      catch { setToast('Could not clear every saved copy. Try again.'); return }
    }
    setToast('Wishlist cleared.')
  }
  const updateSearch = (text: string) => {
    const term = text.trim()
    setSearch(term)
    if (term) setRecentSearches(current => [term, ...current.filter(item => item.toLowerCase() !== term.toLowerCase())].slice(0, 5))
  }
  const searchBooks = (text: string) => {
    const term = text.trim()
    updateSearch(term); setMenu(null)
    navigate(term ? `/marketplace?q=${encodeURIComponent(term)}` : '/marketplace')
  }
  const submitSearch = (event: FormEvent) => {
    event.preventDefault(); searchBooks(draft)
  }
  const signOut = async () => {
    try { await authService.signOut() }
    catch { setToast('Could not sign out. Try again.'); return }
    setAdminSession(false); setReader(null); setRecentSearches([]); setRecentViews([]); setMenu(null); setToast('You’ve signed out.'); navigate('/')
  }

  const updateFinance = (update: (current: FinanceAccount) => FinanceAccount, notice?: { title: string; text: string; category: 'Payments' | 'Subscriptions'; path: string }) => {
    if (!reader?.profile || !readerKey) return 'Sign in with a reader profile to continue.'
    try {
      const current = financeStore.current
      const next = { ...current, [readerKey]: update(current[readerKey] ?? emptyFinance) }
      financeStore.current = next
      setFinanceByEmail(next)
      if (notice) {
        communications.publishNotice(communityViewer, { id: `finance:${crypto.randomUUID()}`, title: notice.title, text: notice.text, href: href(notice.path), category: notice.category, at: new Date().toISOString() })
        setToast(notice.title)
      }
    } catch (error) { return error instanceof Error ? error.message : 'The simulated action could not be recorded.' }
  }
  const managePlan = (plan: PaidPlan, action: PlanAction) => updateFinance(current => changePlan(current, plan, action, dateKey(new Date())), {
    title: `${plans[plan].name} ${action === 'upgrade' ? 'activated' : action === 'renew' ? 'renewed' : action === 'resume' ? 'cancellation reversed' : 'cancellation scheduled'}`,
    text: action === 'cancel' ? 'Your benefits continue until the end of your paid term. No refund was recorded.' : action === 'resume' ? 'The cancellation flag has been removed. No automatic payments are made.' : 'A sandbox membership charge was recorded. No real payment was collected.',
    category: 'Subscriptions', path: membershipPath,
  })
  const ratesFor = (book: Book, day = today) => {
    const owner = listings.find(item => item.book.id === book.id)?.email
    return accountRates(financeStore.current[readerKey] ?? emptyFinance, (owner && financeStore.current[owner]) || emptyFinance, day)
  }
  const promotedIds = new Set(Object.values(financeByEmail).flatMap(state => hasPlan(state, 'lender', today) ? state.promoted : []))
  const publishCopy = async (draft: ListingDraft, status: 'available' | 'draft' = 'available', photos: Parameters<typeof marketplace.create>[2] = {}) => {
    const book = await marketplace.create(draft, status, photos)
    market.updateBook(book)
    setToast(status === 'draft' ? 'Draft saved.' : 'Listing published.')
  }
  const updateListing = async (book: Book, verb: string) => {
    if (listingHasOpenRental(book.id, rentalStore.current)) return 'Close the open rental before changing this listing.'
    try {
      const target = verb === 'Listing published' || verb === 'Listing resumed' ? 'available' : verb === 'Listing paused' ? 'unavailable' : undefined
      market.updateBook(await marketplace.update(book, target))
      setToast(verb + '.')
    } catch (error) { return error instanceof Error ? error.message : 'Could not update the listing.' }
  }
  const deleteListing = async (book: Book) => {
    if (listingHasOpenRental(book.id, rentalStore.current)) return 'Close the open rental before deleting this listing.'
    try {
      await marketplace.delete(book)
      market.removeBook(book.id)
      if (finance.promoted.includes(book.id)) updateFinance(current => ({ ...current, promoted: current.promoted.filter(id => id !== book.id) }))
      setToast('Listing deleted.')
    } catch (error) { return error instanceof Error ? error.message : 'Could not delete the listing.' }
  }
  const rentalView: Role = params.get('view') === 'lender' ? 'lender' : 'borrower'
  const actOnRental = (id: string, role: Role, command: Command) => {
    const today = dateKey(new Date())
    const current = decorateOverdue(rentalStore.current, today)
    const rental = current.find(item => item.id === id)
    if (!reader?.profile || !rental || !rentalRoles(rental, reader.id).includes(role)) return 'This rental action is not available to your account.'
    try { const updated = transition(rental, command, role, current, today); updateRentals(current.map(item => item.id === rental.id ? updated : item)); return undefined }
    catch (error) { if (current !== rentalStore.current) updateRentals(current); return error instanceof Error ? error.message : 'This action could not be completed.' }
  }
  const submitDispute = (input: DisputeInput) => {
    const rental = rentalStore.current.find(item => item.id === input.rentalId)
    if (!reader?.profile || !rental) return 'Choose a rental linked to your account.'
    try {
      const holds = canDispute(rental)
      const submitted = fileCase(input, rental, readerKey, caseStore.current, holds, `case-${crypto.randomUUID().slice(0, 8)}`)
      if (holds) {
        const problem = actOnRental(rental.id, rental.borrower === readerKey ? 'borrower' : 'lender', { kind: 'dispute', reason: `${submitted.category} · ${submitted.id.toUpperCase()}` })
        if (problem) return problem
      }
      updateCases([submitted, ...caseStore.current]); navigate(disputeUrl(`case=${encodeURIComponent(submitted.id)}`))
    } catch (error) { return error instanceof Error ? error.message : 'Unable to file the demo case.' }
  }
  const updateDispute = (id: string, next: DisputeStatus, note: string, reviewer: boolean, staff = false) => {
    const item = caseStore.current.find(entry => entry.id === id)
    const rental = rentalStore.current.find(entry => entry.id === item?.rentalId)
    if (!item || (staff ? !canRunAdmin(adminPrincipal, { kind: 'dispute.review', id, status: next }) : !reader?.profile || !canReadCase(item, rental, readerKey))) return 'This case is not available to your account.'
    try {
      const updated = advanceCase(item, next, note, reviewer ? 'Demo reviewer' : 'Participant')
      if (next === 'Resolved' && item.holdsRental && rental?.status === 'DISPUTED') {
        if (staff) {
          const current = rentalStore.current
          const resumed = transition(rental, { kind: 'resolve' }, 'lender', current, dateKey(new Date()))
          updateRentals(current.map(entry => entry.id === rental.id ? resumed : entry))
        } else {
          const problem = actOnRental(rental.id, rental.borrower === readerKey ? 'borrower' : 'lender', { kind: 'resolve' })
          if (problem) return problem
        }
      }
      updateCases(caseStore.current.map(entry => entry.id === id ? updated : entry))
    } catch (error) { return error instanceof Error ? error.message : 'Unable to update the demo case.' }
  }
  const executeAdmin = (command: AdminCommand, input: string) => {
    const reason = input.trim()
    if (!adminPrincipal || !canRunAdmin(adminPrincipal, command)) return 'Your demo role cannot perform this action.'
    if (reason.length < 8 || reason.length > 600) return 'Enter a reason of 8–600 characters.'
    const at = new Date().toISOString()
    switch (command.kind) {
      case 'user.status': {
        const person = communityStore.current.people.find(item => item.id === command.id)
        if (!person) return 'Reader no longer exists.'
        if (suspendedPeers.includes(command.id) === command.suspended) return 'This reader already has that status.'
        setSuspendedPeers(previous => command.suspended ? [...previous, command.id] : previous.filter(id => id !== command.id))
        break
      }
      case 'listing.remove': return 'Persistent listings must be updated by their owner.'
      case 'post.moderate':
        if (!updateCommunity(demoPerson, { kind: 'moderate', id: command.id, decision: command.decision })) return 'This report no longer allows that action.'
        break
      case 'chat.review': {
        if (!communications.getSnapshot().reports.some(r => r.id === command.id && !r.reviewed)) return 'This report is no longer open.'
        const issue = communications.execute(demoPerson, { action: 'report.review', id: command.id })
        if (issue) return issue
        break
      }
      case 'dispute.review': {
        const issue = updateDispute(command.id, command.status, reason, true, true)
        if (issue) return issue
        break
      }
      case 'verification.review':
        if (!verification.some(v => v.id === command.id && v.status === 'Pending')) return 'This request is no longer pending.'
        setVerification(previous => previous.map(v => v.id === command.id ? { ...v, status: command.status, reviewedAt: at, note: reason } : v))
        break
      case 'config.update':
        if (adminConfig[command.id] === command.enabled) return 'That setting is already applied.'
        if (command.id === 'registrationOpen') return 'Manage Cognito registration through authorized AWS administration.'
        setAdminConfig(previous => ({ ...previous, [command.id]: command.enabled }))
        break
    }
    setAdminAudit(previous => [{ id: `audit-${crypto.randomUUID().slice(0, 8)}`, actor: adminPrincipal.label, action: describeCommand(command), target: command.id, reason, at }, ...previous])
  }
  const account = accountRoutes.find(route => route.path === path)
  const publicPage = publicRoutes.find(route => route.path === path)
  const isAdmin = path === '/admin' || path.startsWith('/admin/')
  const authPath = authPaths.find(route => route === path) as AuthPath | undefined
  const next = validNext(params.get('next'))
  const category = categories.find(item => item === params.get('category')) ?? 'All books'
  const communityRoute = path === '/community' || path.startsWith('/community/')
  const myClubs = community.clubs.filter(club => club.members.includes(communityViewer))
  const circles = myClubs.map(club => club.name)
  const summary = readerSummary(rentals, readerKey, today)
  const available = (book: Book) => {
    const end = addDays(today, book.minDays)
    return Boolean(calculateRental(book, today, today, end, 'Pickup').quote) && !reservationConflict(rentals, book.id, today, end)
  }
  const prefs = getSettings(realtime, communityViewer)
  const watchSnapshot = useRef(new Map<string, boolean>())
  useEffect(() => {
    const next = new Map<string, boolean>()
    for (const [actor, settings] of Object.entries(realtime.settings)) for (const id of settings.watched) {
      const book = catalogBooks.find(b => b.id === id)
      if (!book) continue
      const key = `${actor}:${id}`
      const bookable = available(book)
      next.set(key, bookable)
      if (bookable && watchSnapshot.current.get(key) === false) communications.publishNotice(actor, {
        id: `availability:${crypto.randomUUID()}`, category: 'Availability', title: 'A watched copy is available',
        priority: Object.entries(communityIds.current).some(([email, id]) => id === actor && hasPlan(financeByEmail[email] ?? emptyFinance, 'reader', today)),
        text: `${book.title} · Check the listing for available dates.`, href: href(listingPath(book)), at: new Date().toISOString(),
      })
    }
    watchSnapshot.current = next
  })
  const readerId = (email: string) => email === 'demo-borrower' ? 'arjun' : communityIds.current[email]
  const lenderId = (book: Book, email?: string | null) => (email && readerId(email)) || `lender:${book.id}`
  const rentalPeers = (r: Rental) => [readerId(r.borrower), lenderId(r.book, r.lender)]
  const myRentals = summary.mine
  const getThreadRental = (thread: Thread) => {
    if (thread.kind !== 'direct' || !thread.bookId) return undefined
    const matches = myRentals.filter(r => r.book.id === thread.bookId && rentalPeers(r).every(id => id && thread.peers.includes(id)))
    return matches.find(r => r.id === thread.rentalId) ?? matches[0]
  }
  const openThread = (thread: Omit<Thread, 'messages' | 'at'>) => {
    if (thread.kind === 'direct' && !realtime.threads.some(existing => existing.id === thread.id) && thread.peers.some(id => suspendedPeers.includes(id))) return 'New private contact is paused for this demo reader.'
    const issue = sendChat({ action: 'thread.open', thread })
    if (!issue) navigate(chatHref(thread.id).slice(1))
    return issue
  }
  const startChat = (type: 'rental' | 'reader' | 'club', id: string) => {
    if (!communityViewer) return 'Sign in to start a conversation.'
    if (type === 'club') {
      const club = myClubs.find(c => c.id === id)
      return club ? openThread({ id: clubThread(club.id), kind: 'club', name: club.name, clubId: club.id, bookId: club.bookId, peers: [] }) : 'Join this club before opening its group chat.'
    }
    if (type === 'reader') {
      const person = community.people.find(p => p.id === id && p.id !== communityViewer)
      return person ? openThread({ id: privateThread(communityViewer, id), kind: 'direct', name: 'BookLoop reader chat', peers: [communityViewer, id] }) : 'This reader is not available.'
    }
    const rental = myRentals.find(r => r.id === id)
    if (!rental) return 'This rental is not available to your account.'
    const [borrower, lender] = rentalPeers(rental)
    if (!borrower) return 'This borrower is not available.'
    return openThread({ id: privateThread(borrower, lender, rental.book.id), kind: 'direct', name: rental.book.title, peers: [borrower, lender], bookId: rental.book.id, rentalId: rental.id, names: { [borrower]: rental.borrowerName, [lender]: demoContactNames[lender] ?? rental.lenderName } })
  }
  const contactListing = (book: Book) => {
    const owner = listings.find(item => item.book.id === book.id)?.email
    if (!communityViewer || owner === readerKey) return 'This lender is not available for chat.'
    const lender = lenderId(book, owner)
    const name = lenderName(book)
    return openThread({ id: privateThread(communityViewer, lender, book.id), kind: 'direct', name: book.title, bookId: book.id, peers: [communityViewer, lender], names: { [lender]: demoContactNames[lender] ?? (name === unavailable ? 'BookLoop demo lender' : name) } })
  }
  const threads = realtime.threads.filter(thread => hasChatAccess(thread, communityViewer, clubMembers))
  const myCases = cases.filter(item => canReadCase(item, rentals.find(r => r.id === item.rentalId), readerKey))
  const safetyContacts = [...new Map([
    ...Object.entries(demoContactNames).map(([id, name]) => [id, { id, name }] as const),
    ...threads.flatMap(thread => Object.entries(thread.names ?? {}).map(([id, name]) => [id, { id, name }] as const)),
    ...community.people.map(person => [person.id, { id: person.id, name: person.name }] as const),
  ]).values()].filter(contact => contact.id !== communityViewer)
  const safetySettings = <SafetySettings key={communityViewer} prefs={prefs} send={sendChat} contacts={safetyContacts}/>
  const announce = (recipient: string, title: string, text: string, link: string, ref?: { post?: string; club?: string }) => {
    if (recipient === communityViewer) return
    communications.publishNotice(recipient, { id: `community:${crypto.randomUUID()}`, title, text, href: href(link), category: 'Community', at: new Date().toISOString(), source: communityViewer, ...ref })
  }
  const social = {
    state: community, viewer: communityViewer, books: catalogBooks, location,
    available, openChat: (type: 'club' | 'reader', id: string) => { const issue = startChat(type, id); if (issue) setToast(issue) },
    send: (action: Intent) => {
      const before = communityStore.current
      if (!updateCommunity(communityViewer, action)) return false
      const after = communityStore.current
      const name = after.people.find(p => p.id === communityViewer)?.name ?? 'A reader'
      if (action.kind === 'follow' && after.follows[communityViewer]?.includes(action.id)) announce(action.id, `${name} followed you`, 'Open their reader profile.', communityPath('reader', communityViewer))
      if (action.kind === 'like' || action.kind === 'comment') {
        const post = after.posts.find(p => p.id === action.id)
        if (post && (action.kind === 'comment' || post.likes.includes(communityViewer))) {
          const parent = action.kind === 'comment' ? post.comments.find(c => c.id === action.entry.parent) : undefined
          const recipients = new Set([post.author, ...(parent ? [parent.author] : [])])
          recipients.forEach(id => announce(id, action.kind === 'like' ? `${name} liked your post` : `${name} joined the discussion`, 'Open the community discussion.', communityPath('post', post.id), { post: post.id }))
        }
      }
      if (action.kind === 'approve') {
        const club = after.clubs.find(c => c.id === action.id)
        if (club) announce(action.person, action.yes ? 'Club membership approved' : 'Club membership declined', club.name, communityPath('club', club.id))
      }
      if (action.kind === 'post' && action.post.club) {
        const club = after.clubs.find(c => c.id === action.post.club)
        club?.members.forEach(id => announce(id, `New discussion in ${club.name}`, `${name} shared a club post.`, communityPath('post', action.post.id), { club: club.id, post: action.post.id }))
      }
      if (action.kind === 'membership') {
        const club = communityStore.current.clubs.find(c => c.id === action.id)
        if (club) {
          const joined = club.members.includes(communityViewer)
          const wasMember = before.clubs.find(c => c.id === action.id)?.members.includes(communityViewer)
          if (joined || wasMember) updateData(value => addActivity(value, club.name, joined ? 'Joined reading club' : 'Left reading club', href(communityPath('club', club.id))))
          if (joined && !wasMember) announce(club.host, 'A reader joined your club', `${name} · ${club.name}`, communityPath('club', club.id), { club: club.id })
          if (club.pending.includes(communityViewer)) announce(club.host, 'New club join request', `${name} · ${club.name}`, communityPath('club', club.id), { club: club.id })
        }
      }
      return true
    },
  }
  const { timeline } = readerFeed(summary.mine, readerKey, data.activity, today)
  const canSeeNotice = (n: Notice) => (!n.thread || threads.some(t => t.id === n.thread))
    && (!n.club || clubMembers(n.club).includes(communityViewer))
    && (!n.post || community.posts.some(p => p.id === n.post && postVisible(community, p, communityViewer)))
  const notices = filterNotices(realtime, communityViewer, rentalNotices(myRentals, readerKey, today), canSeeNotice)
  const unread = notices.filter(n => !prefs.read.includes(n.id)).length
  const unreadMessages = threads.reduce((sum, thread) => sum + unreadChat(realtime, thread, communityViewer), 0)
  const markRead = (ids: string[]) => { sendChat({ action: 'notice.read', ids }) }
  const shelfCategories = catalogBooks.filter(book => saved.has(book.id) || data.reading.some(entry => entry.bookId === book.id)).map(book => book.category)
  const recommendationScore = (book: Book) => Number(Boolean(reader?.profile?.categories.includes(book.category))) * 4
    + (readerPlus ? shelfCategories.filter(category => category === book.category).length * 3 + (book.city === reader?.profile?.city ? 2 : 0) : 0)
  const recommendations = catalogBooks.filter(book => !book.paused && book.availability === 'Available' && !saved.has(book.id) && !myListings.some(item => item.id === book.id) && !reservationConflict(rentals, book.id, today, addDays(today, book.minDays)))
    .sort((a, b) => recommendationScore(b) - recommendationScore(a) || b.popularity - a.popularity)
  const recommended = [...new Set(recommendations.map(book => book.workId))].slice(0, readerPlus ? 6 : 3).flatMap(id => recommendations.find(book => book.workId === id) ?? [])
  const detail = detailId ? market.detail?.book ?? myListings.find(book => book.id === detailId && book.paused) : undefined
  const heroBook = catalogBooks.find(book => book.id === 'midnight') ?? catalogBooks[0]
  const featuredBooks = ['money', 'midnight', 'habits', 'small'].flatMap(id => catalogBooks.filter(book => book.id === id && !book.paused))
  const gateAccount = account && path !== membershipPath && !reader?.profile
  const listingDraft = path === '/account/listings' && reader?.profile ? loadDraft(reader.id, reader.profile) : null
  const ownVerification = verification.find(v => v.email === readerKey)
  const accountSource = path === '/account/listings' ? market.mine : path === '/account/bookshelf' ? market.wishlist : undefined
  if ((authPath || isAdmin || gateAccount) && sessionCheck !== 'ready') return <main className={`${wrap} py-9`}>
    {sessionCheck === 'checking' ? <Skeleton label="Checking your session"/> : <>
      <ErrorState message="Could not check your session. Try again."/>
      <Action className="mt-3" onClick={() => { setSessionCheck('checking'); setSessionAttempt(attempt => attempt + 1) }}>Retry</Action>
    </>}
  </main>
  if (isAdmin) return adminPrincipal ? <AdminWorkspace path={path} initialRecord={params.get('record')} principal={adminPrincipal} leave={() => setAdminSession(false)} execute={executeAdmin}
    data={{ today, books: catalogBooks, removed: removedListings, rentals, finance: financeByEmail, community, accounts: [], profiles: communityIds.current, suspendedPeers, cases, verification, config: adminConfig, audit: adminAudit, listingReports: reports, chatReports: realtime.reports }}/> :
    <AdminAccess canEnter={eligibleForAdmin} signInHref={!reader ? withNext('/signin', location) : undefined} enter={() => {
      if (!eligibleForAdmin) return
      setAdminSession(true)
      setAdminAudit(previous => [{ id: `audit-${crypto.randomUUID().slice(0, 8)}`, actor: demoOperator.label, action: 'Opened demo administration', target: 'Session sandbox', reason: 'Started an explicit demo operator session.', at: new Date().toISOString() }, ...previous])
    }}/>
  return <div className="flex min-h-dvh flex-col">
    <a href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
    <Header path={path} reader={reader} unread={unread} onSearch={() => { setDraft(search); setMenu('search') }} onMenu={setMenu}/>
    <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
      {path === '/' && market.publicList.error && <div className={`${wrap} pt-4`}><ErrorState message={market.publicList.error}/><Action className="mt-2" onClick={market.publicList.retry}>Retry marketplace</Action></div>}
      {reader && accountSource?.partial && <p className={`${wrap} py-3 text-sm text-muted`}>Showing the first 500 records.</p>}
      {reader && accountSource?.error && <div className={`${wrap} pt-4`}><ErrorState message={accountSource.error}/><Action className="mt-2" onClick={accountSource.retry}>Retry</Action></div>}
      {path === '/' ? <Landing signedIn={Boolean(reader)} featured={<BookGrid books={featuredBooks} featured {...actions}/>} onSearch={searchBooks} onOpenModel={() => heroBook ? openBook(heroBook, true) : navigate('/marketplace')}/> :
        path === '/marketplace' ? <Marketplace key={location} actions={actions} search={search} onSearch={updateSearch} initialCategory={category} source={market.publicList} profile={reader?.profile ?? null} promoted={promotedIds} recentSearches={recentSearches} clearHistory={() => setRecentSearches([])} viewed={recentViews.flatMap(book => catalogBooks.find(item => item.id === book.id && !item.paused) ?? [])}/> :
        path === '/concierge' ? <Concierge key={readerKey} history={conciergeHistory[readerKey] ?? []}
          context={{ inventory: catalogBooks, today, city: reader?.profile?.city ?? '', rates: ratesFor, reserved: (book, start, end) => reservationConflict(rentalStore.current, book.id, start, end) }}
          onTurn={turn => setConciergeHistory(state => ({ ...state, [readerKey]: [...(state[readerKey] ?? []).filter(item => item.id !== turn.id), turn] }))}
          onClear={() => setConciergeHistory(state => ({ ...state, [readerKey]: [] }))}
          onPreview={book => openBook(book, true)}/> :
        detail ? <BookDetails key={detail.id} book={detail} books={catalogBooks} saved={saved.has(detail.id)} toggleSaved={() => actions.toggle(detail)}
          discussionCount={community.posts.filter(post => post.workId === detail.workId && postVisible(community, post, communityViewer)).length}
          signedIn={Boolean(reader?.profile)} signInPath={reader ? '/onboarding' : '/signin'} own={myListings.some(book => book.id === detail.id)}
          rates={ratesFor(detail)} reserved={(start, end) => reservationConflict(rentals, detail.id, start, end)}
          onMessage={() => contactListing(detail)} watched={prefs.watched.includes(detail.id)}
          onWatch={() => { sendChat({ action: 'availability.watch', id: detail.id }); setToast(prefs.watched.includes(detail.id) ? 'Availability watch removed.' : 'Watching this copy in this demo session.') }}
          onReport={text => setReports(current => [...current, { book: detail, text }])}
          onRequest={quote => {
            if (!reader?.profile) return 'Sign in to request this copy.'
            if (!adminConfig.rentalsOpen) return 'New rental requests are temporarily paused in this demo.'
            const owner = listings.find(item => item.book.id === detail.id)?.email ?? null
            const name = lenderName(detail)
            try {
              const day = dateKey(new Date())
              const rental = createRental(rentalStore.current, detail, quote, reader.id, reader.profile.name, owner, name === unavailable ? 'BookLoop demo lender' : name, day, ratesFor(detail, day))
              updateRentals([rental, ...rentalStore.current]); setToast('Rental request saved in this session.'); navigate(rentalHref(rental.id, 'borrower').slice(1))
            } catch (error) { return error instanceof Error ? error.message : 'Unable to request this rental.' }
          }}/> :
        detailId ? <div className={wrap + ' py-9'}>{market.detail?.error ? <><ErrorState message={market.detail.error}/><Action className="mt-3" onClick={market.retryDetail}>Retry listing</Action></> : <Skeleton label="Loading listing"/>}</div> :
        authPath ? <AuthPages key={location} path={authPath} reader={reader} next={next} resetComplete={params.get('reset') === 'success'} emailVerified={params.get('verified') === 'success'} navigate={navigate} onSession={setSession}/> :
        communityRoute ? <CommunityHub key={location} social={social} path={path} query={params.get('q') ?? ''} campus={reader?.profile?.institution ?? ''}/> :
        path === membershipPath && !reader?.profile ? <div className={`${wrap} py-9 sm:py-12`}><MembershipWorkspace account={emptyFinance} today={today} email="" profileReady={false} signedIn={Boolean(reader)} onAction={managePlan}/></div> :
        gateAccount ? <div className={`${wrap} py-9`}><PageTitle label={account.label} description={account.description} tag="Reader workspace"/><div className="mt-5"><Empty title={reader ? 'Complete your reader profile' : 'Sign in to your BookLoop account'}>
          <p>One account lets you borrow books and lend from your own shelf.</p><div className="mt-3 flex flex-wrap justify-center gap-2"><ActionLink variant="primary" href={withNext(reader ? '/onboarding' : '/signin', location)}>{reader ? 'Set up profile' : 'Sign In'} <ArrowRight size={17}/></ActionLink>{!reader && <ActionLink variant="secondary" href={withNext('/signup', location)}>Get Started</ActionLink>}</div>
        </Empty></div></div> :
        path === listPath && reader?.profile ? <ListingForm key={reader.id} profile={reader.profile} email={reader.id} inventory={catalogBooks} lenderBps={accountRates(emptyFinance, finance, today).lenderBps} onPublish={async (book, status, photos) => { await publishCopy(book, status, photos); navigate('/account/listings' + (status === 'draft' ? '?tab=Draft' : '')) }}/> :
        reader && accountSource?.loading ? <div className={`${wrap} py-9`}><Skeleton label="Loading your account records"/></div> :
        account ? <Workspace path={path} reader={reader} counts={{ '/account/notifications': unread, '/account/messages': unreadMessages }}>{!['/account', '/account/trust', '/account/disputes'].includes(path) && !financePaths.includes(path) && <PageTitle label={account.label} description={account.description} tag="Reader workspace"/>}
          {path === '/account' && reader?.profile ? <ReaderDashboard profile={reader.profile} email={reader.email} summary={summary} read={prefs.read} books={recommended} actions={actions} notices={notices} timeline={timeline} onRead={markRead} plus={readerPlus}/> :
            path === '/account/bookshelf' ? <Bookshelf key={readerKey} tab={params.get('tab')} entries={data.reading} goal={data.goal} wishlist={savedBooks} owned={myListings} catalogBooks={catalogBooks} actions={actions} signedIn={Boolean(reader?.profile)} clearWishlist={() => setConfirm(true)} plus={readerPlus}
              saveGoal={goal => { updateData(value => ({ ...value, goal })); setToast('Reading goal saved.') }}
              saveEntry={entry => { updateData(value => ({ ...value, reading: value.reading.some(item => item.id === entry.id) ? value.reading.map(item => item.id === entry.id ? entry : item) : [...value.reading, entry] })); setToast('Bookshelf updated.'); navigate(`/account/bookshelf?tab=${encodeURIComponent(entry.status)}`) }}
              removeEntry={id => { updateData(value => ({ ...value, reading: value.reading.filter(item => item.id !== id) })); setToast('Reading entry removed.') }}/> :
            path === '/account/listings' && reader?.profile ? <Listings key={`${readerKey}:${draftRefresh}`} books={myListings} rentals={rentals} draft={listingDraft?.resumed ? listingDraft.draft : undefined} tab={params.get('tab')} views={listingViews} onSave={updateListing} onDelete={deleteListing}
              pro={lenderPro} profile={reader.profile} promoted={promotedIds} onBulk={async drafts => { if (!lenderPro) return 'Lender Pro is required for bulk listings.'; try { for (const draft of drafts) await publishCopy(draft) } catch (error) { return error instanceof Error ? error.message : 'Some copies could not be published.' } }}
              onPromote={id => {
                if (!lenderPro || !myListings.some(book => book.id === id && (finance.promoted.includes(id) || (!book.paused && book.availability === 'Available')))) return 'Only available listings can be promoted.'
                return updateFinance(state => ({ ...state, promoted: state.promoted.includes(id) ? state.promoted.filter(item => item !== id) : [...state.promoted, id] }))
              }} onDiscard={() => {
              try { localStorage.removeItem(draftKey(reader.id)); setDraftRefresh(n => n + 1); setToast('Draft discarded.') } catch { setToast('Could not remove the draft from this device.') }
            }}/> :
            path === '/account/rentals' && reader ? <RentalWorkspace rentals={rentals} email={reader.id} id={params.get('id')} view={rentalView} tab={params.get('tab')} onCommand={actOnRental} onMessage={id => startChat('rental', id)}/> :
            path === '/account/trust' && reader?.profile ? <TrustWorkspace key={readerKey} name={reader.profile.name} email={readerKey} rentals={rentals} community={community} viewer={communityViewer} verification={ownVerification} verify={() => setVerification(state => state.some(v => v.email === readerKey && v.status !== 'Declined') ? state : [{ id: `verify-${crypto.randomUUID().slice(0, 8)}`, email: readerKey, at: new Date().toISOString(), status: 'Pending' }, ...state])} safety={safetySettings}
              reportCounts={{ cases: myCases.filter(item => !terminalCase(item)).length, readers: realtime.reports.filter(item => item.by === communityViewer).length, posts: community.reports.filter(item => item.from === communityViewer).length }}/> :
            path === '/account/disputes' && reader ? <DisputeCenter key={`${readerKey}:${location}`} cases={myCases} rentals={myRentals} email={readerKey} rentalRef={params.get('rental')} selectedId={params.get('case') ?? myCases.find(item => item.rentalId === params.get('rental'))?.id ?? null} file={submitDispute} update={updateDispute}/> :
            path === '/account/impact' && reader ? <Impact summary={summary} email={reader.id} circles={circles}/> :
            path === '/account/earnings' && reader ? <Earnings key={readerKey} rentals={rentals} account={finance} email={readerKey} today={today}
              onRequest={() => updateFinance(state => requestPayout(state, rentalStore.current, readerKey), { title: 'Mock payout requested', text: 'The amount is reserved from your available balance. No real transfer was initiated.', category: 'Payments', path: '/account/earnings' })}
              onComplete={id => updateFinance(state => completePayout(state, id), { title: 'Mock payout completed', text: 'The payout is recorded in your sandbox history. No real funds moved.', category: 'Payments', path: '/account/earnings' })}/> :
            path === '/account/billing' && reader ? <Billing key={`${readerKey}:${params.get('tab') ?? ''}`} rentals={rentals} account={finance} email={readerKey} today={today} initialTab={params.get('tab')}/> :
            path === membershipPath && reader ? <MembershipWorkspace key={readerKey} account={finance} today={today} email={readerKey} profileReady signedIn onAction={managePlan}/> :
            path === '/account/notifications' ? <NotificationCenter key={communityViewer} notices={notices} prefs={prefs} books={catalogBooks} send={sendChat}/> :
            path === '/account/settings' && reader?.profile ? <div className="mt-5 space-y-4"><div className="rounded-lg border border-rule bg-white p-5"><div className="flex items-center gap-3"><ReaderAvatar reader={reader} key={reader.profile.photo}/><div className="min-w-0"><p className="text-sm font-semibold text-forest">{reader.profile.name}</p><p className="break-all text-sm text-muted">{reader.email}</p></div></div><p className="mt-4 text-sm text-muted">{reader.profile.city}{reader.profile.institution ? ` · ${reader.profile.institution}` : ''}</p><div className="mt-4 flex flex-wrap gap-2"><ActionLink href={withNext('/onboarding', path)} variant="secondary">Edit profile</ActionLink><ActionLink href={href('/account/trust')}>Account verification <ArrowRight size={16}/></ActionLink></div></div>{safetySettings}</div> :
            path === '/account/messages' ? <Messaging key={communityViewer} state={realtime} actor={communityViewer} email={readerKey} people={community.people} threads={threads} books={catalogBooks} selected={params.get('chat') ?? params.get('id')} members={clubMembers} getRental={getThreadRental} send={sendChat} start={startChat} choices={[
              ...myRentals.map(r => ({ type: 'rental' as const, id: r.id, name: r.book.title, detail: `${r.borrower === readerKey ? demoContactNames[lenderId(r.book, r.lender)] ?? r.lenderName : r.borrowerName} · ${labels[r.status]}` })),
              ...community.people.filter(p => p.id !== communityViewer).map(p => ({ type: 'reader' as const, id: p.id, name: p.name, detail: p.campus })),
              ...myClubs.map(c => ({ type: 'club' as const, id: c.id, name: c.name, detail: `${c.private ? 'Private' : 'Public'} club · ${c.members.length} members` })),
            ]}/> : <RoutePreview label={account.label}/>}
        </Workspace> : publicPage ? <div className={`${wrap} py-9`}><PageTitle label={publicPage.label} description={publicPage.description} tag="Discover BookLoop"/><RoutePreview label={publicPage.label}/></div> :
        <div className={`${wrap} py-9`}><Empty title="This page isn’t in the catalog"><a className={buttonClass.secondary} href={href('/')}>Back to BookLoop</a></Empty></div>}
    </main>
    <div className={detail ? 'pb-20 md:pb-0' : ''}><Footer signedIn={Boolean(reader)}/></div>
    {menu === 'search' && <Dialog title="Find a book" onClose={() => setMenu(null)}><form onSubmit={submitSearch}>
      <label htmlFor="search-books" className="mb-2 block text-sm font-medium">Search by title, author, ISBN, subject or keyword</label>
      <div className="flex flex-wrap gap-2 sm:flex-nowrap"><input autoFocus id="search-books" type="search" className={fieldClass} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Try Midnight Library" /><button className={buttonClass.primary} type="submit"><Search size={17}/>Search</button></div>
    </form></Dialog>}
    {(menu === 'account' || menu === 'navigation') && <Dialog drawer title={menu === 'account' ? 'Your account' : 'BookLoop navigation'} onClose={() => setMenu(null)}>
      {reader && <div className="mb-3 flex items-center gap-3 rounded-md bg-mosswash p-3"><ReaderAvatar reader={reader} key={reader.profile?.photo}/><div className="min-w-0"><p className="truncate text-sm font-semibold text-forest">{reader.profile?.name ?? reader.email}</p><p className="text-sm text-muted">Reader account</p></div></div>}
      <nav aria-label="All BookLoop destinations" className="grid gap-0.5">
        {menu === 'navigation' && publicNav.map(({ path: link, label, url, icon: Icon }) => <ActionLink key={link} variant="quiet" className="justify-start" href={url} aria-current={path === link ? 'page' : undefined} onClick={() => setMenu(null)}><Icon size={17}/>{label}</ActionLink>)}
        {reader ? <>
          {accountRoutes.map(({ path: link, label, icon: Icon }) => <ActionLink key={link} variant="quiet" className={`justify-start ${path === link ? 'bg-mosswash' : ''}`} href={href(link)} aria-current={path === link ? 'page' : undefined} onClick={() => setMenu(null)}><Icon size={17}/>{label}</ActionLink>)}
          <Action variant="quiet" className="justify-start" onClick={() => void signOut()}><LogOut size={17}/> Sign out</Action>
        </> : <>
          <ActionLink variant="quiet" className="justify-start" href={href('/account/bookshelf')} onClick={() => setMenu(null)}><Bookmark size={17}/> My Bookshelf</ActionLink>
          <ActionLink variant="quiet" className="justify-start" href={href('/signin')} onClick={() => setMenu(null)}><LogIn size={17}/> Sign In</ActionLink>
          <ActionLink variant="quiet" className="justify-start" href={href('/signup')} onClick={() => setMenu(null)}><Sparkles size={17}/> Get Started</ActionLink>
        </>}
      </nav>
    </Dialog>}
    {preview && <BookDialog key={preview.book.id} inventory={catalogBooks} book={catalogBooks.find(book => book.id === preview.book.id) ?? preview.book} startIn3D={preview.startIn3D} actions={actions} close={() => setPreview(null)} onOpenCopy={actions.open}/>}
    {confirm && <Confirmation title="Clear your wishlist?" message="This removes the saved copies shown here from your account." confirmLabel="Clear wishlist" onClose={() => setConfirm(false)} onConfirm={() => void clearWishlist()}/>}
    <div role="status" className={toast ? 'fixed right-4 bottom-4 z-30 flex max-w-[calc(100%-2rem)] items-center gap-2 rounded-md bg-forest py-1 pl-4 pr-1 text-sm text-white shadow-lg' : 'sr-only'}>{toast && <><Check size={18}/>{toast}<IconButton label="Dismiss notification" onClick={() => setToast('')} className="text-white hover:bg-white/15"><X size={17}/></IconButton></>}</div>
  </div>
}

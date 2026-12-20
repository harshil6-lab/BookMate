import { ArrowRight, Bell, BookOpen, Bookmark, Check, CircleHelp, Crown, LogIn, LogOut, MapPin, Menu, Plus, Search, Sparkles, Users, X } from 'lucide-react'
import { Component, lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { accountRoutes, authPaths, disputeUrl, listPath, membershipPath, publicRoutes, rentalHref, type AuthPath } from './routes'
import { categories, inr, type Book, type ListingDraft } from './catalog'
import { useMarket } from './marketplace/useMarket'
import { useRentals } from './rentals/useRentals'
import { message as rentalError, type FinanceCommand, type RentalCommand } from './rentals/api'
import { Avatar, Badge, buttonClass, Confirmation, CoverFallback, Dialog, Empty, ErrorState, fieldClass, IconButton, Skeleton } from './ui'
import { authService } from './auth/cognito'
import BrandLogo from './BrandLogo'
import type { AuthenticatedReader as Reader } from './auth/identity'
import { demoReaderEmail } from './demoIdentity'
import { Action, ActionLink, sectionHref, withNext } from './publicUi'
import { CssBook } from './MarketBookCard'
import { addDays, businessDay, calculateRental, lenderName, listingPath, unavailable } from './listingDetails'
import { draftKey, loadDraft } from './listingServices'
import { labels, reservationConflict, type Rental, type Role } from './rentalLifecycle'
import { demoReader, emptyReader, listingHasOpenRental, readerFeed, readerSummary, type ReaderData } from './readerData'
import { type Intent } from './communityState'
import { useCommunity } from './community/useCommunity'
import { toCommand } from './community/commands'
import { filterNotices } from './notificationModel'
import { useRealtime } from './realtime/useRealtime'
import { chatHref, getSettings, unreadChat, type ChatCommand, type Thread } from './realtime'
import { accountRates, emptyFinance, hasPlan, plans, type PaidPlan, type PlanAction } from './finance'
import { canReadCase, terminalCase, type DisputeInput, type DisputeStatus } from './trustModel'
import { sendListingReport, useVerification } from './admin/useAdmin'

const AuthPages = lazy(() => import('./AuthPages'))
const Landing = lazy(() => import('./Landing'))
const ListingForm = lazy(() => import('./ListingForm'))
const Marketplace = lazy(() => import('./Marketplace'))
const Concierge = lazy(() => import('./Concierge'))
const BookDetails = lazy(() => import('./BookDetails'))
const RentalWorkspace = lazy(() => import('./RentalWorkspace'))
const ReaderDashboard = lazy(() => import('./ReaderDashboard'))
const Impact = lazy(() => import('./ReaderDashboard').then(module => ({ default: module.Impact })))
const Bookshelf = lazy(() => import('./LibraryWorkspace').then(module => ({ default: module.Bookshelf })))
const Listings = lazy(() => import('./LibraryWorkspace').then(module => ({ default: module.Listings })))
const CommunityHub = lazy(() => import('./CommunityHub'))
const Messaging = lazy(() => import('./Messaging'))
const NotificationCenter = lazy(() => import('./NotificationCenter'))
const Billing = lazy(() => import('./FinanceWorkspace').then(module => ({ default: module.Billing })))
const Earnings = lazy(() => import('./FinanceWorkspace').then(module => ({ default: module.Earnings })))
const MembershipWorkspace = lazy(() => import('./FinanceWorkspace').then(module => ({ default: module.MembershipWorkspace })))
const TrustWorkspace = lazy(() => import('./TrustWorkspace'))
const DisputeCenter = lazy(() => import('./TrustWorkspace').then(module => ({ default: module.DisputeCenter })))
const SafetySettings = lazy(() => import('./TrustWorkspace').then(module => ({ default: module.SafetySettings })))
const AdminWorkspace = lazy(() => import('./AdminWorkspace'))
const AdminAccess = lazy(() => import('./AdminWorkspace').then(module => ({ default: module.AdminAccess })))
const BookModel = lazy(() => import('./BookModel'))
const wrap = 'mx-auto w-full max-w-[1424px] px-5 sm:px-8 xl:px-14'
const eyebrow = 'text-xs font-bold uppercase tracking-[0.19em] text-forest'
const heading = 'font-editorial text-[clamp(2rem,4vw,2.65rem)] leading-tight font-semibold tracking-[-.025em] text-forest'
class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <div className={`${wrap} py-9`}><ErrorState message="This page could not load." onRetry={() => window.location.reload()}/></div> : this.props.children
  }
}
function RouteContent({ children }: { children: ReactNode }) {
  return <RouteErrorBoundary><Suspense fallback={<div className={`${wrap} py-9`}><Skeleton label="Loading page"/></div>}>{children}</Suspense></RouteErrorBoundary>
}
const href = (path: string) => `#${path}`
const getLocation = () => {
  const hashRoute = window.location.hash.slice(1)
  if (hashRoute) return hashRoute
  if (import.meta.env.MODE !== 'hosting') return '/'
  return (window.location.pathname.replace(/\/$/, '') || '/') + window.location.search
}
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
  return <a href={href('/')} className="inline-flex min-h-11 shrink-0 items-center gap-2.5 text-forest" aria-label="BookMate home">
    <BrandLogo decorative/>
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
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule py-2 text-sm text-muted"><p>© {new Date().getFullYear()} BookMate</p><p>Marketplace and account preview · India</p><ActionLink href={href('/admin')}>Administration sandbox <ArrowRight size={14}/></ActionLink></div>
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

  const communityViewer = reader?.profile ? reader.id : ''

  const [adminSession, setAdminSession] = useState(false)
  const [menu, setMenu] = useState<'navigation' | 'account' | 'search' | null>(null)
  const [search, setSearch] = useState(() => new URLSearchParams(getLocation().split('?')[1]).get('q') ?? '')
  const [draft, setDraft] = useState('')
  const [dataByEmail, setDataByEmail] = useState<Record<string, ReaderData>>({ [demoReaderEmail]: demoReader })

  const [listingViews, setListingViews] = useState<Record<string, number>>({})
  const [draftRefresh, setDraftRefresh] = useState(0)
  const readerKey = reader?.id ?? ''
  const detailId = path.startsWith('/books/') ? path.slice(7) : ''
  const readerWorkspace = !path.startsWith('/admin') && !authPaths.some(route => route === path)
  const market = useMarket(readerKey, detailId, readerWorkspace)
  const marketplace = market.api
  const catalogBooks = market.publicList.books
  const savedBooks = market.wishlist.books
  const myListings = market.mine.books
  const listings = [...catalogBooks, ...myListings].map(book => ({ email: book.owner?.id ?? '', book }))
  const pendingWishes = useRef(new Set<string>())
  const eligibleForAdmin = Boolean(reader?.roles.includes('admin'))
  const adminPrincipal = eligibleForAdmin && adminSession && reader ? { id: reader.id, label: reader.profile?.name ?? 'Administrator', roles: ['operator'] as const } : null
  const verificationRequest = useVerification(path === '/account/trust' ? communityViewer : '')
  const communityData = useCommunity(communityViewer, path, eligibleForAdmin)
  const community = communityData.state
  const clubMembers = (id: string) => community.clubs.find(club => club.id === id)?.members ?? []
  const rentalData = useRentals(reader?.profile && !path.startsWith('/admin') ? readerKey : '', false, path === '/account/rentals' ? params.get('id') ?? '' : '')
  const messaging = useRealtime(readerWorkspace ? communityViewer : '', path === '/account/messages' ? params.get('chat') ?? params.get('id') ?? '' : undefined, Boolean(adminPrincipal && path.startsWith('/admin')), () => void rentalData.refresh())
  const realtime = messaging.state
  const sendChat = (command: ChatCommand) => messaging.api.send(command)
  const rentals = rentalData.own?.rentals ?? []
  const cases = rentalData.own?.cases ?? []
  const today = rentalData.own?.today ?? businessDay(new Date())
  const finance = rentalData.own?.account ?? emptyFinance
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
  const setSession = setReader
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
  const previousFocusedLocation = useRef(location)
  const landingSection = path === '/' ? new URLSearchParams(query).get('section') : null
  useEffect(() => {
    const navigated = previousFocusedLocation.current !== location
    previousFocusedLocation.current = location
    if (!navigated || landingSection) return
    window.scrollTo(0, 0)
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [location, landingSection])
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
    messaging.api.stop()
    try { await authService.signOut() }
    catch { messaging.api.start(); setToast('Could not sign out. Try again.'); return }
    setAdminSession(false); setReader(null); setRecentSearches([]); setRecentViews([]); setMenu(null); setToast('You’ve signed out.'); navigate('/')
  }

  const changeFinance = async (command: FinanceCommand, success?: string) => {
    if (!reader?.profile) return 'Sign in with a reader profile to continue.'
    try {
      await rentalData.api.finance(command)
      await rentalData.refresh()
      if (command.kind === 'promote') market.publicList.retry()
      if (success) setToast(success)
    } catch (error) { return rentalError(error) }
  }
  const managePlan = (plan: PaidPlan, action: PlanAction) => changeFinance({ kind: 'plan', plan, action }, `${plans[plan].name} updated.`)
  const ratesFor = (_book: Book, day = today) => accountRates(finance, emptyFinance, day)
  const promotedIds = new Set([...catalogBooks.filter(book => book.promoted).map(book => book.id), ...(lenderPro ? finance.promoted : [])])
  const publishCopy = async (draft: ListingDraft, status: 'available' | 'draft' = 'available', photos: Parameters<typeof marketplace.create>[2] = {}) => {
    const book = await marketplace.create(draft, status, photos)
    market.updateBook(book)
    setToast(status === 'draft' ? 'Draft saved.' : 'Listing published.')
  }
  const updateListing = async (book: Book, verb: string) => {
    if (listingHasOpenRental(book.id, rentals)) return 'Close the open rental before changing this listing.'
    try {
      const target = verb === 'Listing published' || verb === 'Listing resumed' ? 'available' : verb === 'Listing paused' ? 'unavailable' : undefined
      market.updateBook(await marketplace.update(book, target))
      setToast(verb + '.')
    } catch (error) { return error instanceof Error ? error.message : 'Could not update the listing.' }
  }
  const deleteListing = async (book: Book) => {
    if (listingHasOpenRental(book.id, rentals)) return 'Close the open rental before deleting this listing.'
    try {
      await marketplace.delete(book)
      market.removeBook(book.id)
      setToast('Listing deleted.')
    } catch (error) { return error instanceof Error ? error.message : 'Could not delete the listing.' }
  }
  const rentalView: Role = params.get('view') === 'lender' ? 'lender' : 'borrower'
  const actOnRental = async (id: string, _role: Role, command: RentalCommand) => {
    if (!reader?.profile) return 'Sign in with a reader profile to continue.'
    try {
      await rentalData.api.command(id, command)
      await rentalData.refresh()
      if (['accept', 'cancel', 'verify', 'inspect', 'case'].includes(command.kind)) {
        market.mine.retry()
        market.publicList.retry()
      }
    } catch (error) { return rentalError(error) }
  }
  const submitDispute = async (input: DisputeInput) => {
    try {
      await rentalData.api.command(input.rentalId, { kind: 'fileCase', input })
      const refreshed = await rentalData.refresh()
      const filed = refreshed?.cases.find(item => item.rentalId === input.rentalId && !terminalCase(item))
      if (filed) navigate(disputeUrl(`case=${encodeURIComponent(filed.id)}`))
      else navigate(disputeUrl(`rental=${encodeURIComponent(input.rentalId)}`))
    } catch (error) { return rentalError(error) }
  }
  const updateDispute = async (id: string, status: DisputeStatus, note: string, _reviewer: boolean, staff = false) => {
    const item = (staff ? rentalData.queue?.cases : cases)?.find(entry => entry.id === id)
    if (!item) return 'This case is not available to your account.'
    return actOnRental(item.rentalId, 'borrower', { kind: 'case', id, status, note })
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

  const myRentals = summary.mine

  const getThreadRental = (thread: Thread) => myRentals.find(r => r.id === thread.rentalId)
    ?? myRentals.find(r => r.book.id === thread.bookId && r.lender && thread.peers.includes(r.borrower) && thread.peers.includes(r.lender))
  const openChat = async (input: Parameters<typeof messaging.api.create>[0]) => {
    if (!communityViewer) return 'Sign in to start a conversation.'
    try {
      const thread = await messaging.api.create(input)
      await messaging.api.refresh()
      navigate(chatHref(thread.id).slice(1))
    } catch (error) { return error instanceof Error ? error.message : 'Could not open this conversation.' }
  }
  const startChat = (type: 'rental' | 'reader' | 'club', id: string): Promise<string | undefined> => {
    if (type === 'club' && !myClubs.some(club => club.id === id)) return Promise.resolve('Join the club to open its conversation.')
    return openChat({ kind: type, target: id })
  }
  const contactListing = (book: Book) => {
    if (!book.owner?.id || book.owner.id === readerKey) return 'This lender is not available for chat.'
    void openChat({ kind: 'reader', target: book.owner.id, bookId: book.id }).then(issue => { if (issue) setToast(issue) })
    return undefined
  }
  const threads = realtime.threads
  const myCases = cases.filter(item => canReadCase(item, rentals.find(r => r.id === item.rentalId), readerKey))
  const safetyContacts = [...new Map([
    ...threads.flatMap(thread => Object.entries(thread.names ?? {}).map(([id, name]) => [id, { id, name }] as const)),
  ]).values()].filter(contact => contact.id !== communityViewer)
  const safetySettings = <SafetySettings key={communityViewer} prefs={prefs} send={sendChat} contacts={safetyContacts}/>
  const social = {
    ...communityData, viewer: communityViewer, staff: eligibleForAdmin, books: catalogBooks, location, available,
    openChat: (type: 'club' | 'reader', id: string) => { void startChat(type, id).then(issue => { if (issue) setToast(issue) }) },
    send: async (action: Intent) => {
      try { return await communityData.command(await toCommand(action, community, communityViewer, catalogBooks, communityData.upload)) }
      catch (error) { communityData.reportError(error); return false }
    },
  }
  const { timeline } = readerFeed(summary.mine, readerKey, data.activity, today)
  const notices = filterNotices(realtime, communityViewer, [], notice => !notice.thread || threads.some(t => t.id === notice.thread))
  const unread = notices.filter(n => !prefs.read.includes(n.id)).length
  const unreadMessages = threads.reduce((sum, thread) => sum + unreadChat(realtime, thread, communityViewer), 0)
  const markRead = (ids: string[]) => { sendChat({ action: 'notice.read', ids }) }
  const detail = detailId ? market.detail?.book ?? myListings.find(book => book.id === detailId && book.paused) : undefined
  const heroBook = catalogBooks.find(book => book.id === 'midnight') ?? catalogBooks[0]
  const featuredBooks = ['money', 'midnight', 'habits', 'small'].flatMap(id => catalogBooks.filter(book => book.id === id && !book.paused))
  const gateAccount = account && path !== membershipPath && !reader?.profile
  const listingDraft = path === '/account/listings' && reader?.profile ? loadDraft(reader.id, reader.profile) : null
  const ownVerification = verificationRequest.record
  const needsRentals = Boolean(reader?.profile && account && path !== '/account/settings')
  const accountSource = path === '/account/listings' ? market.mine : path === '/account/bookshelf' ? market.wishlist : undefined
  if ((authPath || isAdmin || gateAccount) && sessionCheck !== 'ready') return <main className={`${wrap} py-9`}>
    {sessionCheck === 'checking' ? <Skeleton label="Checking your session"/> : <>
      <ErrorState message="Could not check your session. Try again."/>
      <Action className="mt-3" onClick={() => { setSessionCheck('checking'); setSessionAttempt(attempt => attempt + 1) }}>Retry</Action>
    </>}
  </main>

  if (isAdmin) return <RouteContent key={location}>{adminPrincipal ? <AdminWorkspace path={path} initialRecord={params.get('record')} principal={adminPrincipal} leave={() => setAdminSession(false)}/> :
    <AdminAccess canEnter={eligibleForAdmin} signInHref={!reader ? withNext('/signin', location) : undefined} enter={() => setAdminSession(eligibleForAdmin)}/>}</RouteContent>
  return <div className="flex min-h-dvh flex-col">
    <a href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
    <Header path={path} reader={reader} unread={unread} onSearch={() => { setDraft(search); setMenu('search') }} onMenu={setMenu}/>
    <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
      <RouteContent key={path}>
      {path === '/' && market.publicList.error && <div className={`${wrap} pt-4`}><ErrorState message={market.publicList.error}/><Action className="mt-2" onClick={market.publicList.retry}>Retry marketplace</Action></div>}
      {reader && accountSource?.partial && <p className={`${wrap} py-3 text-sm text-muted`}>Showing {accountSource.books.length} loaded records. This collection has more results.</p>}
      {reader && accountSource?.error && <div className={`${wrap} pt-4`}><ErrorState message={accountSource.error}/><Action className="mt-2" onClick={accountSource.retry}>Retry</Action></div>}
      {account && communityViewer && messaging.error && ['/account/messages', '/account/notifications', '/account/trust', '/account/settings'].includes(path) && <div className={`${wrap} pt-4`}><ErrorState message={messaging.error}/><Action className="mt-2" onClick={() => void messaging.api.refresh()}>Retry</Action></div>}
      {needsRentals && rentalData.error && <div className={`${wrap} pt-4`}><ErrorState message={rentalData.error}/><Action className="mt-2" onClick={() => void rentalData.refresh()}>Retry rental records</Action></div>}
      {path === '/' ? <Landing section={landingSection} signedIn={Boolean(reader)} featured={<BookGrid books={featuredBooks} featured {...actions}/>} onSearch={searchBooks} onOpenModel={() => heroBook ? openBook(heroBook, true) : navigate('/marketplace')}/> :
        path === '/marketplace' ? <Marketplace key={location} actions={actions} search={search} onSearch={updateSearch} initialCategory={category} source={market.publicList} profile={reader?.profile ?? null} promoted={promotedIds} recentSearches={recentSearches} clearHistory={() => setRecentSearches([])} viewed={recentViews.flatMap(book => catalogBooks.find(item => item.id === book.id && !item.paused) ?? [])}/> :
        path === '/concierge' ? <Concierge key={readerKey} subject={readerKey} inventory={catalogBooks} homeCity={reader?.profile?.city}
          onPreview={book => openBook(book, true)}/> :
        detail ? <BookDetails key={detail.id} subject={readerKey} book={detail} books={catalogBooks} saved={saved.has(detail.id)} toggleSaved={() => actions.toggle(detail)}
          discussionCount={community.posts.filter(post => post.workId === detail.workId).length}
          signedIn={Boolean(reader?.profile)} signInPath={reader ? '/onboarding' : '/signin'} own={myListings.some(book => book.id === detail.id)}
          rates={ratesFor(detail)} reserved={(start, end) => reservationConflict(rentals, detail.id, start, end)}
          onMessage={() => contactListing(detail)} watched={prefs.watched.includes(detail.id)}
          onWatch={() => { sendChat({ action: 'availability.watch', id: detail.id }); setToast(prefs.watched.includes(detail.id) ? 'Availability watch removed.' : 'Copy added to your watch list.') }}
          onReport={text => sendListingReport(readerKey, detail.id, text)}
          onQuote={async ({ start, end, method }) => (await rentalData.api.quote({ listingId: detail.id, start, end, method })).quote}
          onRequest={async ({ start, end, method }) => {
            if (!reader?.profile) return 'Sign in to request this copy.'
            try {
              const result = await rentalData.api.create({ listingId: detail.id, start, end, method })
              await rentalData.refresh()
              setToast('Rental request submitted.')
              navigate(rentalHref(result.id, 'borrower').slice(1))
            } catch (error) { return rentalError(error) }
          }}/> :
        detailId ? <div className={wrap + ' py-9'}>{market.detail?.error ? <><ErrorState message={market.detail.error}/><Action className="mt-3" onClick={market.retryDetail}>Retry listing</Action></> : <Skeleton label="Loading listing"/>}</div> :
        authPath ? <AuthPages key={location} path={authPath} reader={reader} next={next} resetComplete={params.get('reset') === 'success'} emailVerified={params.get('verified') === 'success'} navigate={navigate} onSession={setSession}/> :
        communityRoute ? <CommunityHub key={location} social={social} path={path} query={params.get('q') ?? ''} campus={reader?.profile?.institution ?? ''}/> :
        path === membershipPath && !reader?.profile ? <div className={`${wrap} py-9 sm:py-12`}><MembershipWorkspace account={emptyFinance} today={today} email="" profileReady={false} signedIn={Boolean(reader)} onAction={managePlan}/></div> :
        gateAccount ? <div className={`${wrap} py-9`}><PageTitle label={account.label} description={account.description} tag="Reader workspace"/><div className="mt-5"><Empty title={reader ? 'Complete your reader profile' : 'Sign in to your BookMate account'}>
          <p>One account lets you borrow books and lend from your own shelf.</p><div className="mt-3 flex flex-wrap justify-center gap-2"><ActionLink variant="primary" href={withNext(reader ? '/onboarding' : '/signin', location)}>{reader ? 'Set up profile' : 'Sign In'} <ArrowRight size={17}/></ActionLink>{!reader && <ActionLink variant="secondary" href={withNext('/signup', location)}>Get Started</ActionLink>}</div>
        </Empty></div></div> :
        path === listPath && reader?.profile ? <ListingForm key={reader.id} profile={reader.profile} email={reader.id} lenderBps={accountRates(emptyFinance, finance, today).lenderBps} onPublish={async (book, status, photos) => { await publishCopy(book, status, photos); navigate('/account/listings' + (status === 'draft' ? '?tab=Draft' : '')) }}/> :
        reader && (accountSource?.loading || needsRentals && rentalData.loading) ? <div className={`${wrap} py-9`}><Skeleton label="Loading your account records"/></div> :
        needsRentals && rentalData.error && !rentalData.own ? null :
        account ? <Workspace path={path} reader={reader} counts={{ '/account/notifications': unread, '/account/messages': unreadMessages }}>{!['/account', '/account/trust', '/account/disputes'].includes(path) && !financePaths.includes(path) && <PageTitle label={account.label} description={account.description} tag="Reader workspace"/>}
          {path === '/account' && reader?.profile ? <ReaderDashboard profile={reader.profile} email={reader.email} subject={readerKey} bookshelf={data.reading.flatMap(entry => entry.bookId ?? [])} summary={summary} read={prefs.read} books={catalogBooks} actions={actions} notices={notices} timeline={timeline} onRead={markRead}/> :
            path === '/account/bookshelf' ? <Bookshelf key={readerKey} tab={params.get('tab')} entries={data.reading} goal={data.goal} wishlist={savedBooks} owned={myListings} catalogBooks={catalogBooks} actions={actions} signedIn={Boolean(reader?.profile)} clearWishlist={() => setConfirm(true)} plus={readerPlus}
              saveGoal={goal => { updateData(value => ({ ...value, goal })); setToast('Reading goal saved.') }}
              saveEntry={entry => { updateData(value => ({ ...value, reading: value.reading.some(item => item.id === entry.id) ? value.reading.map(item => item.id === entry.id ? entry : item) : [...value.reading, entry] })); setToast('Bookshelf updated.'); navigate(`/account/bookshelf?tab=${encodeURIComponent(entry.status)}`) }}
              removeEntry={id => { updateData(value => ({ ...value, reading: value.reading.filter(item => item.id !== id) })); setToast('Reading entry removed.') }}/> :
            path === '/account/listings' && reader?.profile ? <Listings key={`${readerKey}:${draftRefresh}`} books={myListings} rentals={rentals} draft={listingDraft?.resumed ? listingDraft.draft : undefined} tab={params.get('tab')} views={listingViews} onSave={updateListing} onDelete={deleteListing}
              pro={lenderPro} profile={reader.profile} promoted={promotedIds} onBulk={async drafts => { if (!lenderPro) return 'Lender Pro is required for bulk listings.'; try { const books = await marketplace.bulkCreate(drafts); books.forEach(market.updateBook); setToast('Listings published.') } catch (error) { return error instanceof Error ? error.message : 'Some copies could not be published.' } }}
              onPromote={async id => {
                if (!lenderPro || !myListings.some(book => book.id === id && (finance.promoted.includes(id) || (!book.paused && book.availability === 'Available')))) return 'Only available listings can be promoted.'
                return changeFinance({ kind: 'promote', listingId: id })
              }} onDiscard={() => {
              try { localStorage.removeItem(draftKey(reader.id)); setDraftRefresh(n => n + 1); setToast('Draft discarded.') } catch { setToast('Could not remove the draft from this device.') }
            }}/> :
            path === '/account/rentals' && reader ? <RentalWorkspace rentals={rentals} email={reader.id} id={params.get('id')} view={rentalView} tab={params.get('tab')} onCommand={actOnRental} onInvoice={async (id, ref) => (await rentalData.api.invoice(id, ref)).invoice} onMessage={id => { void startChat('rental', id).then(issue => { if (issue) setToast(issue) }); return undefined }}/> :
            path === '/account/trust' && reader?.profile ? <TrustWorkspace key={readerKey} name={reader.profile.name} email={readerKey} rentals={rentals} community={community} viewer={communityViewer} verification={ownVerification} verificationIssue={verificationRequest.issue} verify={() => void verificationRequest.submit()} safety={safetySettings}
              reportCounts={{ cases: myCases.filter(item => !terminalCase(item)).length, readers: realtime.reports.filter(item => item.by === communityViewer).length, posts: community.reports.filter(item => item.from === communityViewer).length }}/> :
            path === '/account/disputes' && reader ? <DisputeCenter key={`${readerKey}:${location}`} cases={myCases} rentals={myRentals} email={readerKey} rentalRef={params.get('rental')} selectedId={params.get('case') ?? myCases.find(item => item.rentalId === params.get('rental'))?.id ?? null} file={submitDispute} update={updateDispute}/> :
            path === '/account/impact' && reader ? <Impact summary={summary} email={reader.id} circles={circles}/> :
            path === '/account/earnings' && reader ? <Earnings key={readerKey} rentals={rentals} account={finance} email={readerKey} today={today}
              onRequest={() => changeFinance({ kind: 'payout' }, 'Sandbox payout requested.')}
              onComplete={eligibleForAdmin ? id => changeFinance({ kind: 'completePayout', id, owner: readerKey }, 'Sandbox payout completed.') : undefined}/> :
            path === '/account/billing' && reader ? <Billing key={`${readerKey}:${params.get('tab') ?? ''}`} rentals={rentals} account={finance} email={readerKey} today={today} initialTab={params.get('tab')}/> :
            path === membershipPath && reader ? <MembershipWorkspace key={readerKey} account={finance} today={today} email={readerKey} profileReady signedIn onAction={managePlan}/> :
            path === '/account/notifications' && messaging.loading ? <Skeleton label="Loading notifications"/> :
            path === '/account/notifications' ? <NotificationCenter key={communityViewer} notices={notices} prefs={prefs} books={catalogBooks} send={sendChat}/> :
            path === '/account/settings' && reader?.profile ? <div className="mt-5 space-y-4"><div className="rounded-lg border border-rule bg-white p-5"><div className="flex items-center gap-3"><ReaderAvatar reader={reader} key={reader.profile.photo}/><div className="min-w-0"><p className="text-sm font-semibold text-forest">{reader.profile.name}</p><p className="break-all text-sm text-muted">{reader.email}</p></div></div><p className="mt-4 text-sm text-muted">{reader.profile.city}{reader.profile.institution ? ` · ${reader.profile.institution}` : ''}</p><div className="mt-4 flex flex-wrap gap-2"><ActionLink href={withNext('/onboarding', path)} variant="secondary">Edit profile</ActionLink><ActionLink href={href('/account/trust')}>Account verification <ArrowRight size={16}/></ActionLink></div></div>{safetySettings}</div> :
            path === '/account/messages' && messaging.loading ? <Skeleton label="Loading conversations"/> :
            path === '/account/messages' ? <Messaging key={communityViewer} state={realtime} actor={communityViewer} email={readerKey} people={community.people} threads={threads} books={catalogBooks} selected={params.get('chat') ?? params.get('id')} members={clubMembers} getRental={getThreadRental} send={sendChat} start={startChat}
              status={messaging.status} loaded={messaging.api.loaded} more={messaging.api.hasMore} loadMore={messaging.api.older} typing={messaging.api.typing}
              invitations={messaging.invitations} memberAction={messaging.api.members} newGroup={name => openChat({ kind: 'group', name, id: crypto.randomUUID() })} choices={[
              ...myRentals.map(r => ({ type: 'rental' as const, id: r.id, name: r.book.title, detail: `${r.borrower === readerKey ? r.lenderName : r.borrowerName} · ${labels[r.status]}` })),
              ...safetyContacts.map(p => ({ type: 'reader' as const, id: p.id, name: p.name })),
              ...myClubs.map(c => ({ type: 'club' as const, id: c.id, name: c.name, detail: `${c.private ? 'Private' : 'Public'} club · ${c.members.length} members` })),
            ]}/> : <RoutePreview label={account.label}/>}
        </Workspace> : publicPage ? <div className={`${wrap} py-9`}><PageTitle label={publicPage.label} description={publicPage.description} tag="Discover BookMate"/><RoutePreview label={publicPage.label}/></div> :
        <div className={`${wrap} py-9`}><Empty title="This page isn’t in the catalog"><a className={buttonClass.secondary} href={href('/')}>Back to BookMate</a></Empty></div>}
      </RouteContent>
    </main>
    <div className={detail ? 'pb-20 md:pb-0' : ''}><Footer signedIn={Boolean(reader)}/></div>
    {menu === 'search' && <Dialog title="Find a book" onClose={() => setMenu(null)}><form onSubmit={submitSearch}>
      <label htmlFor="search-books" className="mb-2 block text-sm font-medium">Search by title, author, ISBN, subject or keyword</label>
      <div className="flex flex-wrap gap-2 sm:flex-nowrap"><input autoFocus id="search-books" type="search" className={fieldClass} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Try Midnight Library" /><button className={buttonClass.primary} type="submit"><Search size={17}/>Search</button></div>
    </form></Dialog>}
    {(menu === 'account' || menu === 'navigation') && <Dialog drawer title={menu === 'account' ? 'Your account' : 'BookMate navigation'} onClose={() => setMenu(null)}>
      {reader && <div className="mb-3 flex items-center gap-3 rounded-md bg-mosswash p-3"><ReaderAvatar reader={reader} key={reader.profile?.photo}/><div className="min-w-0"><p className="truncate text-sm font-semibold text-forest">{reader.profile?.name ?? reader.email}</p><p className="text-sm text-muted">Reader account</p></div></div>}
      <nav aria-label="All BookMate destinations" className="grid gap-0.5">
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

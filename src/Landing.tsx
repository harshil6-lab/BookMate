import { ArrowRight, ArrowUpRight, BookOpen, BookOpenText, BookText, ChevronDown, CircleDollarSign, GraduationCap, HeartHandshake, Leaf, MapPin, Plus, Rotate3D, Search, Sparkles, Sprout, Users } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { catalog, categories, inr, type Category } from './catalog'
import { Action, ActionLink, kicker, pageWidth, routeHref, SectionHeading, titleStyle, withNext } from './publicUi'
import { PlanCards } from './PlanCards'

import { listPath, membershipPath } from './routes'
const categoryIcons = [BookOpen, BookOpenText, Sprout, BookText, GraduationCap]
const chips = categories.slice(1, 6) as Exclude<Category, 'All books'>[]
const promises = [
  { icon: MapPin, title: 'Borrow locally', text: 'Find physical books near you' },
  { icon: HeartHandshake, title: 'Lend on your terms', text: 'Give your shelf a second life' },
  { icon: Leaf, title: 'Read more, waste less', text: 'Keep good books in circulation' },
]
const steps = [
  { tag: 'For borrowers', title: 'Find your next read', icon: BookOpen, items: ['Search the marketplace by title, author or campus.', 'Agree on a pickup and a rental period with the lender.', 'Read at your pace, then return the book as agreed.'] },
  { tag: 'For lenders', title: 'Share your shelf', icon: HeartHandshake, items: ['Add a book, describe its condition and set a weekly price.', 'Choose when it’s available and arrange a local handoff.', 'Get the book back ready for its next reader.'] },
]
export const clubs = [
  { name: 'The Sunday Shelf', campus: 'IISc Bengaluru', description: 'An easygoing circle for contemporary fiction, essays and long Sunday conversations.' },
  { name: 'Between the Lines', campus: 'University of Delhi', description: 'Close readings and big conversations around Indian literature in translation.' },
  { name: 'The Reading Room', campus: 'IIT Bombay', description: 'A campus club pairing science writing with speculative fiction.' },
]
const questions = [
  ['Do I need separate accounts to rent and lend?', 'No. Your BookMate account works both ways. You can look for a book to borrow and list one from your own shelf using the same profile.'],
  ['How much does it cost to rent a book?', 'Lenders set their own daily rates and deposits, shown in rupees on each listing. Some copies are free to borrow. No payment is collected in this prototype.'],
  ['How do book handoffs and returns work?', 'In the planned marketplace, the borrower and lender agree on a local pickup, the rental period and the return. The best handoff is one that’s convenient and comfortable for both readers.'],
  ['Do I need to be a student to join?', 'No. Campus communities help readers find one another, but adding a university or institution to your profile is optional.'],
  ['Is a membership required?', 'No. Free includes borrowing and lending. Reader Plus and Lender Pro are optional and can be used together. All upgrades are simulated, with no real charge.'],
  ['What information is saved in this demo?', 'Mock account details, profile photos, saved books and listings stay in the current page session. Refreshing or closing the page clears them; no emails or payments are sent.'],
]

export function EditorialPhoto({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  return <div className={`grid overflow-hidden bg-mosswash ${className}`}>
    {failed ? <div className="grid h-full min-h-48 place-items-center text-forest" role="img" aria-label={alt}><BookOpen size={52} strokeWidth={1.15}/></div> : <img onError={() => setFailed(true)} src={src} alt={alt} decoding="async" className="size-full object-cover"/>}
  </div>
}

function Hero({ onSearch, onOpenModel, listLink }: { onSearch: (text: string) => void; onOpenModel: () => void; listLink: string }) {
  const [query, setQuery] = useState('')
  return <section aria-labelledby="hero-title" className={`${pageWidth} grid items-center gap-8 py-9 sm:py-11 md:grid-cols-[1.04fr_1fr] md:gap-6 lg:gap-12 lg:py-12 xl:gap-16`}>
    <div className="min-w-0">
      <p className="inline-flex items-center gap-2.5 rounded-full border border-forest/15 bg-mosswash px-3 py-1.5 text-sm font-semibold text-forest"><span className="size-1.5 rounded-full bg-forest" aria-hidden="true"/> The peer-to-peer book library</p>
      <h1 id="hero-title" className="mt-5 max-w-xl font-editorial text-[clamp(2.45rem,5.1vw,4.65rem)] leading-[1.02] font-semibold tracking-[-.052em] text-forest">Your next chapter is already on <em className="font-medium">someone’s shelf.</em></h1>
      <p className="mt-5 max-w-lg text-base leading-relaxed text-muted lg:text-lg">Borrow books from readers near you, lend the ones you love, and keep good stories going around.</p>
      <form role="search" className="mt-6 flex max-w-lg items-center gap-2 rounded-lg border border-rule bg-white p-1.5 shadow-sm focus-within:border-forest/50" onSubmit={event => { event.preventDefault(); onSearch(query) }}>
        <Search size={20} aria-hidden="true" className="ml-2.5 shrink-0 text-forest"/>
        <label className="sr-only" htmlFor="landing-search">Search books by title, author or campus</label>
        <input id="landing-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by title, author or campus" className="min-h-11 min-w-0 flex-1 rounded text-sm text-ink placeholder:text-muted"/>
        <Action type="submit" className="shrink-0">Search</Action>
      </form>
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <ActionLink href={routeHref('/marketplace')} variant="primary" className="whitespace-nowrap">Explore Books <ArrowRight size={17}/></ActionLink>
        <ActionLink href={listLink} variant="secondary" className="whitespace-nowrap"><Plus size={17}/> List Your Book</ActionLink>
      </div>
    </div>
    <div className="group relative isolate overflow-hidden rounded-xl bg-mosswash shadow-sm">
      <EditorialPhoto src="/images/landing-shelf.webp" alt="A forest-green edition of The Midnight Library propped against a stack of clothbound books" className="aspect-[1.26] motion-safe:transition-transform motion-safe:duration-700 motion-safe:group-hover:scale-[1.025]"/>
      <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-md border border-rule bg-paper p-1.5 pr-2 shadow-sm sm:bottom-4 sm:left-4">
        <Action variant="quiet" className="whitespace-nowrap" onClick={onOpenModel}><Rotate3D size={19}/> View book in 3D</Action>
      </div>
      <span className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-md bg-forest px-3 py-2 text-xs font-semibold text-paper sm:top-4 sm:right-4"><Sparkles size={14}/> The BookMate shelf</span>
    </div>
  </section>
}

export function CommunityClubs({ standalone = false, joined, onToggle }: { standalone?: boolean; joined?: string[]; onToggle?: (name: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null)
  return <div className={standalone ? 'grid gap-3 lg:grid-cols-3' : 'mt-5 grid gap-2'}>
    {clubs.map(club => <div key={club.name} className="rounded-lg border border-rule bg-white/60">
      <button type="button" aria-expanded={selected === club.name} onClick={() => setSelected(selected === club.name ? null : club.name)} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-mosswash">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mosswash text-forest"><Users size={17}/></span>
        <span className="min-w-0 flex-1 text-sm font-semibold text-forest">{club.name}<span className="mt-0.5 block font-normal text-muted">{club.campus}</span></span>
        <ChevronDown size={17} className={`shrink-0 text-forest ${selected === club.name ? 'rotate-180' : ''}`}/>
      </button>
      {selected === club.name && <div className="px-4 pb-4"><p className="text-sm leading-relaxed text-muted">{club.description}</p>{standalone && (onToggle ? <Action className="mt-3" variant="secondary" aria-pressed={joined?.includes(club.name) ?? false} onClick={() => onToggle(club.name)}>{joined?.includes(club.name) ? 'Leave demo circle' : 'Join demo circle'}</Action> : <ActionLink href={withNext('/signin', '/community')}>Sign in to join</ActionLink>)}</div>}
    </div>)}
  </div>
}

export default function Landing({ featured, onSearch, onOpenModel, signedIn, section }: { featured: ReactNode; onSearch: (text: string) => void; onOpenModel: () => void; signedIn: boolean; section: string | null }) {
  useEffect(() => {
    const target = section && document.getElementById(section)
    if (!target) return
    target.scrollIntoView()
    target.focus({ preventScroll: true })
  }, [section])
  const listLink = signedIn ? routeHref(listPath) : withNext('/signup', listPath)
  const minPrice = Math.min(...catalog.list().filter(book => book.price > 0).map(book => book.price))
  return <>
    <Hero onSearch={onSearch} onOpenModel={onOpenModel} listLink={listLink}/>
    <div className="border-y border-forest bg-forest text-paper">
      <div className={`${pageWidth} grid gap-3 py-4 sm:grid-cols-3 sm:gap-4 sm:py-5`}>
        {promises.map(({ icon: Icon, title, text }, index) => <div key={title} className={`flex items-center gap-3 ${index ? 'sm:border-l sm:border-paper/25 sm:pl-4 lg:pl-8' : ''}`}><span className="grid size-10 shrink-0 place-items-center rounded-full border border-paper/30 text-gold"><Icon size={19}/></span><div><p className="text-sm font-semibold">{title}</p><p className="mt-0.5 text-sm text-paper">{text}</p></div></div>)}
      </div>
    </div>
    <div className={`${pageWidth} space-y-14 py-10 sm:space-y-18 sm:py-14`}>
      <section id="featured" tabIndex={-1} aria-labelledby="featured-title">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <SectionHeading id="featured-title" tag="The BookMate edit" title="Featured books" description="A few good reads making their way from shelf to shelf."/>
          <ActionLink href={routeHref('/marketplace')} variant="secondary">View marketplace <ArrowUpRight size={16}/></ActionLink>
        </div>
        {featured}
      </section>
      <section aria-labelledby="category-title">
        <SectionHeading id="category-title" tag="Browse by interest" title="Popular categories"/>
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {chips.map((category, index) => { const Icon = categoryIcons[index]; return <ActionLink key={category} href={routeHref(`/marketplace?category=${encodeURIComponent(category)}`)} className="min-h-16 min-w-0 justify-between gap-2 rounded-lg border border-rule bg-white/60 px-2.5 hover:bg-mosswash hover:no-underline sm:px-4"><span className="flex min-w-0 items-center gap-2"><Icon size={18} className="shrink-0"/>{category}</span><ArrowUpRight size={15} className="hidden shrink-0 xl:block"/></ActionLink> })}
        </div>
      </section>
      <section id="how-it-works" tabIndex={-1} className="scroll-m-5 rounded-xl border border-rule bg-white/60 p-5 sm:p-9" aria-labelledby="how-title">
        <SectionHeading id="how-title" tag="One account, two ways to read" title="How BookMate works" description="Borrow a new favourite or lend a well-loved copy. One profile lets you do both."/>
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {steps.map(({ tag, title, items, icon: Icon }, index) => <article key={tag} className="rounded-lg border border-rule bg-paper p-5 sm:p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-forest"><Icon size={20}/>{tag}</div>
            <h3 className="mt-2 font-editorial text-2xl font-semibold text-forest">{title}</h3>
            <ol className="my-4 space-y-2.5 text-sm text-muted">{items.map((item, step) => <li key={item} className="flex items-start gap-2.5"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-mosswash text-xs font-bold text-forest">{step + 1}</span><span className="pt-0.5">{item}</span></li>)}</ol>
            <ActionLink variant="secondary" href={index ? listLink : routeHref('/marketplace')}>{index ? 'List Your Book' : 'Explore Books'} <ArrowRight size={17}/></ActionLink>
          </article>)}
        </div>
      </section>
      <section className="grid items-center gap-6 lg:grid-cols-2 lg:gap-12" aria-labelledby="community-title">
        <EditorialPhoto src="/images/campus-circle.webp" alt="University readers discussing a book together in a library" className="aspect-[1.45] rounded-xl"/>
        <div><SectionHeading id="community-title" tag="The reading room" title="Find your reading people" description="Get to know the campus reading circles sharing recommendations and making time for good books."/><CommunityClubs/><ActionLink href={routeHref('/community')} variant="quiet" className="mt-2 -ml-4">Explore community <ArrowUpRight size={16}/></ActionLink></div>
      </section>
      <section aria-labelledby="impact-title" className="rounded-xl bg-forest p-6 text-paper sm:p-9">
        <p className={`${kicker} text-gold`}>Better by the book</p><h2 id="impact-title" className={`${titleStyle} mt-2 text-paper`}>More reading. Less buying.</h2>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {[{ icon: CircleDollarSign, title: `Free lending or from ${inr.format(minPrice)} a day`, copy: 'Try a new author without buying another copy. See the daily price and deposit upfront.' }, { icon: HeartHandshake, title: 'Earn from books you own', copy: 'Set your own rate and decide when your books are available to lend.' }, { icon: Leaf, title: 'Make the most of every copy', copy: 'Pass an existing book to its next reader instead of leaving it on the shelf.' }].map(({ icon: Icon, title, copy }) => <div className="border-t border-paper/35 pt-4" key={title}><Icon size={22} className="mb-2 text-gold"/><h3 className="text-base font-semibold">{title}</h3><p className="mt-1 max-w-xs text-sm leading-relaxed text-paper">{copy}</p></div>)}
        </div>
      </section>
      <section id="membership" tabIndex={-1} className="scroll-m-5" aria-labelledby="membership-title">
        <SectionHeading id="membership-title" tag="Membership" title="A place on the shelf for everyone" description="Start free or try optional borrowing and lending benefits. No real payments."/>
        <div className="mt-6"><PlanCards actions={id => <ActionLink variant="secondary" href={id === 'free' && !signedIn ? withNext('/signup', '/marketplace') : routeHref(membershipPath)}>{id === 'free' && !signedIn ? 'Create a free account' : 'View membership'} <ArrowUpRight size={17}/></ActionLink>}/></div>
      </section>
      <section id="faq" tabIndex={-1} className="grid scroll-m-5 gap-4 border-t border-rule pt-8 lg:grid-cols-[.7fr_1fr] lg:gap-12" aria-labelledby="faq-title">
        <SectionHeading id="faq-title" tag="Good to know" title="Frequently asked questions" description="A few practical details before you borrow or lend your first book."/>
        <div className="divide-y divide-rule border-y border-rule">{questions.map(([question, answer]) => <details key={question} className="group"><summary className="flex min-h-13 list-none items-center justify-between gap-3 py-3 text-sm font-semibold text-forest [&::-webkit-details-marker]:hidden">{question}<ChevronDown size={17} className="shrink-0 group-open:rotate-180"/></summary><p className="pb-4 pr-7 text-sm leading-relaxed text-muted">{answer}</p></details>)}</div>
      </section>
    </div>
  </>
}

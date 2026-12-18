import { ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Bookmark, Compass, GraduationCap, House, ImagePlus, MessageSquare, Plus, Search, ShieldCheck, Sparkles, Trophy, UserRound, Users } from 'lucide-react'
import { useState } from 'react'
import type { Book } from './catalog'
import { dateText, listingPath } from './listingDetails'
import { Action, ActionLink, pageWidth, routeHref } from './publicUi'
import { Badge, Empty } from './ui'
import { communityPath, demoPerson, postVisible, titleKey, type Club, type Post } from './communityState'
import { editorial, paperCard, Portrait, PostCard, PostComposer, secondary, showPath, SignInAction, SocialImage, type SocialProps } from './CommunityPosts'
import { Challenges, ClubCard, ClubPage, CreateClub, Moderation, PersonLink, ReaderPage, SectionTitle } from './CommunitySpaces'

type Composer = { request?: boolean; club?: string; book?: Book }
const heroTitle = 'font-editorial text-[clamp(2.35rem,4.2vw,4.05rem)] leading-[.99] font-semibold tracking-[-.045em]'
const topLinks = [
  { label: 'Your feed', path: '', icon: House }, { label: 'Discover', path: 'discover', icon: Compass },
  { label: 'Campus communities', path: 'campuses', icon: GraduationCap }, { label: 'Reading clubs', path: 'clubs', icon: Users },
  { label: 'Book discussions', path: 'books', icon: BookOpen }, { label: 'Reading challenges', path: 'challenges', icon: Trophy },
  { label: 'Book requests', path: 'requests', icon: MessageSquare }, { label: 'Bookmarks', path: 'saved', icon: Bookmark },
]
const heroPhoto = '/images/community-reading.webp'

function SearchBox({ query }: { query: string }) {
  const [text, setText] = useState(query)
  return <form role="search" className="flex min-w-0 items-center gap-1 rounded-lg border border-rule bg-[#fffdf8] p-1.5" onSubmit={event => {
    event.preventDefault()
    if (text.trim()) window.location.hash = `/community/search?q=${encodeURIComponent(text.trim())}`
  }}>
    <Search size={19} className="ml-2 shrink-0 text-forest" aria-hidden="true"/>
    <input type="search" aria-label="Search community" value={text} maxLength={100} onChange={e => setText(e.target.value)} placeholder="Search books, clubs, readers…" className="min-h-11 min-w-0 flex-1 rounded px-1 text-sm text-ink placeholder:text-muted"/>
    <Action type="submit" variant="quiet" className="px-2 sm:px-3">Search</Action>
  </form>
}
function Rail({ social }: { social: SocialProps }) {
  const featured = social.state.clubs.find(c => c.id === 'sunday') ?? social.state.clubs[0]
  const challenge = social.state.challenges.find(c => c.id === 'three') ?? social.state.challenges[0]
  return <aside className="grid min-w-0 content-start gap-4 sm:grid-cols-2 lg:grid-cols-1" aria-label="Community highlights">
    <section className={`${paperCard} overflow-hidden`}><SocialImage src="/images/campus-circle.webp" alt="Readers talking together at a campus library" className="h-28"/>
      <div className="p-4"><p className="text-xs font-bold tracking-[.13em] text-[#785522] uppercase">Featured club</p><h2 className={`mt-1 ${editorial}`}>{featured.name}</h2><p className={secondary}>{featured.campus}</p><p className={`mt-2 ${secondary}`}>{featured.text}</p><ActionLink href={showPath('club', featured.id)}>Explore club <ArrowUpRight size={15}/></ActionLink></div>
    </section>
    <section className={`${paperCard} bg-[#f2ebd9] p-4`}><p className="flex items-center gap-2 text-sm font-bold text-[#6e4c20]"><Trophy size={17}/> Reading challenge</p><h2 className={`mt-2 ${editorial}`}>{challenge.title}</h2><p className={`mt-1 ${secondary}`}>{challenge.goal} books · Ends {dateText(challenge.end)}</p>{challenge.participants[social.viewer] && <><p className={`mt-2 ${secondary}`}>{challenge.participants[social.viewer].length} of {challenge.goal} complete</p><progress aria-label="Featured challenge progress" className="mt-1 block h-2 w-full accent-forest" value={challenge.participants[social.viewer].length} max={challenge.goal}/></>}<ActionLink href={showPath('challenges')}>View challenge <ArrowRight size={15}/></ActionLink></section>
    <section className={`${paperCard} p-4`}><h2 className={editorial}>Meet the readers</h2><ul className="mt-2 divide-y divide-rule">{social.state.people.filter(p => p.id !== social.viewer).slice(0, 3).map(p => <li key={p.id}><PersonLink person={p}/></li>)}</ul></section>
  </aside>
}
function Feed({ social, posts, compose }: { social: SocialProps; posts: Post[]; compose: (options: Composer) => void }) {
  const [tab, setTab] = useState('For you')
  const me = social.state.people.find(p => p.id === social.viewer)
  const following = social.state.follows[social.viewer] ?? []
  const score = (p: Post) => (p.author === social.viewer ? 4 : 0) + (following.includes(p.author) ? 3 : 0) + (p.club && social.state.clubs.some(c => c.id === p.club && c.members.includes(social.viewer)) ? 2 : 0) + (me?.interests.some(item => social.books.find(b => b.id === p.bookId)?.category === item) ? 1 : 0)
  const list = posts.filter(p => tab === 'For you' || (tab === 'Following' ? following.includes(p.author) : Boolean(p.club && social.state.clubs.some(c => c.id === p.club && c.members.includes(social.viewer)))))
    .sort((a, b) => (tab === 'For you' ? score(b) - score(a) : 0) || b.at.localeCompare(a.at))
  return <>
    <div className="flex flex-wrap items-center justify-between gap-x-2"><div><p className="text-xs font-bold tracking-[.14em] text-[#785522] uppercase">The reading room</p><h2 className={editorial}>Community feed</h2></div><ActionLink href={showPath('discover')}>Explore communities <ArrowUpRight size={15}/></ActionLink></div>
    <section className={`${paperCard} p-3 sm:p-4`}>
      <div className="flex items-center gap-2"><Portrait person={me}/>{social.viewer ? <button type="button" className="min-h-11 min-w-0 flex-1 rounded-lg border border-rule bg-paper px-3 text-left text-sm text-muted hover:border-forest/55" onClick={() => compose({})}>What are you reading?</button> : <ActionLink href={showPath('discover')} className="flex-1">Find your next conversation <ArrowRight size={15}/></ActionLink>}</div>
      <div className="mt-2 flex flex-wrap items-center gap-1 sm:pl-12">{social.viewer ? <><Action variant="quiet" onClick={() => compose({})} className="px-2"><ImagePlus size={17}/> Book or photo</Action><Action variant="quiet" onClick={() => compose({ request: true })} className="px-2"><BookOpen size={17}/> Request a book</Action></> : <SignInAction location={social.location}/>}</div>
    </section>
    <div className="flex flex-wrap gap-1 border-b border-rule pb-1" aria-label="Feed filters">{(social.viewer ? ['For you', 'Following', 'My clubs'] : ['For you']).map(label => <Action key={label} variant={tab === label ? 'primary' : 'quiet'} aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</Action>)}</div>
    {list.length ? list.map(post => <PostCard key={post.id} post={post} social={social}/>) : <Empty title={tab === 'Following' ? 'Follow readers to shape this feed' : 'Your clubs haven’t posted here yet'}><ActionLink href={showPath('discover')}>Discover people and clubs <ArrowRight size={15}/></ActionLink></Empty>}
  </>
}
function Directory({ social, section, create }: { social: SocialProps; section: string; create: () => void }) {
  const [scope, setScope] = useState('All')
  const campuses = [...new Set(social.state.clubs.map(c => c.campus).filter(Boolean))]
  const scopes = section === 'campuses' ? ['All', ...campuses] : ['All', 'Public', 'Private', ...(social.viewer ? ['Joined'] : [])]
  const clubs = social.state.clubs.filter(c => section === 'campuses' ? c.campus && (scope === 'All' || c.campus === scope) : scope === 'All' || (scope === 'Private' ? c.private : scope === 'Public' ? !c.private : c.members.includes(social.viewer)))
  return <div className="space-y-4">
    <SectionTitle label="Find your people" title={section === 'campuses' ? 'Campus communities' : section === 'clubs' ? 'Reading clubs' : 'Discover communities'} body={section === 'campuses' ? 'Find reading circles rooted in real campus routines: a library table, a lunch break, a chapter between classes.' : 'Find a club that reads the way you do, or start a reading circle of your own.'} action={social.viewer ? <Action onClick={create}><Plus size={16}/> Start a club</Action> : <SignInAction location={social.location}/>}/>
    <div className="flex flex-wrap gap-1" aria-label="Filter communities">{scopes.map(name => <Action key={name} variant={scope === name ? 'primary' : 'secondary'} aria-pressed={scope === name} onClick={() => setScope(name)}>{name}</Action>)}</div>
    {clubs.length ? <div className="grid gap-3 sm:grid-cols-2">{clubs.map(club => <ClubCard key={club.id} club={club} social={social}/>)}</div> : <Empty title="No circles match this filter"><p>Try another campus or club type.</p></Empty>}
    {section === 'discover' && <section className={`${paperCard} p-4`}><h2 className={editorial}>Readers to meet</h2><ul className="mt-2 grid gap-1 sm:grid-cols-2">{social.state.people.filter(p => p.id !== social.viewer).map(p => <li key={p.id}><PersonLink person={p}/></li>)}</ul></section>}
  </div>
}
function BookRows({ books, posts }: { books: Book[]; posts: Post[] }) {
  return <ul className={`${paperCard} divide-y divide-rule px-3 sm:px-4`}>{books.map(book => <li key={book.workId} className="flex flex-wrap items-center justify-between gap-x-2 py-2"><div className="min-w-0"><ActionLink href={showPath('book', book.workId)} className="text-left [overflow-wrap:anywhere]"><BookOpen size={16} className="shrink-0"/>{book.title}</ActionLink><p className={secondary}>{book.author}</p></div><Badge>{posts.filter(p => p.workId === book.workId).length} posts</Badge></li>)}</ul>
}
function SearchResults({ social, query, posts, books }: { social: SocialProps; query: string; posts: Post[]; books: Book[] }) {
  const [scope, setScope] = useState('All')
  const term = titleKey(query)
  const has = (text: string) => Boolean(term) && term.split(' ').every(word => titleKey(text).includes(word))
  const clubs = social.state.clubs.filter(c => has(`${c.name} ${c.text} ${c.campus}`))
  const people = social.state.people.filter(p => has(`${p.name} ${p.campus} ${p.bio}`))
  const matches = books.filter(b => has(`${b.title} ${b.author} ${b.category}`))
  const conversations = posts.filter(p => has(`${p.text} ${p.request?.title ?? ''} ${p.request?.author ?? ''} ${books.find(b => b.workId === p.workId)?.title ?? ''}`))
  const challenges = social.state.challenges.filter(c => has(`${c.title} ${c.text}`))
  const options = [{ name: 'Clubs', count: clubs.length }, { name: 'Readers', count: people.length }, { name: 'Books', count: matches.length }, { name: 'Posts', count: conversations.length }, { name: 'Challenges', count: challenges.length }]
  const total = options.reduce((sum, item) => sum + item.count, 0)
  const show = (name: string) => scope === 'All' || scope === name
  return <div className="space-y-4"><SectionTitle label="Community search" title={query ? `Results for “${query}”` : 'Find a conversation'} body={`${total} ${total === 1 ? 'match' : 'matches'} across the community.`}/>
    <div className="flex flex-wrap gap-1" aria-label="Search result types">{[{ name: 'All', count: total }, ...options].map(({ name, count }) => <Action key={name} variant={scope === name ? 'primary' : 'secondary'} aria-pressed={scope === name} onClick={() => setScope(name)}>{name} · {count}</Action>)}</div>
    {(scope === 'All' ? total === 0 : !options.find(o => o.name === scope)?.count) && <Empty title="No matches found"><p>Try a book title, reader name, or campus.</p></Empty>}
    {show('Clubs') && clubs.length > 0 && <div className="grid gap-3 sm:grid-cols-2">{clubs.map(club => <ClubCard key={club.id} club={club} social={social}/>)}</div>}
    {show('Readers') && people.length > 0 && <section className={`${paperCard} p-4`}><h2 className={editorial}>Readers</h2>{people.map(p => <PersonLink key={p.id} person={p}/>)}</section>}
    {show('Books') && matches.length > 0 && <BookRows books={matches} posts={posts}/>}
    {show('Posts') && conversations.map(post => <PostCard key={post.id} post={post} social={social}/>)}
    {show('Challenges') && challenges.length > 0 && <section className={`${paperCard} p-4`}><h2 className={editorial}>Reading challenges</h2><ul className="divide-y divide-rule">{challenges.map(item => <li key={item.id}><ActionLink href={routeHref(`/community/challenges?q=${encodeURIComponent(item.title)}`)}>{item.title} <ArrowRight size={15}/></ActionLink></li>)}</ul></section>}
  </div>
}
export default function CommunityHub({ social, path, query, campus }: { social: SocialProps; path: string; query: string; campus: string }) {
  const [composer, setComposer] = useState<Composer | null>(null)
  const [createClub, setCreateClub] = useState(false)
  const [, , part = '', key = ''] = path.split('/')
  let id = key
  try { id = decodeURIComponent(key) } catch { /* show missing route */ }
  const feed = !part
  const publicPosts = social.state.posts.filter(p => postVisible(social.state, p, social.viewer))
  const notFound = <Empty title="This conversation isn’t available"><p>It may be private, removed, or no longer in this demo session.</p><ActionLink href={showPath()}>Back to your feed <ArrowRight size={15}/></ActionLink></Empty>
  const books = [...new Map(social.books.filter(b => !b.paused).map(b => [b.workId, social.books.find(x => x.workId === b.workId && !x.paused) ?? b])).values()]
  const club: Club | undefined = social.state.clubs.find(c => c.id === id)
  const post = publicPosts.find(p => p.id === id)
  const person = social.state.people.find(p => p.id === id)
  const book = books.find(b => b.workId === id)
  const saved = (social.state.saves[social.viewer] ?? []).filter(id => publicPosts.some(p => p.id === id)).map(id => publicPosts.find(p => p.id === id)!)
  const compose = (options: Composer) => {
    if (!social.viewer) { window.location.hash = `/signin?next=${encodeURIComponent(social.location)}`; return }
    setComposer(options)
  }
  const options = [...topLinks, ...(social.viewer ? [{ label: 'My reader profile', path: `reader/${social.viewer}`, icon: UserRound }] : []), ...(social.viewer === demoPerson ? [{ label: 'Moderation', path: 'moderation', icon: ShieldCheck }] : [])]
  return <div className={`${pageWidth} space-y-4 py-5 sm:space-y-5 sm:py-8`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <ActionLink href={showPath()} className="gap-2"><span className="grid size-9 place-items-center rounded-lg bg-forest text-paper"><BookOpen size={18}/></span><span className="font-editorial text-xl font-semibold">BookLoop Community</span></ActionLink>
      <div className="w-full min-w-0 sm:max-w-[370px]"><SearchBox key={query} query={query}/></div>
    </div>
    {feed && <section className="grid overflow-hidden rounded-xl border border-forest bg-forest text-paper md:grid-cols-[1.05fr_1fr]">
      <div className="px-5 py-7 sm:px-8 sm:py-9 xl:px-11"><p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#d6b783]/60 px-2.5 py-1.5 text-xs font-bold tracking-[.12em] text-gold uppercase"><Sparkles size={13}/> A community for curious readers</p>
        <h1 className={heroTitle}>Good books.<br/>Better <em className="font-medium text-gold">together.</em></h1><p className="mt-3 max-w-md text-sm leading-relaxed text-paper sm:text-base">Find your reading people, trade notes on a chapter, and keep great books in circulation.</p><div className="mt-4 flex flex-wrap gap-2"><ActionLink variant="secondary" href={showPath('discover')} className="border-gold bg-gold text-ink hover:bg-[#ebce93]">Discover communities <ArrowRight size={16}/></ActionLink><Action className="border-paper/50 text-paper hover:bg-white/10" variant="secondary" onClick={() => compose({})}><Plus size={16}/> New post</Action></div>
      </div>
      <div className="relative min-h-33 md:min-h-full"><div className="absolute inset-0"><SocialImage src={heroPhoto} alt="Open book, tea, and clothbound volumes in afternoon light" className="size-full"/></div><a href={showPath('club', 'sunday')} className="absolute right-3 bottom-3 flex min-h-11 items-center gap-2 rounded-md bg-paper px-3 text-sm font-semibold text-forest hover:bg-mosswash"><ArrowDownRight size={16}/> Inside The Sunday Shelf</a></div>
    </section>}
    <div className={`grid items-start gap-4 lg:grid-cols-[minmax(10.5rem,.28fr)_minmax(0,1fr)] ${feed ? 'xl:grid-cols-[minmax(11rem,.32fr)_minmax(0,1fr)_minmax(13.75rem,.46fr)]' : ''}`}>
      <aside className={`${paperCard} p-2 lg:p-3`}><p className="hidden px-2 py-2 text-xs font-bold tracking-[.14em] text-[#765220] uppercase lg:block">Community</p><nav aria-label="Community sections" className="flex flex-wrap gap-0.5 lg:grid">
        {options.map(({ label, path: link, icon: Icon }) => { const current = path === communityPath(link); return <a key={link} aria-current={current ? 'page' : undefined} href={showPath(link)} className={`flex min-h-11 min-w-0 items-center gap-1.5 rounded-md px-2 text-sm leading-tight ${current ? 'bg-mosswash font-bold text-forest' : 'font-medium text-muted hover:bg-mosswash hover:text-forest'}`}><Icon size={16} className="shrink-0"/>{label}</a> })}
      </nav><p className={`hidden border-t border-rule px-2 pt-3 lg:mt-2 lg:block ${secondary}`}>Demo community · Changes stay in this tab until reload.</p></aside>
      <div className="min-w-0 space-y-4">
        {!feed && ['club', 'reader', 'post', 'book'].includes(part) && <ActionLink href={showPath(part === 'club' ? 'clubs' : part === 'book' ? 'books' : '')}><ArrowLeft size={16}/> {part === 'club' ? 'All clubs' : part === 'book' ? 'Book discussions' : 'Back to feed'}</ActionLink>}
        {feed ? <Feed key={social.viewer} social={social} posts={publicPosts} compose={compose}/> :
          ['discover', 'campuses', 'clubs'].includes(part) ? <Directory key={part} social={social} section={part} create={() => setCreateClub(true)}/> :
          part === 'club' ? club ? <ClubPage key={club.id} club={club} social={social} compose={club => compose({ club, book: social.books.find(b => b.id === social.state.clubs.find(c => c.id === club)?.bookId) })}/> : notFound :
          part === 'reader' ? person ? <ReaderPage key={person.id} person={person} social={social}/> : notFound :
          part === 'post' ? post ? <PostCard key={post.id} post={post} social={social} full/> : notFound :
          part === 'books' ? <><SectionTitle label="Talk about the text" title="Book discussions" body="Browse by title and keep edition-specific lending links attached to the conversation."/><BookRows books={[...books].sort((a, b) => publicPosts.filter(p => p.workId === b.workId).length - publicPosts.filter(p => p.workId === a.workId).length || a.title.localeCompare(b.title))} posts={publicPosts}/></> :
          part === 'book' ? book ? <><SectionTitle label="Book discussion" title={book.title} body={`By ${book.author} · Talk about the book, share a reading note, or find an edition to borrow.`} action={<Action onClick={() => compose({ book })}><Plus size={16}/> Start a discussion</Action>}/><section className={`${paperCard} p-4`}><h2 className={editorial}>Marketplace copies</h2><div className="flex flex-wrap gap-x-3">{social.books.filter(b => b.workId === book.workId && !b.paused).map(b => <ActionLink key={b.id} href={routeHref(listingPath(b))}>{b.city} · {social.available(b) ? 'Available' : 'Check dates'} <ArrowUpRight size={15}/></ActionLink>)}</div></section>{publicPosts.some(p => p.workId === book.workId) ? publicPosts.filter(p => p.workId === book.workId).map(p => <PostCard key={p.id} post={p} social={social}/>) : <Empty title="Be the first to leave a reading note"><p>Tell other readers what stayed with you.</p></Empty>}</> : notFound :
          part === 'challenges' ? <Challenges social={social} filter={query}/> :
          part === 'moderation' ? <Moderation social={social}/> :
          part === 'search' ? <SearchResults key={query} social={social} query={query} posts={publicPosts} books={books}/> :
          part === 'saved' ? <><SectionTitle label="Keep the good bits" title="Bookmarks" body="Save conversations you want to return to. Only you see this collection."/>
            {!social.viewer ? <SignInAction location={social.location}/> : saved.length ? saved.map(p => <PostCard key={p.id} post={p} social={social}/>) : <Empty title="No bookmarked posts"><ActionLink href={showPath()}>Find a conversation to save</ActionLink></Empty>}</> :
          part === 'requests' ? <><SectionTitle label="From shelf to shelf" title="Book requests" body="Looking for a book that isn’t available? Ask the community. Matching copies appear when they become available." action={<Action onClick={() => compose({ request: true })}><Plus size={16}/> Request a book</Action>}/>{publicPosts.some(p => p.request) ? publicPosts.filter(p => p.request).map(p => <PostCard key={p.id} post={p} social={social}/>) : <Empty title="No requests yet"><p>Start with a title and where you’d like to borrow it.</p></Empty>}</> : notFound}
      </div>
      {feed && <div className="min-w-0 lg:col-start-2 xl:col-start-auto"><Rail social={social}/></div>}
    </div>
    <p className={secondary}>Community preview · Demo accounts and activity are local to this tab. No posts, notifications, or images are sent to a server.</p>
    {composer && <PostComposer social={social} {...{ club: composer.club, book: composer.book, requestMode: composer.request }} close={() => setComposer(null)} onPosted={id => { window.location.hash = showPath('post', id).slice(1) }}/>}
    {createClub && <CreateClub social={social} campus={campus} onClose={() => setCreateClub(false)}/>}
  </div>
}

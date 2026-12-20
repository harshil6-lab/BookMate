import { ArrowRight, BookOpen, LockKeyhole, MapPin, MessageCircle, Plus, Target, Trophy, Users } from 'lucide-react'
import { ClubTools } from './community/ClubTools'
import { useState, type ReactNode } from 'react'
import { dateKey, dateText, listingPath } from './listingDetails'
import { Action, ActionLink, Field, routeHref } from './publicUi'
import { Badge, Dialog, Empty, ErrorState, fieldClass } from './ui'
import { clubAccess, postVisible, titleKey, type Challenge, type Club, type Person } from './communityState'
import { editorial, paperCard, Portrait, PostCard, secondary, showPath, SignInAction, SocialImage, uid, type SocialProps } from './CommunityPosts'

export function SectionTitle({ label, title, body, action }: { label: string; title: string; body: string; action?: ReactNode }) {
  return <header className="flex flex-wrap items-end justify-between gap-3"><div className="min-w-0"><p className="text-sm font-bold tracking-[.14em] text-[#765220] uppercase">{label}</p><h1 className="mt-1.5 font-editorial text-[clamp(2.25rem,4.5vw,3.45rem)] leading-tight font-semibold tracking-tight text-forest [overflow-wrap:anywhere]">{title}</h1><p className={`mt-1.5 max-w-xl ${secondary} [overflow-wrap:anywhere]`}>{body}</p></div>{action}</header>
}
export function ClubCard({ club, social }: { club: Club; social: SocialProps }) {
  const joined = club.members.includes(social.viewer)
  return <article className={`${paperCard} overflow-hidden`}>
    <SocialImage src={club.cover} alt={`${club.name} cover`} className="h-36"/>
    <div className="p-4"><div className="flex flex-wrap gap-1.5"><Badge>{club.private ? 'Private club' : 'Public club'}</Badge>{joined && <Badge>Member</Badge>}</div>
      <h2 className={`mt-2 ${editorial} [overflow-wrap:anywhere]`}><a href={showPath('club', club.id)} className="inline-flex min-h-11 items-center hover:underline">{club.name}</a></h2><p className={`${secondary} [overflow-wrap:anywhere]`}>{club.text}</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">{club.campus && <span className="inline-flex items-center gap-1"><MapPin size={14}/>{club.campus}</span>}{clubAccess(club, social.viewer) && <span className="inline-flex items-center gap-1"><Users size={14}/>{club.members.length} members</span>}</div>
    </div>
  </article>
}
export function CreateClub({ social, onClose, campus }: { social: SocialProps; onClose: () => void; campus: string }) {
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [scope, setScope] = useState(campus)

  const [bookId, setBook] = useState('')
  const [privacy, setPrivacy] = useState('Public')
  const [error, setError] = useState('')
  const [id] = useState(uid)
  return <Dialog title="Start a reading club" onClose={onClose}><form className="space-y-3" onSubmit={async e => {
    e.preventDefault()
    if (await social.command({ kind: 'club', id, name: name.trim(), text: text.trim(), campus: scope.trim(), private: privacy === 'Private', bookId: bookId || undefined })) {
      onClose(); window.location.hash = showPath('club', id).slice(1)
    } else setError('The club could not be created.')
  }}>
    {error && <ErrorState message={error}/>}
    <Field id="club-name" label="Club name" required maxLength={80} value={name} onChange={e => setName(e.target.value)}/>
    <label className="block text-sm font-semibold text-forest">Description<textarea className={`${fieldClass} mt-1 py-2`} maxLength={400} required rows={3} value={text} onChange={e => setText(e.target.value)}/></label>
    <div className="grid gap-2 sm:grid-cols-2"><Field id="club-campus" label="Campus (optional)" maxLength={100} value={scope} onChange={e => setScope(e.target.value)}/><label className="block text-sm font-semibold text-forest">Membership visibility<select className={`${fieldClass} mt-1.5`} value={privacy} onChange={e => setPrivacy(e.target.value)}><option>Public</option><option>Private</option></select></label></div>
    <label className="block text-sm font-semibold text-forest">Current reading selection<select value={bookId} onChange={e => setBook(e.target.value)} className={`${fieldClass} mt-1`}><option value="">Choose later</option>{social.books.filter(b => !b.paused).map(b => <option value={b.id} key={b.id}>{b.title} · {b.city}</option>)}</select></label>

    <Action type="submit">Create club</Action>
  </form></Dialog>
}
function PersonLink({ person }: { person: Person }) {
  return <a href={showPath('reader', person.id)} className="flex min-h-12 min-w-0 items-center gap-2 rounded-md px-1 py-1 hover:bg-mosswash"><Portrait person={person}/><span className="min-w-0"><strong className="block text-sm text-forest [overflow-wrap:anywhere]">{person.name}</strong><span className={`${secondary} block [overflow-wrap:anywhere]`}>{person.campus || 'BookMate reader'}</span></span></a>
}
export function ClubPage({ club, social, compose }: { club: Club; social: SocialProps; compose: (club: string) => void }) {
  const joined = club.members.includes(social.viewer)
  const pending = club.pending.includes(social.viewer)
  const visible = clubAccess(club, social.viewer)
  const book = social.books.find(b => b.id === club.bookId)

  const staff = club.host === social.viewer || club.roles?.[social.viewer] === 'moderator'
  const button = club.invitation ? <div className="flex flex-wrap gap-1"><Action onClick={() => void social.command({ kind: 'membership', id: club.id, action: 'accept' })}>Accept invitation</Action><Action variant="quiet" onClick={() => void social.command({ kind: 'membership', id: club.id, action: 'reject' })}>Decline invitation</Action></div>
    : club.host === social.viewer ? <Badge>Club host</Badge> : <Action variant={joined || pending ? 'secondary' : 'primary'} onClick={() => void social.send({ kind: 'membership', id: club.id })}>{joined ? 'Leave club' : pending ? 'Withdraw join request' : club.private ? 'Request to join' : 'Join club'}</Action>
  return <div className="space-y-4">
    <section className={`${paperCard} overflow-hidden`}><SocialImage key={club.cover} src={club.cover} alt={`${club.name} cover`} className="h-40 sm:h-50"/><div className="p-4 sm:p-6"><SectionTitle label={club.private ? 'Private reading club' : 'Public reading club'} title={club.name} body={club.text} action={button}/>{club.campus && <p className={`mt-2 flex items-center gap-1.5 ${secondary}`}><MapPin size={16}/>{club.campus}</p>}</div></section>
    {!visible ? <section className={`${paperCard} p-5`}><h2 className={`${editorial} flex items-center gap-2`}><LockKeyhole size={20}/> Members only</h2><p className={`mt-2 ${secondary}`}>{pending ? 'Your request is waiting for the host to approve it.' : 'The reading selection, schedule, members, and discussions are visible after the host approves your membership.'}</p></section> : <>
      <div className="grid items-start gap-3 md:grid-cols-2">
        <section className={`${paperCard} space-y-2 p-4`}><h2 className={editorial}>Current read</h2>{book ? <><p className="flex items-center gap-2 text-sm font-semibold text-forest"><BookOpen size={17}/>{book.title} · {book.author}</p><div className="flex flex-wrap gap-x-3"><ActionLink href={routeHref(listingPath(book))}>Marketplace copy <ArrowRight size={15}/></ActionLink><ActionLink href={showPath('book', book.workId)}>Discuss the book <ArrowRight size={15}/></ActionLink></div></> : <p className={secondary}>No current reading selection has been listed.</p>}

        </section>
        <section className={`${paperCard} p-4`}><h2 className={editorial}>Members <span className="text-base">· {club.members.length}</span></h2><ul className="mt-2">{club.members.map(id => social.state.people.find(p => p.id === id)).filter((p): p is Person => Boolean(p)).map(p => <li key={p.id}><PersonLink person={p}/></li>)}</ul>
        {staff && club.pending.length > 0 && <div className="mt-2 border-t border-rule pt-2"><h3 className="text-sm font-bold text-forest">Join requests</h3>{club.pending.map(id => <div key={id} className="flex flex-wrap items-center gap-1"><ActionLink href={showPath('reader', id)}>{social.state.people.find(p => p.id === id)?.name ?? 'Reader'}</ActionLink><Action onClick={() => social.send({ kind: 'approve', id: club.id, person: id, yes: true })}>Approve</Action><Action variant="quiet" onClick={() => social.send({ kind: 'approve', id: club.id, person: id, yes: false })}>Decline</Action></div>)}</div>}</section>
      </div>
      <ClubTools club={club} social={social}/>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className={editorial}>Club discussion</h2>{joined && <div className="flex flex-wrap gap-2"><Action variant="secondary" onClick={() => social.openChat('club', club.id)}><MessageCircle size={16}/> Open group chat</Action><Action onClick={() => compose(club.id)}><Plus size={16}/> New club post</Action></div>}</div>
      {social.state.posts.some(p => p.club === club.id && postVisible(social.state, p, social.viewer)) ? social.state.posts.filter(p => p.club === club.id && postVisible(social.state, p, social.viewer)).map(post => <PostCard key={post.id} social={social} post={post}/>) : <Empty title="A new conversation starts here"><p>{joined ? 'Share a question about the current read.' : 'Join to start a post in this club.'}</p></Empty>}
    </>}
  </div>
}
export function ReaderPage({ person, social }: { person: Person; social: SocialProps }) {
  const [tab, setTab] = useState('Posts')
  const followed = (social.state.follows[social.viewer] ?? []).includes(person.id)
  const following = social.state.follows[person.id] ?? []
  const followers = Object.keys(social.state.follows).filter(id => social.state.follows[id].includes(person.id))
  const posts = social.state.posts.filter(p => p.author === person.id && postVisible(social.state, p, social.viewer))
  return <div className="space-y-4">
    <section className={`${paperCard} p-5 sm:p-7`}><Portrait person={person} large/><div className="mt-2"><p className={secondary}>Reader ID · {person.id}</p><SectionTitle label="Reader profile" title={person.name} body={person.bio} action={person.id === social.viewer ? <ActionLink variant="secondary" href="#/account/settings">Edit my profile</ActionLink> : social.viewer ? <Action variant={followed ? 'secondary' : 'primary'} aria-pressed={followed} onClick={() => social.send({ kind: 'follow', id: person.id })}>{followed ? 'Unfollow' : 'Follow reader'}</Action> : <SignInAction location={social.location} children="Sign in to follow"/>}/></div>
      <p className={`mt-2 ${secondary}`}>{person.campus || 'BookMate reader'}</p><div className="mt-2 flex flex-wrap gap-1.5">{person.interests.map(item => <Badge key={item}>{item}</Badge>)}</div>{social.viewer && social.viewer !== person.id && <Action className="mt-3" variant="secondary" onClick={() => social.openChat('reader', person.id)}><MessageCircle size={17}/> Message reader</Action>}</section>
    <div className="flex flex-wrap gap-1" aria-label="Reader profile sections">{[{ name: 'Posts', count: posts.length }, { name: 'Following', count: following.length }, { name: 'Followers', count: followers.length }].map(({ name, count }) => <Action key={name} variant={tab === name ? 'primary' : 'secondary'} aria-pressed={tab === name} onClick={() => setTab(name)}>{name} · {count}</Action>)}</div>
    {tab === 'Posts' ? posts.length ? posts.map(post => <PostCard key={post.id} post={post} social={social}/>) : <Empty title="No visible posts yet"><p>New conversations will appear here.</p></Empty> :
      <div className={`${paperCard} p-4`}>{(tab === 'Following' ? following : followers).length ? <ul>{(tab === 'Following' ? following : followers).map(id => social.state.people.find(item => item.id === id)).filter((p): p is Person => Boolean(p)).map(p => <li key={p.id}><PersonLink person={p}/></li>)}</ul> : <p className={secondary}>No readers in this list yet.</p>}</div>}
  </div>
}

function ChallengeCard({ challenge: c, social }: { challenge: Challenge; social: SocialProps }) {
  const [listing, setListing] = useState('')
  const [showBoard, setShowBoard] = useState(false)
  const progress = c.participants[social.viewer]
  const ended = c.end < dateKey(new Date())
  const counts = c.counts ?? []
  const books = social.books.filter(book => !book.paused && (!c.books?.length || c.books.includes(book.id)))
  return <article className={`${paperCard} space-y-3 p-4 sm:p-5`}>
    <div className="flex flex-wrap items-start justify-between gap-2"><Trophy size={22}/><Badge>{ended ? 'Ended' : progress?.length === c.goal ? 'Goal reached' : c.community ? `${c.participantCount ?? 1} reading along` : 'Personal goal'}</Badge></div>
    <h2 className={editorial}>{c.title}</h2><p className={secondary}>{c.text}</p><p className={secondary}>{c.goal} books · Ends {dateText(c.end)}</p>
    {Boolean(c.books?.length) && <section><h3 className="font-semibold text-forest">Reading list</h3>
      {books.length ? books.map(book => <ActionLink key={book.id} href={routeHref(listingPath(book))}>{book.title} <ArrowRight size={15}/></ActionLink>) : <p className={secondary}>The linked copies are currently unavailable.</p>}
    </section>}
    {progress ? <div className="space-y-2">
      <p className={secondary}>{progress.length} of {c.goal} books finished · {c.streak ?? 0}-day streak</p>
      <progress aria-label={`Progress in ${c.title}`} className="block h-2.5 w-full accent-forest" value={progress.length} max={c.goal}/>
      {c.badges?.map(badge => <Badge key={badge}>{badge}</Badge>)}
      {progress.length > 0 && <ul className={`list-inside list-disc ${secondary}`}>{progress.map(item => <li key={item}>{item}</li>)}</ul>}
      {!ended && progress.length < c.goal && <form className="flex flex-wrap items-end gap-2" onSubmit={async e => {
        e.preventDefault()
        if (await social.command({ kind: 'complete', id: c.id, listingId: listing })) setListing('')
      }}>
        <label className="min-w-40 flex-1 text-sm font-semibold text-forest">Finished book
          <select className={fieldClass} required value={listing} onChange={e => setListing(e.target.value)}><option value="">Choose a marketplace copy</option>{books.map(book => <option key={book.id} value={book.id}>{book.title} · {book.author}</option>)}</select>
        </label><Action type="submit" disabled={social.busy || !listing}>Log book</Action>
      </form>}
    </div> : !ended && <Action onClick={() => void social.send({ kind: 'enroll', id: c.id })}>Join challenge</Action>}
    {c.board && social.location.split('?')[0] !== `/community/challenge/${c.id}` && <ActionLink href={showPath('challenge', c.id)}>Open leaderboard <ArrowRight size={15}/></ActionLink>}
    {c.board && social.location.split('?')[0] === `/community/challenge/${c.id}` && <div className="border-t border-rule pt-1"><Action variant="quiet" aria-expanded={showBoard} onClick={() => setShowBoard(!showBoard)}>{showBoard ? 'Hide' : 'View'} leaderboard</Action>
      {showBoard && (counts.length ? <ol className="divide-y divide-rule">{counts.map(({ id, count }, index) => <li key={id} className="flex flex-wrap justify-between text-sm text-muted">
        <ActionLink href={showPath('reader', id)}>{index + 1}. {social.state.people.find(p => p.id === id)?.name ?? 'Reader'}</ActionLink>{count}/{c.goal} books
      </li>)}</ol> : <p className={secondary}>No published progress yet.</p>)}
    </div>}
  </article>
}

export function Challenges({ social, filter = '', selected = '' }: { social: SocialProps; filter?: string; selected?: string }) {
  const [open, setOpen] = useState(false)
  const challenges = social.state.challenges.filter(c => (!selected || c.id === selected) && (!filter || titleKey(`${c.title} ${c.text}`).includes(titleKey(filter))))
  return <div className="space-y-4">
    <SectionTitle label="Read with intention" title="Reading challenges" body="Set a finish line and keep a record of the books you finish." action={<Action onClick={() => setOpen(true)}><Plus size={16}/> New challenge</Action>}/>
    <label className="flex min-h-11 items-center gap-2 text-sm text-forest"><input type="checkbox" checked={social.state.leaderboard ?? false} disabled={social.busy}
      onChange={e => void social.command({ kind: 'privacy', enabled: e.target.checked })}/> Show my progress on community leaderboards</label>
    {challenges.length ? <div className="grid items-start gap-3 md:grid-cols-2">{challenges.map(c => <ChallengeCard key={c.id} challenge={c} social={social}/>)}</div> : <Empty title={selected ? 'Challenge unavailable' : 'No challenges yet'}><p>{selected ? 'This challenge may be personal.' : 'Create a goal to start tracking books.'}</p></Empty>}
    {open && <ChallengeForm social={social} close={() => setOpen(false)}/>}
  </div>
}

function ChallengeForm({ social, close }: { social: SocialProps; close: () => void }) {
  const [id] = useState(uid)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [goal, setGoal] = useState('3')
  const [end, setEnd] = useState('')
  const [community, setCommunity] = useState(false)
  const [board, setBoard] = useState(true)
  const [period, setPeriod] = useState('month')
  const [books, setBooks] = useState<string[]>([])
  return <Dialog title="Create a reading challenge" onClose={close}><form className="space-y-3" onSubmit={async e => {
    e.preventDefault()
    if (await social.command({ kind: 'challenge', id, title, text, goal: Number(goal), end: end || undefined, period, community, board: community && board, books })) close()
  }}>
    {social.error && <ErrorState message={social.error}/>}
    <Field id="new-challenge-title" label="Challenge title" value={title} maxLength={100} required onChange={e => setTitle(e.target.value)}/>
    <Field id="new-challenge-description" label="What should readers do?" value={text} maxLength={600} required onChange={e => setText(e.target.value)}/>
    <Field id="new-challenge-goal" label="Number of books" type="number" min={1} max={100} value={goal} required onChange={e => setGoal(e.target.value)}/>
    <label className="block text-sm font-semibold text-forest">Time period<select className={fieldClass} value={period} onChange={e => setPeriod(e.target.value)}><option value="month">This month</option><option value="year">This year</option><option value="custom">Custom deadline</option></select></label>
    {period === 'custom' && <Field id="new-challenge-end" label="Finish by" type="date" min={dateKey(new Date())} value={end} required onChange={e => setEnd(e.target.value)}/>}
    <label className="block text-sm font-semibold text-forest">Required copies (optional)
      <select className={fieldClass} multiple value={books} onChange={e => setBooks([...e.target.selectedOptions].map(option => option.value).slice(0, 20))}>
        {social.books.filter(book => !book.paused).map(book => <option key={book.id} value={book.id}>{book.title} · {book.city}</option>)}
      </select>
    </label>
    <label className="flex min-h-11 items-center gap-2 text-sm text-forest"><input type="checkbox" checked={community} onChange={e => setCommunity(e.target.checked)}/> Let other readers join</label>
    {community && <label className="flex min-h-11 items-center gap-2 text-sm text-forest"><input type="checkbox" checked={board} onChange={e => setBoard(e.target.checked)}/> Enable an opt-in leaderboard</label>}
    <Action type="submit" disabled={social.busy}>Create challenge <Target size={16}/></Action>
  </form></Dialog>
}
export { PersonLink }

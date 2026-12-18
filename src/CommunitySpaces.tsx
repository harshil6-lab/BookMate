import { ArrowRight, BookOpen, CalendarDays, LockKeyhole, MapPin, MessageCircle, Plus, ShieldCheck, Target, Trophy, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { dateKey, dateText, listingPath } from './listingDetails'
import { Action, ActionLink, Field, routeHref } from './publicUi'
import { Badge, Dialog, Empty, ErrorState, fieldClass } from './ui'
import { clubAccess, demoPerson, postVisible, titleKey, type Challenge, type Club, type Person } from './communityState'
import { editorial, ImageField, paperCard, Portrait, PostCard, secondary, showPath, SignInAction, SocialImage, uid, type SocialProps } from './CommunityPosts'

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
  const [cover, setCover] = useState('')
  const [bookId, setBook] = useState('')
  const [privacy, setPrivacy] = useState('Public')
  const [schedule, setSchedule] = useState('')
  const [scheduleTitle, setScheduleTitle] = useState('')
  const [event, setEvent] = useState('')
  const [eventTitle, setEventTitle] = useState('')
  const [eventPlace, setEventPlace] = useState('')
  const [error, setError] = useState('')
  const today = dateKey(new Date())
  return <Dialog title="Start a reading club" onClose={onClose}><form className="space-y-3" onSubmit={e => {
    e.preventDefault()
    if (!name.trim() || !text.trim() || Boolean(schedule) !== Boolean(scheduleTitle.trim()) || (Boolean(event) || Boolean(eventTitle.trim()) || Boolean(eventPlace.trim())) && (!event || !eventTitle.trim() || !eventPlace.trim())) { setError('Enter a name and description, and complete any schedule or event you’ve started.'); return }
    const club = { id: uid(), name: name.trim(), text: text.trim(), campus: scope.trim(), private: privacy === 'Private', cover: cover || '/images/community-reading.webp', host: social.viewer, members: [social.viewer], pending: [], bookId: bookId || undefined,
      schedule: schedule ? [{ day: schedule, title: scheduleTitle.trim() }] : [], events: event ? [{ day: event, title: eventTitle.trim(), place: eventPlace.trim() }] : [] }
    if (social.send({ kind: 'club', club })) { onClose(); window.location.hash = showPath('club', club.id).slice(1) }
  }}>
    {error && <ErrorState message={error}/>}
    <Field id="club-name" label="Club name" required maxLength={80} value={name} onChange={e => setName(e.target.value)}/>
    <label className="block text-sm font-semibold text-forest">Description<textarea className={`${fieldClass} mt-1 py-2`} maxLength={400} required rows={3} value={text} onChange={e => setText(e.target.value)}/></label>
    <div className="grid gap-2 sm:grid-cols-2"><Field id="club-campus" label="Campus (optional)" maxLength={100} value={scope} onChange={e => setScope(e.target.value)}/><label className="block text-sm font-semibold text-forest">Membership visibility<select className={`${fieldClass} mt-1.5`} value={privacy} onChange={e => setPrivacy(e.target.value)}><option>Public</option><option>Private</option></select></label></div>
    <label className="block text-sm font-semibold text-forest">Current reading selection<select value={bookId} onChange={e => setBook(e.target.value)} className={`${fieldClass} mt-1`}><option value="">Choose later</option>{social.books.filter(b => !b.paused).map(b => <option value={b.id} key={b.id}>{b.title} · {b.city}</option>)}</select></label>
    <ImageField label="Add a cover image" image={cover} onValue={setCover}/>
    <details className="rounded-md border border-rule px-3"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-forest">Add reading dates or an event (optional)</summary><div className="space-y-2 pb-3">
      <Field id="club-schedule-title" label="Reading milestone" maxLength={100} value={scheduleTitle} onChange={e => setScheduleTitle(e.target.value)}/><Field id="club-schedule" label="Milestone date" type="date" min={today} value={schedule} onChange={e => setSchedule(e.target.value)}/>
      <Field id="club-event-title" label="Event name" maxLength={100} value={eventTitle} onChange={e => setEventTitle(e.target.value)}/><Field id="club-event-date" label="Event date" type="date" min={today} value={event} onChange={e => setEvent(e.target.value)}/><Field id="club-event-place" label="Event place and time" maxLength={140} value={eventPlace} onChange={e => setEventPlace(e.target.value)}/>
    </div></details>
    <Action type="submit">Create club</Action>
  </form></Dialog>
}
function PersonLink({ person }: { person: Person }) {
  return <a href={showPath('reader', person.id)} className="flex min-h-12 min-w-0 items-center gap-2 rounded-md px-1 py-1 hover:bg-mosswash"><Portrait person={person}/><span className="min-w-0"><strong className="block text-sm text-forest [overflow-wrap:anywhere]">{person.name}</strong><span className={`${secondary} block [overflow-wrap:anywhere]`}>{person.campus || 'BookMate reader'}</span></span></a>
}
export function ClubPage({ club, social, compose }: { club: Club; social: SocialProps; compose: (club: string) => void }) {
  const today = dateKey(new Date())
  const joined = club.members.includes(social.viewer)
  const pending = club.pending.includes(social.viewer)
  const visible = clubAccess(club, social.viewer)
  const book = social.books.find(b => b.id === club.bookId)
  const button = !social.viewer ? <SignInAction location={social.location}/> : club.host === social.viewer ? <Badge>Club host</Badge> : <Action variant={joined || pending ? 'secondary' : 'primary'} onClick={() => social.send({ kind: 'membership', id: club.id })}>{joined ? 'Leave club' : pending ? 'Withdraw join request' : club.private ? 'Request to join' : 'Join club'}</Action>
  return <div className="space-y-4">
    <section className={`${paperCard} overflow-hidden`}><SocialImage key={club.cover} src={club.cover} alt={`${club.name} cover`} className="h-40 sm:h-50"/><div className="p-4 sm:p-6"><SectionTitle label={club.private ? 'Private reading club' : 'Public reading club'} title={club.name} body={club.text} action={button}/>{club.campus && <p className={`mt-2 flex items-center gap-1.5 ${secondary}`}><MapPin size={16}/>{club.campus}</p>}</div></section>
    {!visible ? <section className={`${paperCard} p-5`}><h2 className={`${editorial} flex items-center gap-2`}><LockKeyhole size={20}/> Members only</h2><p className={`mt-2 ${secondary}`}>{pending ? 'Your request is waiting for the host to approve it.' : 'The reading selection, schedule, members, and discussions are visible after the host approves your membership.'}</p></section> : <>
      <div className="grid items-start gap-3 md:grid-cols-2">
        <section className={`${paperCard} space-y-2 p-4`}><h2 className={editorial}>Current read</h2>{book ? <><p className="flex items-center gap-2 text-sm font-semibold text-forest"><BookOpen size={17}/>{book.title} · {book.author}</p><div className="flex flex-wrap gap-x-3"><ActionLink href={routeHref(listingPath(book))}>Marketplace copy <ArrowRight size={15}/></ActionLink><ActionLink href={showPath('book', book.workId)}>Discuss the book <ArrowRight size={15}/></ActionLink></div></> : <p className={secondary}>No current reading selection has been listed.</p>}
          <h3 className="border-t border-rule pt-2 text-sm font-bold text-forest">Reading schedule</h3>{club.schedule.length ? <ul className={`space-y-1 ${secondary}`}>{club.schedule.map(({ day, title }, i) => <li key={`${day}:${i}`}><strong className="text-forest">{dateText(day)}</strong> · {title}</li>)}</ul> : <p className={secondary}>No reading dates set yet.</p>}
          <h3 className="border-t border-rule pt-2 text-sm font-bold text-forest">Upcoming events</h3>{club.events.some(event => event.day >= today) ? <ul className={`space-y-1 ${secondary}`}>{club.events.filter(event => event.day >= today).map(({ day, title, place }, i) => <li key={`${day}:${i}`}><span className="flex items-center gap-1.5 font-semibold text-forest"><CalendarDays size={15}/> {dateText(day)} · {title}</span>{place}</li>)}</ul> : <p className={secondary}>No upcoming events.</p>}
        </section>
        <section className={`${paperCard} p-4`}><h2 className={editorial}>Members <span className="text-base">· {club.members.length}</span></h2><ul className="mt-2">{club.members.map(id => social.state.people.find(p => p.id === id)).filter((p): p is Person => Boolean(p)).map(p => <li key={p.id}><PersonLink person={p}/></li>)}</ul>
        {club.host === social.viewer && club.pending.length > 0 && <div className="mt-2 border-t border-rule pt-2"><h3 className="text-sm font-bold text-forest">Join requests</h3>{club.pending.map(id => <div key={id} className="flex flex-wrap items-center gap-1"><ActionLink href={showPath('reader', id)}>{social.state.people.find(p => p.id === id)?.name ?? 'Reader'}</ActionLink><Action onClick={() => social.send({ kind: 'approve', id: club.id, person: id, yes: true })}>Approve</Action><Action variant="quiet" onClick={() => social.send({ kind: 'approve', id: club.id, person: id, yes: false })}>Decline</Action></div>)}</div>}</section>
      </div>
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
    <section className={`${paperCard} p-5 sm:p-7`}><Portrait person={person} large/><div className="mt-2"><SectionTitle label="Reader profile" title={person.name} body={person.bio} action={person.id === social.viewer ? <ActionLink variant="secondary" href="#/account/settings">Edit my profile</ActionLink> : social.viewer ? <Action variant={followed ? 'secondary' : 'primary'} aria-pressed={followed} onClick={() => social.send({ kind: 'follow', id: person.id })}>{followed ? 'Unfollow' : 'Follow reader'}</Action> : <SignInAction location={social.location} children="Sign in to follow"/>}/></div>
      <p className={`mt-2 ${secondary}`}>{person.campus || 'BookMate reader'}</p><div className="mt-2 flex flex-wrap gap-1.5">{person.interests.map(item => <Badge key={item}>{item}</Badge>)}</div>{social.viewer && social.viewer !== person.id && <Action className="mt-3" variant="secondary" onClick={() => social.openChat('reader', person.id)}><MessageCircle size={17}/> Message reader</Action>}</section>
    <div className="flex flex-wrap gap-1" aria-label="Reader profile sections">{[{ name: 'Posts', count: posts.length }, { name: 'Following', count: following.length }, { name: 'Followers', count: followers.length }].map(({ name, count }) => <Action key={name} variant={tab === name ? 'primary' : 'secondary'} aria-pressed={tab === name} onClick={() => setTab(name)}>{name} · {count}</Action>)}</div>
    {tab === 'Posts' ? posts.length ? posts.map(post => <PostCard key={post.id} post={post} social={social}/>) : <Empty title="No visible posts yet"><p>New conversations will appear here.</p></Empty> :
      <div className={`${paperCard} p-4`}>{(tab === 'Following' ? following : followers).length ? <ul>{(tab === 'Following' ? following : followers).map(id => social.state.people.find(item => item.id === id)).filter((p): p is Person => Boolean(p)).map(p => <li key={p.id}><PersonLink person={p}/></li>)}</ul> : <p className={secondary}>No readers in this list yet.</p>}</div>}
  </div>
}
function ChallengeCard({ challenge: c, social }: { challenge: Challenge; social: SocialProps }) {
  const [title, setTitle] = useState('')
  const [issue, setIssue] = useState('')
  const [board, setBoard] = useState(false)
  const progress = c.participants[social.viewer]
  const ended = c.end < dateKey(new Date())
  const people = Object.entries(c.participants).sort((a, b) => b[1].length - a[1].length)
  return <article className={`${paperCard} space-y-3 p-4 sm:p-5`}><div className="flex flex-wrap items-start justify-between gap-2"><span className="grid size-11 place-items-center rounded-lg bg-mosswash text-forest"><Trophy size={22}/></span><Badge>{ended ? 'Ended' : progress?.length === c.goal ? 'Goal reached' : `${people.length} reading along`}</Badge></div>
    <h2 className={editorial}>{c.title}</h2><p className={secondary}>{c.text}</p><p className="text-sm font-semibold text-forest">{c.goal} {c.goal === 1 ? 'book' : 'books'} · Ends {dateText(c.end)}</p>
    {progress ? <div className="space-y-2"><p className={secondary}>{progress.length} of {c.goal} books finished</p><progress aria-label={`Progress in ${c.title}`} className="block h-2.5 w-full accent-forest" value={progress.length} max={c.goal}/>
      {progress.length > 0 && <ul className={`list-inside list-disc ${secondary}`}>{progress.map(item => <li key={item}>{item}</li>)}</ul>}
      {!ended && progress.length < c.goal && <form className="flex flex-wrap items-end gap-2" onSubmit={e => {
        e.preventDefault()
        if (social.send({ kind: 'log', id: c.id, title })) { setTitle(''); setIssue('') } else setIssue('Enter a title you haven’t already counted.')
      }}><Field className="min-w-0 flex-1 basis-40" id={`challenge-title-${c.id}`} label="Finished book title" value={title} maxLength={120} required onChange={e => { setTitle(e.target.value); setIssue('') }}/><Action type="submit">Log book</Action>{issue && <p role="alert" className={`w-full ${secondary}`}>{issue}</p>}</form>}</div> : !ended && (social.viewer ? <Action onClick={() => social.send({ kind: 'enroll', id: c.id })}>Join challenge</Action> : <SignInAction location={social.location}/>)}
    {c.board && <div className="border-t border-rule pt-1"><Action variant="quiet" className="px-2" aria-expanded={board} onClick={() => setBoard(!board)}>{board ? 'Hide' : 'View'} leaderboard</Action>{board && (people.length ? <ol className="divide-y divide-rule">{people.map(([id, books], i) => <li key={id} className="flex flex-wrap items-center justify-between gap-1 text-sm text-muted"><ActionLink href={showPath('reader', id)}>{i + 1}. {social.state.people.find(p => p.id === id)?.name ?? 'Reader'}</ActionLink>{books.length}/{c.goal} books</li>)}</ol> : <p className={secondary}>No readers have joined yet.</p>)}</div>}
  </article>
}
export function Challenges({ social, filter = '' }: { social: SocialProps; filter?: string }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [goal, setGoal] = useState('3')
  const [end, setEnd] = useState('')
  const [board, setBoard] = useState(false)
  const today = dateKey(new Date())
  return <div className="space-y-4"><SectionTitle label="Read with intention" title="Reading challenges" body="Set a finish line, keep a record of what you’ve read, and read alongside others at your own pace." action={social.viewer ? <Action onClick={() => setOpen(true)}><Plus size={16}/> New challenge</Action> : <SignInAction location={social.location}/>}/>
    <div className="grid items-start gap-3 md:grid-cols-2">{social.state.challenges.filter(c => !filter || titleKey(`${c.title} ${c.text}`).includes(titleKey(filter))).map(c => <ChallengeCard key={c.id} challenge={c} social={social}/>)}</div>
    {open && <Dialog title="Create a reading challenge" onClose={() => setOpen(false)}><form className="space-y-3" onSubmit={e => {
      e.preventDefault()
      if (social.send({ kind: 'challenge', challenge: { id: uid(), title: title.trim(), text: text.trim(), goal: Number(goal), end, board, participants: { [social.viewer]: [] } } })) { setOpen(false); setTitle(''); setText(''); setEnd(''); setGoal('3'); setBoard(false) }
    }}>
      <Field id="new-challenge-title" label="Challenge title" value={title} maxLength={90} required onChange={e => setTitle(e.target.value)}/>
      <Field id="new-challenge-description" label="What should readers do?" value={text} maxLength={220} required onChange={e => setText(e.target.value)}/>
      <div className="grid gap-2 sm:grid-cols-2"><Field id="new-challenge-goal" label="Number of books" type="number" min={1} max={100} value={goal} required onChange={e => setGoal(e.target.value)}/><Field id="new-challenge-end" label="Finish by" type="date" min={today} value={end} required onChange={e => setEnd(e.target.value)}/></div>
      <label className="flex min-h-11 items-center gap-2 text-sm text-forest"><input type="checkbox" checked={board} onChange={e => setBoard(e.target.checked)} className="size-4 accent-forest"/> Show a leaderboard with public progress totals</label>
      <Action type="submit" disabled={!title.trim() || !text.trim()}>Create challenge <Target size={16}/></Action>
    </form></Dialog>}
  </div>
}
export function Moderation({ social }: { social: SocialProps }) {
  const [filter, setFilter] = useState('Open')
  const reports = social.state.reports.filter(r => filter === 'All' || r.state === filter)
  if (social.viewer !== demoPerson) return <Empty title="Moderator access required"><p>The demo moderation queue is available to the designated demo moderator.</p>{!social.viewer && <SignInAction location={social.location}/>}</Empty>
  return <div className="space-y-4"><SectionTitle label="Community care" title="Moderation queue" body="Review reports and decide whether to hide a post or dismiss the report. Decisions affect only this demo session."/>
    <div className="flex flex-wrap gap-1" aria-label="Report status">{['Open', 'Hidden', 'All'].map(status => <Action key={status} variant={status === filter ? 'primary' : 'secondary'} aria-pressed={status === filter} onClick={() => setFilter(status)}>{status}</Action>)}</div>
    {reports.length ? reports.map(r => {
      const post = social.state.posts.find(p => p.id === r.post)
      return <article key={r.id} className={`${paperCard} p-4 sm:p-5`}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className={`${editorial} flex items-center gap-2`}><ShieldCheck size={19}/> Post report</h2><Badge>{r.state}</Badge></div>
        <p className={`mt-2 ${secondary}`}>Reported by {social.state.people.find(p => p.id === r.from)?.name ?? 'Reader'} · {r.reason}</p>
        <p className="my-2 rounded-lg bg-paper p-3 text-sm text-ink [overflow-wrap:anywhere]">{post?.text ?? 'The post is missing.'}</p>
        <div className="flex flex-wrap gap-2">{r.state === 'Open' && <><Action onClick={() => social.send({ kind: 'moderate', id: r.id, decision: 'Hidden' })}>Hide post</Action><Action variant="secondary" onClick={() => social.send({ kind: 'moderate', id: r.id, decision: 'Dismissed' })}>Dismiss report</Action></>}{r.state === 'Hidden' && <Action variant="secondary" onClick={() => social.send({ kind: 'moderate', id: r.id, decision: 'Restored' })}>Restore post</Action>}</div>
      </article>
    }) : <Empty title="No reports in this view"><p>New reader reports will appear here.</p></Empty>}
  </div>
}
export { PersonLink }

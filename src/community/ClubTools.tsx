import { useState } from 'react'
import type { Club, CommunityEvent } from '../../backend/src/domain/community'
import { Action, ActionLink, Field, routeHref } from '../publicUi'
import { Badge, Dialog, fieldClass } from '../ui'
import { listingPath } from '../listingDetails'
import { editorial, paperCard, secondary, showPath, uid, type SocialProps } from '../CommunityPosts'

export function ClubTools({ club, social }: { club: Club; social: SocialProps }) {
  const [target, setTarget] = useState('')
  const [bookId, setBookId] = useState('')
  const host = club.host === social.viewer
  const staff = host || club.roles?.[social.viewer] === 'moderator'
  const member = club.members.includes(social.viewer)
  const change = (action: string, target: string, role?: string) => social.command({ kind: 'membership', id: club.id, action, target, role })
  const reading = (listingId: string, enabled: boolean) => social.command({ kind: 'reading', id: club.id, listingId, enabled })
  return <div className="space-y-4">
    <section className={`${paperCard} space-y-2 p-4`}>
      <h2 className={editorial}>Reading list</h2>
      {club.reading?.length ? <ul className="divide-y divide-rule">{club.reading.map(id => {
        const book = social.books.find(item => item.id === id)
        return <li key={id} className="flex flex-wrap items-center justify-between gap-2">
          {book ? <ActionLink href={routeHref(listingPath(book))}>{book.title} · {book.author}</ActionLink> : <span className={secondary}>Marketplace copy unavailable</span>}
          {staff && <Action variant="quiet" disabled={social.busy} onClick={() => void reading(id, false)}>Remove from reading list</Action>}
        </li>
      })}</ul> : <p className={secondary}>No books have been added.</p>}
      {staff && <form className="flex flex-wrap items-end gap-2" onSubmit={async event => { event.preventDefault(); if (await reading(bookId, true)) setBookId('') }}>
        <label className="min-w-40 flex-1 text-sm font-semibold text-forest">Marketplace copy
          <select className={fieldClass} required value={bookId} onChange={event => setBookId(event.target.value)}><option value="">Choose a copy</option>
            {social.books.filter(book => !book.paused && !club.reading?.includes(book.id)).map(book => <option key={book.id} value={book.id}>{book.title} · {book.city}</option>)}
          </select>
        </label><Action type="submit" disabled={social.busy}>Add book</Action>
      </form>}
    </section>
    {staff && <section className={`${paperCard} space-y-2 p-4`}>
      <h2 className={editorial}>Manage members</h2>
      <form className="flex flex-wrap items-end gap-2" onSubmit={async event => { event.preventDefault(); if (await change('invite', target.trim())) setTarget('') }}>
        <Field className="min-w-40 flex-1" id="invite-reader" label="Reader ID" value={target} required onChange={event => setTarget(event.target.value)}/>
        <Action type="submit" disabled={social.busy}>Send invitation</Action>
      </form>
      {club.members.filter(id => id !== club.host && id !== social.viewer).map(id => {
        const moderator = club.roles?.[id] === 'moderator'
        return <div key={id} className="flex flex-wrap items-center gap-1 border-t border-rule">
          <ActionLink href={showPath('reader', id)}>{social.state.people.find(person => person.id === id)?.name ?? 'Reader'}</ActionLink>
          <Badge>{moderator ? 'Moderator' : 'Member'}</Badge>
          {host && <><Action variant="quiet" disabled={social.busy} onClick={() => void change('role', id, moderator ? 'member' : 'moderator')}>{moderator ? 'Remove moderator role' : 'Make moderator'}</Action>
            <Action variant="quiet" disabled={social.busy} onClick={() => { if (window.confirm('Transfer ownership of this club?')) void change('transfer', id) }}>Transfer ownership</Action></>}
          {(host || !moderator) && <Action variant="quiet" disabled={social.busy} onClick={() => { if (window.confirm('Remove this member from the club?')) void change('remove', id) }}>Remove member</Action>}
        </div>
      })}
      <ActionLink href={showPath('moderation', club.id)}>Review club reports</ActionLink>
    </section>}
    <ClubEvents club={club} social={social} member={member} staff={staff}/>
  </div>
}

function ClubEvents({ club, social, member, staff }: { club: Club; social: SocialProps; member: boolean; staff: boolean }) {
  const [edit, setEdit] = useState<CommunityEvent | 'new'>()
  const [past, setPast] = useState(false)
  const entries = (social.state.events ?? []).filter(item => item.club === club.id)
  const history = (item: CommunityEvent) => Boolean(item.cancelled || Date.parse(item.startsAt) <= Date.now())
  return <section className={`${paperCard} space-y-3 p-4`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className={editorial}>Club events</h2>
      <div className="flex flex-wrap gap-1">
        <Action variant={past ? 'quiet' : 'secondary'} onClick={() => setPast(false)}>Upcoming</Action>
        <Action variant={past ? 'secondary' : 'quiet'} onClick={() => setPast(true)}>Past and cancelled</Action>
        {staff && <Action onClick={() => setEdit('new')}>New event</Action>}
      </div>
    </div>
    {!entries.some(item => history(item) === past) && <p className={secondary}>{past ? 'No past or cancelled events.' : 'No upcoming events.'}</p>}
    {entries.filter(item => history(item) === past).map(item => <article key={item.id} className="space-y-1 border-t border-rule pt-2">
      <h3 className="font-semibold text-forest">{item.title}</h3>
      <p className={secondary}><time dateTime={item.startsAt}>{new Date(item.startsAt).toLocaleString()}</time> · {item.kind} · {item.mode === 'online' ? 'Online' : 'In person'} · {item.attending}/{item.capacity} attending{item.cancelled ? ' · Cancelled' : ''}</p>
      {member && item.place && (item.mode === 'online' ? <a className="inline-flex min-h-11 items-center text-sm font-semibold text-forest underline" href={item.place} target="_blank" rel="noreferrer">Open meeting link</a> : <p className={secondary}>{item.place}</p>)}
      {member && !past && <div className="flex flex-wrap gap-1">
        <Action variant="secondary" disabled={social.busy || !item.going && item.attending >= item.capacity}
          onClick={() => void social.command({ kind: 'rsvp', id: item.id, enabled: !item.going })}>{item.going ? 'Cancel RSVP' : item.attending >= item.capacity ? 'Event full' : 'RSVP'}</Action>
        {staff && <><Action variant="quiet" onClick={() => setEdit(item)}>Edit event</Action><Action variant="quiet" disabled={social.busy}
          onClick={() => { if (window.confirm('Cancel this event for everyone?')) void social.command({ kind: 'cancelEvent', id: item.id }) }}>Cancel event</Action></>}
      </div>}
    </article>)}
    {edit && <EventForm club={club.id} event={edit === 'new' ? undefined : edit} social={social} close={() => setEdit(undefined)}/>}
  </section>
}

function localTime(value?: string) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function EventForm({ club, event, social, close }: { club: string; event?: CommunityEvent; social: SocialProps; close: () => void }) {
  const [id] = useState(() => event?.id ?? uid())
  const [title, setTitle] = useState(event?.title ?? '')
  const [startsAt, setStart] = useState(localTime(event?.startsAt))
  const [mode, setMode] = useState(event?.mode ?? 'in_person')
  const [category, setCategory] = useState(event?.kind ?? 'meeting')
  const [place, setPlace] = useState(event?.place ?? '')
  const [capacity, setCapacity] = useState(String(event?.capacity ?? 8))
  const [issue, setIssue] = useState('')
  return <Dialog title={event ? 'Edit club event' : 'Create club event'} onClose={close}><form className="space-y-2" onSubmit={async submit => {
    submit.preventDefault()
    const time = new Date(startsAt)
    if (!Number.isFinite(time.getTime())) { setIssue('Choose a start date and time.'); return }
    if (await social.command({ kind: 'event', id, club, title, startsAt: time.toISOString(), mode, category, place, capacity: Number(capacity) })) close()
    else setIssue('The event could not be saved. Check its date, capacity, and location.')
  }}>
    {issue && <p role="alert" className={secondary}>{issue}</p>}
    <Field id="event-title" label="Event title" required maxLength={100} value={title} onChange={e => setTitle(e.target.value)}/>
    <Field id="event-time" label="Start time in your timezone" type="datetime-local" required value={startsAt} onChange={e => setStart(e.target.value)}/>
    <label className="block text-sm font-semibold text-forest">Event type<select className={fieldClass} value={category} onChange={e => setCategory(e.target.value as CommunityEvent['kind'])}><option value="meeting">Book club meeting</option><option value="discussion">Reading discussion</option><option value="exchange">Book exchange</option></select></label>
    <label className="block text-sm font-semibold text-forest">Format<select className={fieldClass} value={mode} onChange={e => setMode(e.target.value as CommunityEvent['mode'])}><option value="in_person">In person</option><option value="online">Online</option></select></label>
    <Field id="event-place" label={mode === 'online' ? 'HTTPS meeting link' : 'Meeting place'} type={mode === 'online' ? 'url' : 'text'} required maxLength={250} value={place} onChange={e => setPlace(e.target.value)}/>
    <Field id="event-capacity" label="Attendee limit" type="number" required min={1} max={12} value={capacity} onChange={e => setCapacity(e.target.value)}/>
    <Action type="submit" disabled={social.busy}>Save event</Action>
  </form></Dialog>
}

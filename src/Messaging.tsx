import { ArrowLeft, ArrowRight, BellOff, BookOpen, CalendarDays, Check, CheckCheck, Flag, ImagePlus, LockKeyhole, MessageCircle, MoreHorizontal, Plus, Search, Send, Shield, Users, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Book } from './catalog'
import type { Person } from './communityState'
import { Portrait, SocialImage } from './CommunityPosts'
import { dateText, listingPath } from './listingDetails'
import { imageService } from './listingServices'
import { Action, ActionLink } from './publicUi'
import { Badge, Dialog, Empty, ErrorState, fieldClass, IconButton } from './ui'
import { description, sectionHeading } from './ReaderDashboard'
import { rentalUrl } from './readerData'
import { labels, type Rental } from './rentalLifecycle'
import { blockedBetween, chatHref, chatMessages, getSettings, showsPresence, showsReceipt, unreadChat, type Attachment, type ChatCommand, type MemberLookup, type RealtimeState, type Thread } from './realtime'

type Choice = { type: 'reader' | 'rental' | 'club'; id: string; name: string; detail?: string }
type MessagingProps = {
  state: RealtimeState; actor: string; email: string; people: Person[]; threads: Thread[]; books: Book[]; selected: string | null; members: MemberLookup;
  choices: Choice[]; start: (type: Choice['type'], id: string) => Promise<string | undefined>;
  status: 'online' | 'offline' | 'connecting'; loaded: (id: string) => boolean; more: (id: string) => boolean; loadMore: (id: string) => void;
  typing: (id: string, active: boolean) => void; invitations: { id: string; name: string }[];
  memberAction: (id: string, action: 'invite' | 'accept' | 'leave', target?: string) => Promise<void>;
  newGroup: (name: string) => Promise<string | undefined>;
  send: (command: ChatCommand) => string | undefined; getRental: (thread: Thread) => Rental | undefined;
}
const time = (value: string) => new Date(value).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
const day = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const shortStamp = (value: string) => day(value) === day(new Date().toISOString()) ? time(value) : new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
const threadStyle = 'min-w-0 rounded-lg border border-rule bg-[#fffdf8]'
const nameOf = (p: MessagingProps, id: string, thread?: Thread) => p.people.find(person => person.id === id)?.name ?? thread?.names?.[id] ?? 'BookMate reader'
const peerOf = (t: Thread, actor: string) => t.peers.find(id => id !== actor) ?? ''
const subject = (p: MessagingProps, t: Thread) => t.kind === 'club' ? t.name : nameOf(p, peerOf(t, p.actor), t)

function StartConversation({ p, close }: { p: MessagingProps; close: () => void }) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState<Choice['type']>('rental')
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const filtered = p.choices.filter(item => item.type === type && `${item.name} ${item.detail ?? ''}`.toLowerCase().includes(query.toLowerCase().trim()))
  return <Dialog title="Start a conversation" onClose={close}><div className="space-y-3">
    <p className={description}>Choose a rental or a reader, or start a private group.</p>
    <div className="flex flex-wrap gap-1" aria-label="Conversation type">{([['rental', 'Rentals'], ['reader', 'Readers'], ['club', 'Groups']] as const).map(([id, text]) => <Action key={id} variant={id === type ? 'primary' : 'secondary'} aria-pressed={id === type} onClick={() => { setType(id); setError('') }}>{text}</Action>)}</div>
    <input className={fieldClass} type="search" aria-label="Search conversation contacts" placeholder="Find a rental, reader, or club" value={query} onChange={e => setQuery(e.target.value)}/>
    {error && <ErrorState message={error}/>}
    {type === 'club' && <form className="flex gap-2" onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      setBusy(true)
      try { const issue = await p.newGroup(name); if (issue) setError(issue); else close() }
      finally { setBusy(false) }
    }}><input className={fieldClass} maxLength={80} required placeholder="Private group name" aria-label="Group name" value={name} onChange={e => setName(e.target.value)}/><Action type="submit" disabled={busy}>Create group</Action></form>}
    {type === 'club' && <Action variant="quiet" onClick={async () => { try { await navigator.clipboard.writeText(p.actor); setError(''); } catch { setError(`Your reader ID is ${p.actor}.`) } }}>Copy my reader ID for invitations</Action>}
    {type === 'reader' && <form className="flex gap-2" onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      setBusy(true)
      try { const issue = await p.start('reader', query.trim()); if (issue) setError(issue); else close() }
      finally { setBusy(false) }
    }}><Action type="submit" variant="quiet" disabled={busy || !/^[\w-]{16,80}$/.test(query.trim())}>Open by reader ID</Action></form>}
    {filtered.length ? <ul className="divide-y divide-rule">{filtered.map(item => <li key={`${item.type}:${item.id}`}><button type="button" className="flex min-h-13 w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left hover:bg-mosswash" disabled={busy} onClick={async () => {
      setBusy(true)
      try { const issue = await p.start(item.type, item.id); if (issue) setError(issue); else close() }
      finally { setBusy(false) }
    }}><span className="min-w-0 [overflow-wrap:anywhere]"><strong className="block text-sm text-forest">{item.name}</strong><span className={description}>{item.detail}</span></span><ArrowRight size={17} className="shrink-0 text-forest"/></button></li>)}</ul> : <p className={description}>No matches in this section.</p>}
  </div></Dialog>
}
function RentalCard({ rental, email }: { rental: Rental; email: string }) {
  return <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#dfd2b6] bg-[#f7efdc] p-3 text-forest">
    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#eedcb5]"><CalendarDays size={19}/></span>
    <div className="min-w-0 flex-1 basis-35 text-sm"><p className="font-bold [overflow-wrap:anywhere]">{rental.book.title}</p><p className={description}>Rental · Return {dateText(rental.quote.end)}</p></div>
    <Badge>{labels[rental.status]}</Badge><ActionLink href={rentalUrl(rental, email)}>View rental <ArrowRight size={15}/></ActionLink>
  </div>
}
function ChatRoom({ p, thread, open }: { p: MessagingProps; thread: Thread; open: boolean }) {
  const [draft, setDraft] = useState('')
  const [invitee, setInvitee] = useState('')
  const [book, setBook] = useState('')
  const [photo, setPhoto] = useState<Attachment | undefined>()
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState<'options' | 'report' | 'listing' | 'image' | null>(null)
  const [imagePreview, setPreview] = useState<Attachment | undefined>()
  const [target, setTarget] = useState('')
  const [reason, setReason] = useState('')
  const feed = useRef<HTMLDivElement>(null)
  const lastCount = useRef(0)
  const pRef = useRef(p)
  pRef.current = p
  const preferences = getSettings(p.state, p.actor)
  const messages = chatMessages(p.state, thread, p.actor)
  const peer = peerOf(thread, p.actor)
  const contacts = (thread.clubId ? p.members(thread.clubId) : thread.peers).filter(id => id !== p.actor)
  const selectedTarget = contacts.includes(target) ? target : contacts[0] ?? ''
  const blocked = thread.kind === 'direct' && blockedBetween(p.state, p.actor, peer)
  const muted = preferences.muted.includes(thread.id)
  const rental = p.getRental(thread)
  const typer = p.state.typing[thread.id]
  const online = contacts.filter(id => showsPresence(p.state, id, p.actor) && p.state.presence[id]).length
  const activeUnread = unreadChat(p.state, thread, p.actor)
  const pendingAlerts = (p.state.alerts[p.actor] ?? []).some(n => n.thread === thread.id && !preferences.read.includes(n.id))
  useEffect(() => {
    if (!open || !activeUnread && !pendingAlerts) return
    const read = () => { if (!document.hidden) pRef.current.send({ action: 'thread.read', thread: thread.id }) }
    read()
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [activeUnread, open, pendingAlerts, thread.id])
  useEffect(() => {
    if (feed.current && open && messages.length !== lastCount.current) feed.current.scrollTop = feed.current.scrollHeight
    lastCount.current = messages.length
  }, [messages.length, open])
  const composerBook = p.books.find(b => b.id === book)
  const contextBook = p.books.find(b => b.id === thread.bookId)
  const send = () => {
    const issue = p.send({ action: 'message.send', thread: thread.id, text: draft, image: photo, bookId: book || undefined })
    setError(issue ?? '')
    if (!issue) { p.typing(thread.id, false); setDraft(''); setPhoto(undefined); setBook(''); setNotice('') }
  }
  return <section aria-label={`Conversation with ${subject(p, thread)}`} className="flex min-w-0 flex-col bg-[#fcfaf5]">
    <header className="flex min-h-19 flex-wrap items-center gap-2 border-b border-rule bg-[#fffdf8] px-3 py-2 sm:px-4">
      <ActionLink href="#/account/messages" className="px-1 min-[1100px]:hidden" aria-label="Back to conversations"><ArrowLeft size={19}/></ActionLink>
      {thread.kind === 'club' ? <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-mosswash text-forest"><Users size={19}/></span> : <Portrait person={p.people.find(item => item.id === peer) ?? { id: peer, name: nameOf(p, peer, thread), campus: '', bio: '', interests: [], tint: '#e8dcc9' }}/>}
      <div className="min-w-0 flex-1"><h2 className="font-editorial text-xl leading-tight font-semibold text-forest [overflow-wrap:anywhere]">{subject(p, thread)}</h2><p className={`flex flex-wrap items-center gap-1.5 ${description}`}><span aria-hidden="true" className={`size-2 rounded-full ${online ? 'bg-[#44784f]' : 'bg-[#846c45]'}`}/>{thread.kind === 'club' ? `${contacts.length + 1} members · ${online} online` : blocked ? 'Messaging blocked' : !showsPresence(p.state, peer, p.actor) ? 'Presence hidden' : online ? 'Online' : 'Offline'}{muted && <><BellOff size={14}/> Muted</>}</p></div>
      <IconButton label="Conversation options" aria-haspopup="dialog" onClick={() => { setError(''); setDialog('options') }}><MoreHorizontal size={23}/></IconButton>
    </header>
    <div className="border-b border-rule px-3 py-2 sm:px-4">{rental ? <RentalCard rental={rental} email={p.email}/> : contextBook ? <ActionLink href={`#${listingPath(contextBook)}`}><BookOpen size={16}/> {contextBook.title} <ArrowRight size={15}/></ActionLink> : <p className={description}>{thread.kind === 'club' ? 'Members-only reading club chat' : 'Private BookMate conversation'}</p>}</div>
    <div ref={feed} tabIndex={0} role="log" aria-label="Messages" className="h-[clamp(13rem,43dvh,31rem)] space-y-3 overflow-y-auto px-3 py-4 focus-visible:-outline-offset-2 sm:px-5">
      {p.more(thread.id) && <Action variant="quiet" onClick={() => p.loadMore(thread.id)}>Load earlier messages</Action>}
      {!messages.length && !p.loaded(thread.id) && <p className={description} role="status">Loading messages…</p>}
      {!messages.length && p.loaded(thread.id) && <div className="grid h-full place-items-center text-center"><div><MessageCircle size={22} className="mx-auto mb-2 text-forest"/><p className="text-sm font-semibold text-forest">Start the conversation</p><p className={description}>Keep handovers and reading plans in BookMate.</p></div></div>}
      {messages.map((m, index) => {
        const self = m.from === p.actor
        const attached = p.books.find(b => b.id === m.bookId)
        const read = m.readBy.some(id => id !== p.actor && showsReceipt(p.state, id, p.actor))
        return <div key={m.id} className="space-y-1.5">
          {(index === 0 || day(messages[index - 1].at) !== day(m.at)) && <p className="pb-2 text-center text-sm text-muted">{day(m.at)}</p>}
          <div className={`flex ${self ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[92%] min-w-0 rounded-xl border px-3 py-2.5 sm:max-w-[79%] ${self ? 'rounded-br-sm border-forest/20 bg-[#e5eee3]' : 'rounded-bl-sm border-rule bg-white'}`}>
            {!self && thread.kind === 'club' && <p className="mb-1 text-sm font-semibold text-forest">{nameOf(p, m.from, thread)}</p>}
            {m.text && <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink [overflow-wrap:anywhere]">{m.text}</p>}
            {m.image && <button type="button" aria-label={`Preview ${m.image.name}`} className="mt-1 block w-48 max-w-full min-w-0 rounded-md text-left" onClick={() => { setPreview(m.image); setDialog('image') }}><SocialImage src={m.image.src} alt={m.image.name} className="h-28 rounded-md"/><span className={`block [overflow-wrap:anywhere] ${description}`}>{m.image.name}</span></button>}
            {m.bookId && (attached ? <ActionLink href={`#${listingPath(attached)}`} className="mt-1 rounded bg-paper px-2 text-left [overflow-wrap:anywhere]"><BookOpen size={16} className="shrink-0"/>{attached.title} <ArrowRight size={14} className="shrink-0"/></ActionLink> : <p className={`mt-1 ${description}`}>This listing is no longer available.</p>)}
            <div className="mt-1 flex flex-wrap justify-end gap-1.5 text-sm font-medium text-muted"><time dateTime={m.at}>{time(m.at)}</time>{self && <span className="flex items-center gap-0.5">{m.delivered ? <CheckCheck size={14}/> : <Check size={14}/>} {m.pending ? 'Pending' : read ? 'Read' : m.delivered ? 'Delivered' : 'Sent'}</span>}</div>
          </div></div>
        </div>
      })}
    </div>
    <div className="border-t border-rule bg-[#fffdf8] px-3 py-3 sm:px-4">
      {typer && showsPresence(p.state, typer, p.actor) && <p role="status" className={`mb-2 ${description}`}><span className="mr-1 inline-block rounded-full bg-mosswash px-2 text-forest" aria-hidden="true">•••</span> {nameOf(p, typer, thread)} is typing</p>}
      {notice && <p role="status" className={`mb-2 ${description}`}>{notice}</p>}
      {error && !dialog && <div className="mb-2"><ErrorState message={error}/></div>}
      {blocked ? <p className={description}>New private messages are blocked. Use conversation options to manage your settings.</p> : <form onSubmit={e => { e.preventDefault(); send() }} className="space-y-2">
        {(photo || composerBook) && <div className="flex flex-wrap gap-2">{photo && <div className="flex min-w-0 items-center gap-2 rounded-lg border border-rule p-1"><SocialImage key={photo.src} src={photo.src} alt={photo.name} className="size-12 shrink-0 rounded-md"/><span className={`${description} min-w-0 [overflow-wrap:anywhere]`}>{photo.name}</span><IconButton label="Remove image attachment" onClick={() => setPhoto(undefined)}><X size={16}/></IconButton></div>}{composerBook && <div className="flex min-w-0 items-center gap-2 rounded-lg border border-rule px-2"><BookOpen size={17} className="shrink-0 text-forest"/><span className={`${description} [overflow-wrap:anywhere]`}>{composerBook.title}</span><IconButton label="Remove book reference" onClick={() => setBook('')}><X size={16}/></IconButton></div>}</div>}
        <textarea aria-label="Message" className={`${fieldClass} block resize-y py-2.5`} rows={2} maxLength={1500} placeholder="Write a message…" value={draft} onChange={e => { setDraft(e.target.value); p.typing(thread.id, Boolean(e.target.value.trim())) }} onBlur={() => p.typing(thread.id, false)} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !uploading && (draft.trim() || photo || book)) { e.preventDefault(); send() } }}/>
        <div className="flex flex-wrap items-center justify-between gap-1"><div className="flex gap-0.5">
          <label className="relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-forest hover:bg-mosswash focus-within:ring-2 focus-within:ring-forest" title="Attach image"><ImagePlus size={20}/><input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Attach image" disabled={uploading} className="absolute inset-0 size-full cursor-pointer opacity-0" onChange={async e => {
            const file = e.target.files?.[0]; e.target.value = ''; if (!file) return
            setUploading(true); setError('')
            try { const result = await imageService.upload(file); setPhoto({ src: result.src, name: result.name }) } catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not prepare this image.') } finally { setUploading(false) }
          }}/></label>
          <IconButton label="Attach a book listing" onClick={() => setDialog('listing')}><BookOpen size={20}/></IconButton>
        </div><p className={`max-w-65 flex-1 ${description}`} aria-live="polite">{uploading ? 'Preparing image…' : 'No phone number needed.'}</p><Action type="submit" disabled={uploading || !(draft.trim() || photo || book)}><Send size={16}/> Send</Action></div>
      </form>}
    </div>
    {dialog === 'listing' && <Dialog title="Attach a marketplace listing" onClose={() => setDialog(null)}><div className="space-y-3"><label className="block text-sm font-semibold text-forest">Book copy<select className={`${fieldClass} mt-1`} value={book} onChange={e => setBook(e.target.value)}><option value="">No listing attached</option>{p.books.filter(b => !b.paused).map(b => <option value={b.id} key={b.id}>{b.title} · {b.city}</option>)}</select></label><Action onClick={() => setDialog(null)}>Done</Action></div></Dialog>}
    {dialog === 'image' && imagePreview && <Dialog title="Image attachment" onClose={() => setDialog(null)}><SocialImage src={imagePreview.src} alt={imagePreview.name} className="h-[min(50dvh,26rem)] rounded-lg"/><p className={`mt-2 [overflow-wrap:anywhere] ${description}`}>{imagePreview.name}</p></Dialog>}
    {(dialog === 'options' || dialog === 'report') && <Dialog title={dialog === 'options' ? 'Conversation options' : 'Report a reader'} onClose={() => setDialog(null)}>
      <div className="space-y-3">
        {error && <ErrorState message={error}/>}
        {dialog === 'options' && <>{thread.kind === 'club' && (thread.owner === p.actor ? <form className="flex gap-2" onSubmit={async event => { event.preventDefault(); try { await p.memberAction(thread.id, 'invite', invitee.trim()); setInvitee(''); setNotice('Invitation sent.'); setDialog(null) } catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not invite that reader.') } }}><input aria-label="Reader ID to invite" placeholder="Reader ID" className={fieldClass} required value={invitee} onChange={e => setInvitee(e.target.value)}/><Action type="submit">Invite</Action></form> : <Action variant="secondary" onClick={async () => { try { await p.memberAction(thread.id, 'leave'); window.location.hash = '/account/messages' } catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not leave this group.') } }}>Leave group</Action>)}<Action variant="secondary" onClick={() => { p.send({ action: 'thread.mute', thread: thread.id }); setNotice(muted ? 'Conversation unmuted.' : 'Conversation muted. New messages won’t appear in Notifications.'); setDialog(null) }}><BellOff size={17}/> {muted ? 'Unmute conversation' : 'Mute conversation'}</Action><p className={description}>Muting silences this thread in Notifications; unread messages are still visible in the inbox.</p></>}
        {contacts.length > 1 && <label className="block text-sm font-semibold text-forest">Reader<select className={`${fieldClass} mt-1`} value={selectedTarget} onChange={e => setTarget(e.target.value)}>{contacts.map(id => <option value={id} key={id}>{nameOf(p, id, thread)}</option>)}</select></label>}
        {selectedTarget && (dialog === 'report' ? <form className="space-y-3" onSubmit={e => {
          e.preventDefault()
          const issue = p.send({ action: 'reader.report', thread: thread.id, target: selectedTarget, reason })
          if (issue) setError(issue)
          else { setDialog(null); setNotice('Report queued for demo moderation. No external report was sent.'); setReason('') }
        }}><p className={description}>Reporting {nameOf(p, selectedTarget, thread)}. Don’t include phone numbers or other personal information.</p><label className="block text-sm font-semibold text-forest">What happened?<textarea ref={node => { if (node && document.activeElement === document.body) node.focus() }} className={`${fieldClass} mt-1 py-2`} rows={3} minLength={8} maxLength={600} required value={reason} onChange={e => setReason(e.target.value)}/></label><Action type="submit">Submit report</Action></form> :
          <><div className="flex flex-wrap gap-2"><Action variant="secondary" onClick={() => { p.send({ action: 'reader.block', target: selectedTarget }); setNotice(preferences.blocked.includes(selectedTarget) ? 'Reader unblocked.' : 'Reader blocked.'); setDialog(null) }}><LockKeyhole size={17}/> {preferences.blocked.includes(selectedTarget) ? 'Unblock' : 'Block'} {nameOf(p, selectedTarget, thread)}</Action><Action variant="quiet" onClick={() => { setError(''); setDialog('report') }}><Flag size={17}/> Report reader</Action></div><p className={description}>Blocking stops private messages in either direction and hides that reader’s messages in shared groups.</p></>)}
      </div>
    </Dialog>}
  </section>
}

export default function Messaging(p: MessagingProps) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [starting, setStarting] = useState(false)
  const [inviteError, setInviteError] = useState('')
  const list = [...p.threads].sort((a, b) => (b.messages.at(-1)?.at ?? b.at).localeCompare(a.messages.at(-1)?.at ?? a.at))
  const selected = list.find(t => t.id === p.selected)
  const active = selected ?? (p.selected ? undefined : list[0])
  const term = query.trim().toLowerCase()
  const filtered = list.filter(t => (filter === 'All' || (filter === 'Unread' ? unreadChat(p.state, t, p.actor) > 0 : t.kind === 'club')) && (!term || `${subject(p, t)} ${t.name}`.toLowerCase().includes(term) || chatMessages(p.state, t, p.actor).some(m => m.text.toLowerCase().includes(term))))
  return <div className="mt-4 space-y-3">
    <div className="flex flex-wrap items-center gap-2 text-sm text-forest"><span className="inline-flex items-center gap-1.5 rounded-full bg-mosswash px-2.5 py-1.5 font-semibold"><Shield size={15}/> Private conversations</span><p className={description} role="status">{p.status === 'online' ? 'Live connection' : p.status === 'connecting' ? 'Connecting…' : 'Live connection offline. Saved messages can still sync.'}</p></div>
    <div className="grid min-w-0 overflow-hidden rounded-xl border border-rule bg-[#fffdf8] min-[1100px]:grid-cols-[minmax(14.5rem,.72fr)_minmax(0,1.45fr)]">
      <aside className={`min-w-0 border-rule px-3 py-3 min-[1100px]:border-r ${p.selected ? 'hidden min-[1100px]:block' : ''}`} aria-label="Conversation sidebar">
        <div className="mb-3 flex items-center justify-between gap-2"><div className="min-w-0"><h2 className={sectionHeading}>Conversations</h2><p className={description}>{list.reduce((sum, t) => sum + unreadChat(p.state, t, p.actor), 0)} unread messages</p></div><IconButton label="Start conversation" title="Start conversation" className="bg-forest text-white hover:bg-[#275448]" onClick={() => setStarting(true)}><Plus size={21}/></IconButton></div>
        <div className="relative"><Search size={17} className="pointer-events-none absolute top-3.5 left-2.5 text-forest"/><input type="search" className={`${fieldClass} pl-8`} placeholder="Search conversations" aria-label="Search conversations" value={query} onChange={e => setQuery(e.target.value)}/></div>
        <div className="my-2 flex flex-wrap gap-0.5" aria-label="Conversation filters">{['All', 'Unread', 'Groups'].map(item => <Action className="px-2.5" key={item} variant={filter === item ? 'primary' : 'quiet'} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</Action>)}</div>
        <ul className="space-y-1">{filtered.map(t => {
          const latest = chatMessages(p.state, t, p.actor).at(-1)
          const count = unreadChat(p.state, t, p.actor)
          const person = p.people.find(item => item.id === peerOf(t, p.actor))
          return <li key={t.id}><a href={chatHref(t.id)} aria-current={t.id === p.selected ? 'page' : undefined} className={`flex min-h-17 min-w-0 items-center gap-2 rounded-lg border px-2 py-2 ${t.id === active?.id ? 'border-forest/20 bg-mosswash' : 'border-transparent hover:bg-paper'}`}>
            {t.kind === 'club' ? <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#ece0c6] text-forest"><Users size={18}/></span> : <Portrait person={person ?? { id: t.id, name: subject(p, t), bio: '', campus: '', interests: [], tint: '#ece0ce' }}/>}
            <span className="min-w-0 flex-1"><strong className="block truncate text-sm text-forest">{subject(p, t)}</strong><span className="block truncate text-sm text-muted">{latest?.text || (latest?.image ? 'Image attachment' : latest?.bookId ? 'Book reference' : t.kind === 'club' ? 'Reading club chat' : t.name)}</span></span>
            <span className="flex shrink-0 flex-col items-end gap-0.5">{latest && <time dateTime={latest.at} className="text-sm text-muted">{shortStamp(latest.at)}</time>}<span className="flex items-center gap-1">{getSettings(p.state, p.actor).muted.includes(t.id) && <BellOff size={15} className="text-forest" aria-label="Muted"/>}{count > 0 && <span className="grid min-h-6 min-w-6 place-items-center rounded-full bg-forest px-1 text-xs font-bold text-white" aria-label={`${count} unread`}>{count}</span>}</span></span>
          </a></li>
        })}</ul>
        {!filtered.length && <p className={`py-3 ${description}`}>No conversations match. Try another search or start a chat.</p>}
      </aside>
      <div className={`min-w-0 ${!p.selected ? 'hidden min-[1100px]:block' : ''}`}>
        {active ? <ChatRoom key={active.id} p={p} thread={active} open={Boolean(selected)}/> : <div className="p-3"><Empty title={p.selected ? 'Conversation unavailable' : 'Your reading conversations start here'}><p>{p.selected ? 'Check that you are a participant or a current member of the club.' : 'Coordinate a rental or talk about your club’s next read.'}</p>{p.selected ? <ActionLink href="#/account/messages"><ArrowLeft size={16}/> Back to conversations</ActionLink> : <Action onClick={() => setStarting(true)}><Plus size={16}/> Start a conversation</Action>}</Empty></div>}
      </div>
    </div>
    {inviteError && <ErrorState message={inviteError}/>}
    {p.invitations.length > 0 && <section className={`${threadStyle} space-y-2 p-3`} aria-label="Group invitations">{p.invitations.map(invite => <div className="flex flex-wrap items-center gap-2" key={invite.id}><span className={description}>{invite.name}</span><Action variant="secondary" onClick={async () => { try { await p.memberAction(invite.id, 'accept'); window.location.hash = `/account/messages?chat=${invite.id}` } catch (error) { setInviteError(error instanceof Error ? error.message : 'Could not join this group.') } }}>Accept invitation</Action><Action variant="quiet" onClick={() => void p.memberAction(invite.id, 'leave').catch(error => setInviteError(String(error)))}>Decline</Action></div>)}</section>}
    {starting && <StartConversation p={p} close={() => setStarting(false)}/>}
  </div>
}

export function ChatReports({ state, send }: { state: RealtimeState; send: (command: ChatCommand) => string | undefined }) {
  if (!state.reports.length) return null
  return <section className={`${threadStyle} mt-4 space-y-2 p-4`}><h2 className={sectionHeading}>Reader reports from Messages</h2><p className={description}>Reports include the submitted reason. Private messages stay private.</p>{state.reports.map(report => <article className="border-t border-rule pt-2" key={report.id}><p className="text-sm font-semibold text-forest">{report.targetName} · {report.reviewed ? 'Reviewed' : 'Open'}</p><p className={`${description} [overflow-wrap:anywhere]`}>{report.reason}</p>{!report.reviewed && <Action variant="quiet" onClick={() => send({ action: 'report.review', id: report.id })}>Mark reviewed</Action>}</article>)}</section>
}

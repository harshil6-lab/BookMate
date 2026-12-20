import type { useCommunity } from './community/useCommunity'
import { Trash2, ArrowRight, BookOpen, Bookmark, Flag, Heart, ImagePlus, MessageCircle, Pencil, Share2 } from 'lucide-react'
import { ModerationAdvice } from './ai/Advice'
import { useState } from 'react'
import type { Book } from './catalog'
import { inr } from './catalog'
import { listingPath } from './listingDetails'
import { imageService } from './listingServices'
import { Action, ActionLink, Field, routeHref, withNext } from './publicUi'
import { Badge, Dialog, ErrorState, fieldClass, IconButton } from './ui'
import { communityPath, matchingCopies, type Intent, type Person, type Post } from './communityState'

export const paperCard = 'min-w-0 rounded-xl border border-rule bg-[#fffdf8]'
export const secondary = 'text-sm leading-relaxed text-muted'
export const editorial = 'font-editorial text-2xl leading-tight font-semibold text-forest'
export const showPath = (section = '', id?: string) => routeHref(communityPath(section, id))
export type SocialProps = ReturnType<typeof useCommunity> & { viewer: string; staff: boolean; books: Book[]; available: (book: Book) => boolean; send: (action: Intent) => Promise<boolean>; location: string; openChat: (type: 'club' | 'reader', id: string) => void }
export const uid = () => crypto.randomUUID()
export const stamp = () => new Date().toISOString()
export function SocialImage({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  return <div className={`relative overflow-hidden bg-mosswash ${className}`}>{failed || !src ? <div className="absolute inset-0 grid place-items-center text-forest" role="img" aria-label={`${alt} · image unavailable`}><BookOpen size={30}/></div> : <img src={src} alt={alt} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" onError={() => setFailed(true)}/>}</div>
}
export function Portrait({ person, large = false }: { person?: Person; large?: boolean }) {
  const [failed, setFailed] = useState(false)
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center overflow-hidden rounded-full border border-forest/10 font-editorial font-bold text-forest ${large ? 'size-17 text-2xl' : 'size-10 text-sm'}`} style={{ backgroundColor: person?.tint ?? '#ebe4d6' }}>
    {person?.photo && !failed ? <img alt="" loading="lazy" decoding="async" className="size-full object-cover" src={person.photo} onError={() => setFailed(true)}/> : person?.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('') ?? 'BL'}
  </span>
}
export function SignInAction({ location, children = 'Sign in to participate' }: { location: string; children?: string }) {
  return <ActionLink variant="secondary" href={withNext('/signin', location)}>{children} <ArrowRight size={15}/></ActionLink>
}
export function ImageField({ label, image, onValue }: { label: string; image: string; onValue: (src: string) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <div className="space-y-2" aria-busy={busy}>
    {image && <SocialImage key={image} src={image} alt="Selected image preview" className="h-28 rounded-lg"/>}
    <div className="flex flex-wrap items-center gap-2"><label className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-rule px-3 text-sm font-semibold text-forest focus-within:ring-2 focus-within:ring-forest"><ImagePlus size={17}/>{busy ? 'Preparing image…' : image ? 'Replace image' : label}
      <input aria-label={image ? 'Replace image' : label} className="absolute inset-0 w-full cursor-pointer opacity-0" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={async e => {
        const file = e.target.files?.[0]; e.target.value = ''
        if (!file) return
        setBusy(true); setError('')
        try { const preview = await imageService.upload(file); onValue(preview.src) } catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not prepare the image.') } finally { setBusy(false) }
      }}/></label>{image && <Action variant="quiet" onClick={() => onValue('')}>Remove image</Action>}</div>
    {error && <p role="alert" className="text-sm text-[#713929]">{error}</p>}
  </div>
}
export function PostComposer({ social, close, post, club, book, requestMode, onPosted }: { social: SocialProps; close: () => void; post?: Post; club?: string; book?: Book; requestMode?: boolean; onPosted: (id: string) => void }) {
  const [text, setText] = useState(post?.text ?? '')
  const [bookId, setBook] = useState(post?.bookId ?? book?.id ?? '')
  const [image, setImage] = useState(post?.image ?? '')
  const [title, setTitle] = useState(post?.request?.title ?? '')
  const [author, setAuthor] = useState(post?.request?.author ?? '')
  const [error, setError] = useState('')
  const request = requestMode || Boolean(post?.request)
  const matching = request ? matchingCopies(social.books, title, author).find(social.available) : undefined
  return <Dialog title={post ? 'Edit post' : request ? 'Request a book' : 'Start a conversation'} onClose={close}>
    <form className="space-y-3" onSubmit={async e => {
      e.preventDefault()
      if (!text.trim() || (request && !title.trim())) { setError('Add a message and any required book details.'); return }
      if (matching && (!post?.request || title !== post.request.title || author !== post.request.author)) { setError('An available marketplace copy already matches this request.'); return }
      const selected = social.books.find(b => b.id === bookId)
      const fields = { text: text.trim(), bookId: request ? undefined : selected?.id, workId: request ? undefined : selected?.workId ?? (post?.bookId === bookId ? post?.workId : undefined) ?? book?.workId, image: image || undefined, request: request ? { title: title.trim(), author: author.trim(), resolved: post?.request?.resolved } : undefined }
      const id = post?.id ?? uid()
      const success = await social.send(post ? { kind: 'edit', id, fields } : { kind: 'post', post: { ...fields, id, author: social.viewer, at: stamp(), club, comments: [], likes: [] } })
      if (success) { close(); onPosted(id) } else setError('This post could not be saved. Check your membership or sign-in.')
    }}>
      {error && <ErrorState message={error}/>}
      {request && <><p className={secondary}>Ask other readers about a title you can’t currently borrow. Don’t include personal contact details.</p><Field id="request-title" label="Book title" value={title} required maxLength={120} onChange={e => { setTitle(e.target.value); setError('') }}/><Field id="request-author" label="Author (optional)" value={author} maxLength={100} onChange={e => { setAuthor(e.target.value); setError('') }}/>
        {matching && <ActionLink href={routeHref(listingPath(matching))}>Available copy: {matching.title} <ArrowRight size={15}/></ActionLink>}</>}
      <label className="block text-sm font-semibold text-forest">{request ? 'What are you looking for?' : 'Your post'}<textarea className={`${fieldClass} mt-1 py-2`} rows={4} required maxLength={1500} value={text} onChange={e => setText(e.target.value)} placeholder={request ? 'Where and when would you like to borrow it?' : 'Share a passage, question, or recommendation…'}/></label>
      {!request && <label className="block text-sm font-semibold text-forest">Link a marketplace copy (optional)<select className={`${fieldClass} mt-1`} value={bookId} onChange={e => setBook(e.target.value)}><option value="">No book attached</option>{social.books.filter(b => !b.paused || b.id === bookId).map(b => <option key={b.id} value={b.id}>{b.title} · {b.city}</option>)}</select></label>}
      <ImageField label="Add an image" image={image} onValue={setImage}/>
      <ModerationAdvice subject={social.viewer} surface="community" text={text}/>
      <Action type="submit" disabled={social.busy}>{post ? 'Save changes' : request ? 'Publish book request' : 'Publish post'}</Action>
    </form>
  </Dialog>
}
function BookAttachment({ post, social }: { post: Post; social: SocialProps }) {
  const copy = social.books.find(b => b.id === post.bookId) ?? social.books.find(b => b.workId === post.workId && !b.paused)
  const match = post.request ? matchingCopies(social.books, post.request.title, post.request.author).find(social.available) : undefined
  const book = post.request ? match : copy
  if (!post.request && !book && !post.workId) return null
  return <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rule bg-[#f8f4e9] p-2.5">
    <span className="grid size-10 shrink-0 place-items-center rounded-md bg-forest text-paper"><BookOpen size={17}/></span>
    <div className="min-w-0 flex-1 basis-30"><p className="text-sm font-bold text-forest [overflow-wrap:anywhere]">{post.request?.title ?? book?.title ?? 'Book discussion'}</p><p className={secondary}>{post.request ? post.request.author || 'Author not specified' : book?.author ?? 'This listing is no longer available.'}</p></div>
    {book && <ActionLink href={routeHref(listingPath(book))} className="shrink-0 text-left">{post.request ? 'Matching copy' : book.paused ? 'Paused listing' : !social.available(book) ? 'View dates' : book.price ? `${inr.format(book.price)}/day` : 'Free to borrow'} <ArrowRight size={14}/></ActionLink>}
  </div>
}
export function PostCard({ post, social, full = false }: { post: Post; social: SocialProps; full?: boolean }) {
  const [expanded, setExpanded] = useState(full)
  const [reply, setReply] = useState('')
  const [editing, setEditing] = useState('')
  const [reportComment, setReportComment] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const [comment, setComment] = useState('')
  const [modal, setModal] = useState<'report' | 'share' | 'edit' | null>(null)
  const [reason, setReason] = useState('Off-topic')
  const [more, setMore] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const person = social.state.people.find(p => p.id === post.author)
  const club = social.state.clubs.find(c => c.id === post.club)
  const liked = post.likes.includes(social.viewer)
  const saved = (social.state.saves[social.viewer] ?? []).includes(post.id)
  const own = post.author === social.viewer
  const reported = social.state.reports.some(r => r.post === post.id && r.from === social.viewer && r.state === 'Open')
  const author = (id: string) => social.state.people.find(p => p.id === id)
  const to = new URL(showPath('post', post.id), window.location.href).href
  const signIn = () => { window.location.hash = withNext('/signin', social.location).slice(1) }
  const act = (kind: 'like' | 'save') => social.viewer ? social.send({ kind, id: post.id }) : signIn()
  const open = (kind: typeof modal) => { setError(''); setMore(''); setStatus(''); setModal(kind) }
  return <article className={`${paperCard} space-y-3 p-4 sm:p-5`}>
    <div className="flex flex-wrap items-start gap-2">
      <a href={showPath('reader', post.author)} aria-label={`View ${person?.name ?? 'reader'}`} className="grid size-11 shrink-0 place-items-center rounded-full"><Portrait key={person?.photo} person={person}/></a>
      <div className="min-w-0 flex-1"><a className="inline-flex min-h-6 items-center text-sm font-bold text-forest hover:underline" href={showPath('reader', post.author)}>{person?.name ?? 'BookMate reader'}</a><p className={`${secondary} [overflow-wrap:anywhere]`}>{person?.campus || 'BookMate community'} · <time dateTime={post.at}>{new Date(post.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</time>{post.edited && ' · edited'}</p></div>
      {post.request ? <Badge>{post.request.resolved ? 'Request closed' : 'Book request'}</Badge> : club ? <ActionLink href={showPath('club', club.id)} className="text-left">{club.name}</ActionLink> : <Badge>Reader notes</Badge>}
    </div>
    <p className="whitespace-pre-wrap text-sm leading-6 text-ink [overflow-wrap:anywhere] sm:text-[15px]">{post.text}</p>
    {post.image && <SocialImage key={post.image} src={post.image} alt={`Image attached to ${person?.name ?? 'a reader'}’s post`} className="h-48 rounded-lg sm:h-60"/>}
    <BookAttachment post={post} social={social}/>
    {post.workId && <ActionLink href={showPath('book', post.workId)}>Book discussion <ArrowRight size={14}/></ActionLink>}
    <div className="flex flex-wrap items-center gap-x-1 border-t border-rule pt-1 text-forest">
      <Action variant="quiet" className="px-2" aria-label={`${liked ? 'Unlike' : 'Like'} post, ${post.likeCount ?? post.likes.length} likes`} aria-pressed={liked} onClick={() => act('like')}><Heart size={17} fill={liked ? 'currentColor' : 'none'}/>{post.likeCount ?? post.likes.length}</Action>
      <Action variant="quiet" className="px-2" aria-expanded={expanded} aria-label={`${expanded ? 'Hide' : 'Show'} ${post.commentCount ?? post.comments.length} comments`} onClick={() => setExpanded(value => !value)}><MessageCircle size={17}/>{post.commentCount ?? post.comments.length}</Action>
      <IconButton label={saved ? 'Remove bookmark' : 'Bookmark post'} aria-pressed={saved} onClick={() => act('save')}><Bookmark size={17} fill={saved ? 'currentColor' : 'none'}/></IconButton>
      <IconButton label="Share post" onClick={() => open('share')}><Share2 size={17}/></IconButton>
      {own ? <><IconButton label="Edit post" onClick={() => open('edit')}><Pencil size={17}/></IconButton><IconButton label="Delete post" onClick={() => setDeleting('')}><Trash2 size={17}/></IconButton>{post.request && <Action variant="quiet" onClick={() => social.send({ kind: 'resolveRequest', id: post.id })}>{post.request.resolved ? 'Reopen request' : 'Close request'}</Action>}</> : <IconButton label={reported ? 'Report pending review' : 'Report post'} disabled={reported} onClick={() => { setReportComment(''); if (social.viewer) open('report'); else signIn() }}><Flag size={17}/></IconButton>}
    </div>
    {expanded && <div className="space-y-3 border-t border-rule pt-3">

      {post.comments.map(entry => <div key={entry.id} className={`rounded-lg bg-paper p-3 ${entry.parent ? 'ml-3 border-l border-rule sm:ml-6' : ''}`}>
        <ActionLink className="text-left" href={showPath('reader', entry.author)}>{author(entry.author)?.name ?? 'BookMate reader'}</ActionLink>
        <p className={`${secondary} whitespace-pre-wrap [overflow-wrap:anywhere]`}>{entry.text}{entry.edited && ' · edited'}</p>
        <div className="flex flex-wrap gap-1">
          {social.viewer && !entry.parent && <Action variant="quiet" aria-pressed={reply === entry.id} onClick={() => { setEditing(''); setReply(entry.id); setComment('') }}>Reply</Action>}
          {entry.author === social.viewer ? <><IconButton label="Edit comment" onClick={() => { setReply(''); setEditing(entry.id); setComment(entry.text) }}><Pencil size={15}/></IconButton><IconButton label="Delete comment" onClick={() => setDeleting(entry.id)}><Trash2 size={15}/></IconButton></> :
            <IconButton label="Report comment" onClick={() => { setReportComment(entry.id); open('report') }}><Flag size={15}/></IconButton>}
        </div>
      </div>)}
      {post.commentsCursor && <Action variant="secondary" onClick={() => void social.loadComments(post.id, post.commentsCursor!)}>Load more comments</Action>}
      {!post.comments.length && !post.commentsCursor && <p className={secondary}>No comments yet. Add a note to begin.</p>}
      {social.viewer ? <form className="space-y-2" onSubmit={async e => {
        e.preventDefault()
        const ok = editing ? await social.command({ kind: 'editComment', id: post.id, comment: editing, text: comment.trim() })
          : await social.send({ kind: 'comment', id: post.id, entry: { id: uid(), author: social.viewer, text: comment.trim(), parent: reply || undefined, at: stamp() } })
        if (ok) { setReply(''); setEditing(''); setComment('') }
      }}><label className="block text-sm font-semibold text-forest">{editing ? 'Edit comment' : reply ? 'Write a reply' : 'Add a comment'}<textarea className={`${fieldClass} mt-1 py-2`} rows={2} required maxLength={700} value={comment} onChange={e => setComment(e.target.value)}/></label>
        <ModerationAdvice subject={social.viewer} surface="community" text={comment}/>
        <Action type="submit" disabled={social.busy || !comment.trim()}>{editing ? 'Save comment' : reply ? 'Post reply' : 'Post comment'}</Action>
        {(editing || reply) && <Action variant="quiet" onClick={() => { setReply(''); setEditing(''); setComment('') }}>Cancel</Action>}
      </form> : <SignInAction location={social.location}/>}
    </div>}
    {deleting !== null && <Dialog title={deleting ? 'Delete comment' : 'Delete post'} onClose={() => setDeleting(null)}>
      <Action disabled={social.busy} onClick={async () => {
        if (await social.command(deleting ? { kind: 'deleteComment', id: post.id, comment: deleting } : { kind: 'delete', id: post.id })) setDeleting(null)
      }}>Delete</Action>
    </Dialog>}
    {status && !modal && <p className={secondary} role="status">{status}</p>}
    {modal === 'edit' && <PostComposer post={post} social={social} close={() => setModal(null)} onPosted={() => setStatus('Post updated.')}/>}
    {modal === 'share' && <Dialog title="Share this conversation" onClose={() => setModal(null)}><p className={`mb-3 ${secondary}`}>{club?.private ? 'This link opens for members of the private club.' : 'Copy the link to this discussion.'}</p><Field id={`share-${post.id}`} label="Post link" value={to} readOnly onFocus={e => e.currentTarget.select()}/><Action className="mt-3" onClick={async () => {
      try { await navigator.clipboard.writeText(to); setStatus('Link copied.') } catch { (document.getElementById(`share-${post.id}`) as HTMLInputElement | null)?.select(); setStatus('Select and copy the link above.') }
    }}>Copy link</Action>{status && <p role="status" className={`mt-2 ${secondary}`}>{status}</p>}</Dialog>}

    {modal === 'report' && <Dialog title={reportComment ? 'Report this comment' : 'Report this post'} onClose={() => setModal(null)}><form className="space-y-3" onSubmit={async e => {
      e.preventDefault()
      if (await social.command({ kind: 'report', id: post.id, comment: reportComment || undefined, reason: [reason, more.trim()].filter(Boolean).join(' · ') })) {
        setModal(null); setStatus('Report submitted for review.')
      } else setError('The report could not be submitted.')
    }}><p className={secondary}>A human moderator reviews reports.</p>{error && <ErrorState message={error}/>}
      <label className="block text-sm font-semibold text-forest">Reason<select className={`${fieldClass} mt-1`} value={reason} onChange={e => setReason(e.target.value)}>{['Off-topic', 'Spam', 'Harassment', 'Spoilers without warning', 'Other'].map(item => <option key={item}>{item}</option>)}</select></label>
      <Field id={`report-${post.id}`} label="Add context (optional)" value={more} maxLength={240} onChange={e => setMore(e.target.value)}/>
      <Action type="submit" disabled={social.busy}>Submit report</Action>
    </form></Dialog>}
  </article>
}

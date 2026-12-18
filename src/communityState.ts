import type { Book } from './catalog'
import { addDays, dateKey } from './listingDetails'

export type Person = { id: string; name: string; campus: string; bio: string; interests: string[]; tint: string; photo?: string }
export type Entry = { id: string; author: string; text: string; at: string; parent?: string }
export type Post = { id: string; author: string; text: string; at: string; edited?: boolean; club?: string; bookId?: string; workId?: string; image?: string; request?: { title: string; author: string; resolved?: boolean }; likes: string[]; comments: Entry[]; hidden?: boolean }
export type Club = { id: string; name: string; text: string; campus: string; cover: string; private: boolean; host: string; members: string[]; pending: string[]; bookId?: string; schedule: { day: string; title: string }[]; events: { day: string; title: string; place: string }[] }
export type Challenge = { id: string; title: string; text: string; goal: number; end: string; board: boolean; participants: Record<string, string[]> }
export type Report = { id: string; post: string; from: string; reason: string; state: 'Open' | 'Dismissed' | 'Hidden' | 'Restored' }
export type Community = { people: Person[]; posts: Post[]; clubs: Club[]; challenges: Challenge[]; reports: Report[]; follows: Record<string, string[]>; saves: Record<string, string[]> }
export const demoPerson = 'aanya'
export const communityPath = (section = '', id?: string) => `/community${section ? `/${section}` : ''}${id ? `/${encodeURIComponent(id)}` : ''}`
export const clubAccess = (club: Club, viewer?: string) => !club.private || Boolean(viewer && club.members.includes(viewer))
export function postVisible(s: Community, p: Post, viewer?: string) {
  return !p.hidden && (!p.club || s.clubs.some(club => club.id === p.club && clubAccess(club, viewer)))
}
export const titleKey = (s: string) => s.trim().toLocaleLowerCase().normalize('NFKC').replace(/[\p{P}\p{S}\s]+/gu, ' ').trim()
export const matchingCopies = (books: Book[], title: string, author = '') => books.filter(b => titleKey(b.title) === titleKey(title) && (!author.trim() || titleKey(b.author) === titleKey(author)))
const toggle = (ids: string[], id: string) => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]
const update = <T extends { id: string }>(items: T[], id: string, edit: (item: T) => T) => items.map(item => item.id === id ? edit(item) : item)
export type Intent =
  | { kind: 'profile'; person: Person }
  | { kind: 'follow' | 'like' | 'save' | 'resolveRequest' | 'membership' | 'enroll'; id: string }
  | { kind: 'post'; post: Post }
  | { kind: 'edit'; id: string; fields: Pick<Post, 'text' | 'image' | 'bookId' | 'workId' | 'request'> }
  | { kind: 'comment'; id: string; entry: Entry }
  | { kind: 'report'; report: Report }
  | { kind: 'moderate'; id: string; decision: 'Dismissed' | 'Hidden' | 'Restored' }
  | { kind: 'club'; club: Club }
  | { kind: 'approve'; id: string; person: string; yes: boolean }
  | { kind: 'challenge'; challenge: Challenge }
  | { kind: 'log'; id: string; title: string }

export function communityChange(s: Community, actor: string, action: Intent, today = dateKey(new Date())): Community {
  if (!actor) return s
  if (action.kind === 'profile') return action.person.id !== actor ? s : { ...s, people: s.people.some(person => person.id === actor) ? update(s.people, actor, () => action.person) : [...s.people, action.person] }
  if (!s.people.some(person => person.id === actor)) return s
  const post = 'id' in action ? s.posts.find(item => item.id === action.id) : undefined
  const club = 'id' in action ? s.clubs.find(item => item.id === action.id) : undefined
  const challenge = 'id' in action ? s.challenges.find(item => item.id === action.id) : undefined
  const visible = post && postVisible(s, post, actor)
  switch (action.kind) {
    case 'follow': return action.id === actor || !s.people.some(p => p.id === action.id) ? s : { ...s, follows: { ...s.follows, [actor]: toggle(s.follows[actor] ?? [], action.id) } }
    case 'like': return visible ? { ...s, posts: update(s.posts, action.id, p => ({ ...p, likes: toggle(p.likes, actor) })) } : s
    case 'save': return visible ? { ...s, saves: { ...s.saves, [actor]: toggle(s.saves[actor] ?? [], action.id) } } : s
    case 'post': return action.post.author === actor && action.post.text.trim() && (!action.post.club || s.clubs.some(c => c.id === action.post.club && c.members.includes(actor))) ? { ...s, posts: [action.post, ...s.posts] } : s
    case 'edit': return visible && post.author === actor && action.fields.text.trim() ? { ...s, posts: update(s.posts, action.id, p => ({ ...p, ...action.fields, edited: true })) } : s
    case 'resolveRequest': return visible && post.author === actor && post.request ? { ...s, posts: update(s.posts, post.id, p => ({ ...p, request: { ...p.request!, resolved: !p.request!.resolved } })) } : s
    case 'comment': return visible && action.entry.author === actor && action.entry.text.trim() && (!action.entry.parent || post.comments.some(c => c.id === action.entry.parent && !c.parent))
      ? { ...s, posts: update(s.posts, action.id, p => ({ ...p, comments: [...p.comments, action.entry] })) } : s
    case 'report': return action.report.from === actor && action.report.reason.trim() && s.posts.some(p => p.id === action.report.post && p.author !== actor && postVisible(s, p, actor)) && !s.reports.some(r => r.post === action.report.post && r.from === actor && r.state === 'Open') ? { ...s, reports: [action.report, ...s.reports] } : s
    case 'moderate': {
      const report = s.reports.find(r => r.id === action.id)
      if (actor !== demoPerson || !report || (action.decision === 'Restored' ? report.state !== 'Hidden' : report.state !== 'Open')) return s
      const reports = update(s.reports, action.id, r => ({ ...r, state: action.decision }))
      return { ...s, reports, posts: action.decision === 'Dismissed' ? s.posts : update(s.posts, report.post, p => ({ ...p, hidden: reports.some(r => r.post === p.id && r.state === 'Hidden') })) }
    }
    case 'membership': return club && club.host !== actor ? { ...s, clubs: update(s.clubs, club.id, c => c.private && !c.members.includes(actor) ? { ...c, pending: toggle(c.pending, actor) } : { ...c, members: toggle(c.members, actor) }) } : s
    case 'approve': return club && club.host === actor && club.pending.includes(action.person) ? { ...s, clubs: update(s.clubs, club.id, c => ({ ...c, pending: c.pending.filter(id => id !== action.person), members: action.yes ? [...new Set([...c.members, action.person])] : c.members })) } : s
    case 'club': return action.club.host === actor && action.club.name.trim() ? { ...s, clubs: [action.club, ...s.clubs] } : s
    case 'challenge': return action.challenge.title.trim() && action.challenge.text.trim() && Number.isInteger(action.challenge.goal) && action.challenge.goal > 0 && action.challenge.goal <= 100 && action.challenge.end >= today ? { ...s, challenges: [action.challenge, ...s.challenges] } : s
    case 'enroll': return challenge && challenge.end >= today && !challenge.participants[actor] ? { ...s, challenges: update(s.challenges, action.id, c => ({ ...c, participants: { ...c.participants, [actor]: [] } })) } : s
    case 'log': return challenge && challenge.end >= today && challenge.participants[actor] && titleKey(action.title) && !challenge.participants[actor].some(title => titleKey(title) === titleKey(action.title)) && challenge.participants[actor].length < challenge.goal
      ? { ...s, challenges: update(s.challenges, action.id, c => ({ ...c, participants: { ...c.participants, [actor]: [...c.participants[actor], action.title.trim()] } })) } : s
  }
}

export function seedCommunity(): Community {
  const today = dateKey(new Date())
  const date = (days: number) => addDays(today, days)
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()
  const people: Person[] = [
    { id: 'aanya', name: 'Aanya Sharma', campus: 'IISc Bengaluru', bio: 'Speculative fiction, well-worn paperbacks, and Sunday reading circles.', interests: ['Fiction', 'Literature'], tint: '#ecdfc7' },
    { id: 'mira', name: 'Mira Menon', campus: 'IISc Bengaluru', bio: 'I read essays slowly and keep a pencil in every book.', interests: ['Essays', 'Fiction'], tint: '#dbe5d9' },
    { id: 'arjun', name: 'Arjun Mehta', campus: 'IIT Bombay', bio: 'Engineer by day. A chapter of science fiction before bed.', interests: ['Science', 'Speculative fiction'], tint: '#e8dccd' },
    { id: 'kavya', name: 'Kavya Iyer', campus: 'University of Delhi', bio: 'Indian literature in translation and small libraries with good light.', interests: ['Literature', 'Translations'], tint: '#ebdfdf' },
    { id: 'dev', name: 'Dev Banerjee', campus: 'Christ University', bio: 'Art books, train reads, and marginalia worth keeping.', interests: ['Art', 'Non-fiction'], tint: '#dce6e6' },
  ]
  const clubs: Club[] = [
    { id: 'sunday', name: 'The Sunday Shelf', text: 'A slow-reading circle for good fiction, big questions, and the occasional second cup of tea.', campus: 'IISc Bengaluru', cover: '/images/community-reading.webp', private: false, host: 'mira', members: ['mira', 'aanya', 'kavya', 'dev'], pending: [], bookId: 'midnight', schedule: [{ day: date(3), title: 'Read through “The Only Way to Learn Is to Live”' }, { day: date(10), title: 'Finish the book and bring one question' }], events: [{ day: date(6), title: 'Sunday Shelf: open discussion', place: 'Campus library reading room · 4:00 pm' }] },
    { id: 'lines', name: 'Between the Lines', text: 'A close-reading group for Indian literature in translation. Bring a passage, not a presentation.', campus: 'University of Delhi', cover: '/images/reading-room.webp', private: true, host: 'aanya', members: ['aanya', 'kavya'], pending: ['dev'], bookId: 'malgudi', schedule: [{ day: date(4), title: 'Read the first four stories' }], events: [{ day: date(8), title: 'Stories and their settings', place: 'Members’ reading room · 5:30 pm' }] },
    { id: 'room', name: 'The Reading Room', text: 'Science writing and speculative fiction for curious readers across disciplines.', campus: 'IIT Bombay', cover: '/images/campus-circle.webp', private: false, host: 'arjun', members: ['arjun', 'dev'], pending: [], bookId: 'sapiens', schedule: [{ day: date(5), title: 'Read Part One: The Cognitive Revolution' }], events: [{ day: date(9), title: 'A conversation about shared myths', place: 'Central library terrace · 5:00 pm' }] },
    { id: 'margins', name: 'Notes in the Margins', text: 'A small, member-approved circle for art, essays, and attentive looking.', campus: '', cover: '/images/community-reading.webp', private: true, host: 'dev', members: ['dev', 'mira'], pending: [], bookId: 'ways', schedule: [{ day: date(8), title: 'Read the first illustrated essay' }], events: [{ day: date(12), title: 'Bring an image to discuss', place: 'Members’ online discussion · 7:00 pm' }] },
  ]
  const posts: Post[] = [
    { id: 'midnight-thought', author: 'mira', at: ago(2), text: 'I thought The Midnight Library would be about the lives Nora missed. Halfway through, it feels more like a book about how unfairly we narrate the life we already have. What was the first alternate life that made you pause? Keep it spoiler-light for our Sunday readers.', club: 'sunday', bookId: 'midnight-copy', workId: 'midnight', likes: ['kavya', 'dev', 'arjun'], comments: [
      { id: 'm1', author: 'kavya', at: ago(1.4), text: 'The swimming chapter, for me. Achievement and belonging ever so quietly turn out to be different things.' },
      { id: 'm2', author: 'mira', at: ago(1), parent: 'm1', text: 'Yes! I underlined the same bit. Bringing that question to Sunday.' },
    ] },
    { id: 'delhi-request', author: 'kavya', at: ago(6), text: 'Does anyone near North Campus have a copy I could borrow for two weeks? I’m putting together a reading list on memory and archives, and would love the paperback if possible.', request: { title: 'The Memory Police', author: 'Yōko Ogawa' }, likes: ['mira', 'aanya'], comments: [{ id: 'k1', author: 'dev', at: ago(4), text: 'The department library had a copy last semester. I’ll check the catalogue after class.' }] },
    { id: 'looking', author: 'dev', at: ago(17), text: 'A small reading experiment: look at the pictures in Ways of Seeing before you read the chapter. Then go back afterwards and see where your attention lands. I missed the mirror entirely on my first pass.', bookId: 'ways', workId: 'ways', likes: ['aanya', 'mira'], comments: [] },
    { id: 'slow-reading', author: 'arjun', at: ago(28), text: 'My reading goal this month is three short books, no catch-up guilt. Started with Malgudi Days: one story on the train each morning is turning out to be the best part of the commute.', bookId: 'malgudi', workId: 'malgudi', likes: ['kavya'], comments: [{ id: 'a1', author: 'mira', at: ago(22), text: 'The train is perfect for these stories. I always go back to “An Astrologer’s Day.”' }] },
    { id: 'private-notes', author: 'kavya', at: ago(9), text: 'For our closed discussion: I’d like to compare how the shopfront and street work in the opening stories. Bring a short passage if you have one.', club: 'lines', bookId: 'malgudi', workId: 'malgudi', likes: ['aanya'], comments: [] },
    { id: 'reading-room', author: 'arjun', at: ago(33), text: 'For our first Sapiens chat, bring one claim you found persuasive and one you’d like to check against another source. A little photo from our last reading-room meetup for anyone who hasn’t been before.', club: 'room', bookId: 'sapiens', workId: 'sapiens', image: '/images/campus-circle.webp', likes: ['dev'], comments: [] },
    { id: 'off-topic', author: 'dev', at: ago(100), text: 'I posted an unrelated campus swap announcement here by mistake. Is there a better place for it?', likes: [], comments: [] },
  ]
  return { people, posts, clubs, follows: { aanya: ['mira', 'kavya'], mira: ['aanya', 'dev'], kavya: ['aanya'], dev: ['mira'] }, saves: { aanya: ['looking'] },
    challenges: [
      { id: 'three', title: 'Three Books, One Month', text: 'Make a little more room for reading. Finish three books of your choice before the deadline.', goal: 3, end: date(26), board: true, participants: { aanya: ['The Lean Startup'], mira: ['Malgudi Days', 'Ways of Seeing'], arjun: ['Malgudi Days'] } },
      { id: 'translations', title: 'Across Languages', text: 'Read two books in translation, from any language, in any format.', goal: 2, end: date(42), board: false, participants: { kavya: ['The Book of Disquiet'] } },
    ], reports: [{ id: 'seed-report', post: 'off-topic', from: 'arjun', reason: 'Off-topic for a book discussion. It looks like an accidental cross-post.', state: 'Open' }],
  }
}

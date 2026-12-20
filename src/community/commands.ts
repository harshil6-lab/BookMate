import type { Community } from '../../backend/src/domain/community'
import type { Intent } from '../communityState'
import type { Book } from '../catalog'

export async function toCommand(action: Intent, state: Community, actor: string, books: Book[], upload: (source: string) => Promise<string>): Promise<Record<string, unknown>> {
  const post = 'id' in action ? state.posts.find(item => item.id === action.id) : undefined
  const club = 'id' in action ? state.clubs.find(item => item.id === action.id) : undefined
  switch (action.kind) {
    case 'post': case 'edit': {
      const data = action.kind === 'post' ? action.post : action.fields
      const image = data.image && data.image !== post?.image ? await upload(data.image) : !data.image && post?.image ? null : undefined
      return { kind: action.kind, id: action.kind === 'post' ? action.post.id : action.id, text: data.text, bookId: data.bookId,
        club: action.kind === 'post' ? action.post.club : undefined, upload: image,
        request: data.request && { title: data.request.title, author: data.request.author } }
    }
    case 'like': return { ...action, enabled: !post?.likes.includes(actor) }
    case 'save': return { ...action, enabled: !state.saves[actor]?.includes(action.id) }
    case 'follow': return { ...action, enabled: !state.follows[actor]?.includes(action.id) }
    case 'comment': return { kind: 'comment', id: action.id, comment: action.entry.id, text: action.entry.text, parent: action.entry.parent }
    case 'report': return { kind: 'report', id: action.report.post, reason: action.report.reason }
    case 'resolveRequest': return { kind: 'resolve', id: action.id }
    case 'club': {
      const { id, name, text, campus, private: restricted, bookId } = action.club
      return { kind: 'club', id, name, text, campus, private: restricted, bookId }
    }
    case 'membership': return { ...action, action: club?.members.includes(actor) || club?.pending.includes(actor) ? 'leave' : 'join' }
    case 'approve': return { kind: 'membership', id: action.id, target: action.person, action: action.yes ? 'approve' : 'reject' }
    case 'challenge': {
      const { id, title, text, goal, end, board, period, books } = action.challenge
      return { kind: 'challenge', id, title, text, goal, end, board, period: period ?? 'custom', books }
    }
    case 'enroll': return action
    case 'log': {
      const listing = books.find(book => book.id === action.title)
      if (!listing) throw new Error('Choose an existing marketplace copy.')
      return { kind: 'complete', id: action.id, listingId: listing.id }
    }
    case 'profile':
    case 'moderate': throw new Error('Choose the corresponding account or moderation action.')
  }
}

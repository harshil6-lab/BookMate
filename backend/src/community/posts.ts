import { visibleListing } from '../marketplace/model.ts'
import { randomUUID } from 'node:crypto'
import { clubKey, type Entry, type Person, type Post, type Report } from '../domain/community.ts'
import { userKey, type Key, type Row, type Writes } from '../realtime/store.ts'
import { clubReader, clubStaff, conflict, denied, digest, missing, notification, profile, publicListing, requireClub, retry, row, visibleClub, type ClubRow, type Context } from './core.ts'

type PostRow = Row & { post: Post; imageKey?: string; likeCount: number; commentCount: number; deleted?: boolean; ownerFingerprint: string }
type CommentRow = Row & { entry: Entry; hidden?: boolean }
type Pointer = Row & { id: string; at: string }
type ReportRow = Row & { report: Report; club?: string; reportedText: string }
export type PostInput = Pick<Post, 'text' | 'club' | 'bookId' | 'request'> & { upload?: string | null }
const postKey = (id: string) => row(`POST#${id}`)
const commentKey = (id: string, at: string, comment: string) => row(`POST#${id}`, `COMMENT#${at}#${comment}`)
const postOrder = (at: string, id: string) => `POST#${at}#${id}`
const shard = (id: string) => parseInt(digest(id).slice(0, 2), 16) % 4
const moderationKey = (id: string) => row('MODERATION', `REPORT#${id}`)
const mentions = (text: string) => [...new Set(Array.from(text.matchAll(/@\{([a-zA-Z0-9_-]{8,80})\}/g), match => match[1]))].slice(0, 5)

export function createPosts(context: Context) {
  const { store, market, media, clock } = context
  const lookup = (id: string) => store.get<PostRow>(postKey(id))
  const following = async (actor: string) => (await store.page<Row>(userKey(actor, 'FOLLOW#'), { limit: 16 })).items
  const saved = async (actor: string) => (await store.page<Row>(userKey(actor, 'SAVE#'), { limit: 80 })).items
  async function visible(actor: string, item: PostRow, staff = false) {
    if (item.deleted || item.post.hidden && !staff || actor && await context.block?.(actor, item.post.author)) return false
    return !item.post.club || clubReader(await visibleClub(context, item.post.club), actor)
  }
  async function access(actor: string, id: string, writer = false) {
    const item = await lookup(id)
    if (!item || !await visible(actor, item)) throw missing()
    const club = item.post.club ? await visibleClub(context, item.post.club) : undefined
    if (writer && club && !club.members.includes(actor)) throw denied()
    return { item, club }
  }
  const checkClub = (club?: ClubRow) => club ? [store.check(clubKey(club.id), club.version)] : []
  async function comments(actor: string, id: string, cursor?: string) {
    await access(actor, id)
    return commentPage(actor, id, cursor)
  }
  async function commentPage(actor: string, id: string, cursor?: string) {
    const page = await store.page<CommentRow>(row(`POST#${id}`, 'COMMENT#'), { cursor, limit: 20, ascending: true })
    const visible = await Promise.all(page.items.map(async item => !item.hidden && !await context.block?.(actor, item.entry.author) ? item.entry : undefined))
    return { items: visible.filter((entry): entry is Entry => Boolean(entry)), cursor: page.cursor }
  }
  async function view(actor: string, item: PostRow) {
    const id = item.post.id
    const [liked, page, listing] = await Promise.all([store.get<Row>(row(`POST#${id}`, `LIKE#${actor}`)), commentPage(actor, id),
      item.post.bookId ? market.listing(item.post.bookId) : undefined])
    const listingId = listing && visibleListing(listing) ? listing.id : undefined
    return { ...item.post, bookId: listingId, image: item.imageKey ? await media.read(item.imageKey) : undefined,
      likes: liked ? [actor] : [], comments: page.items, commentsCursor: page.cursor, likeCount: item.likeCount, commentCount: item.commentCount }
  }
  async function person(id: string): Promise<Person | undefined> {
    const record = await market.profile(id)
    if (!record?.profile) return
    return { id, name: record.profile.name, campus: record.profile.institution ?? record.profile.city, bio: record.profile.interests ?? '',
      interests: record.profile.categories ?? [], tint: '#e8e2cf', photo: record.imageKey ? await media.read(record.imageKey) : undefined }
  }

  return {
    access, view, person, following, saved, comments,
    async cases(actor: string) {
      const pointers = await store.page<Row & { id: string }>(userKey(actor, 'REPORT#'), { limit: 30 })
      const records = await Promise.all(pointers.items.map(item => store.get<ReportRow>(moderationKey(item.id))))
      return records.flatMap(item => {
        if (!item || (item.report.from !== actor && item.report.author !== actor)) return []
        const { audit, advisory, ...report } = item.report
        return [{ ...report, from: report.from === actor ? actor : '' }]
      })
    },
    async feed(actor: string, options: { club?: string; author?: string; mode?: 'latest' | 'following' | 'saved' | 'personalized'; cursor?: string; work?: string }) {
      if (options.club && !clubReader(await visibleClub(context, options.club), actor)) throw denied()
      const partitions = options.club ? [`FEED#CLUB#${options.club}`] : options.author ? [`FEED#AUTHOR#${options.author}`] :
        options.work ? [`FEED#WORK#${options.work}`] : options.mode === 'saved' ? [] : options.mode === 'following'
          ? (await following(actor)).slice(0, 16).map(item => `FEED#AUTHOR#${item.sk.slice(7)}`)
          : Array.from({ length: 4 }, (_, i) => `FEED#PUBLIC#${i}`)
      if (options.mode === 'personalized' && !options.club && !options.author && !options.work) {
        const [memberships, followed] = await Promise.all([store.page<Row & { id: string; state: string }>(userKey(actor, 'CLUB#'), { limit: 12 }), following(actor)])
        partitions.push(...memberships.items.filter(item => item.state === 'member').map(item => `FEED#CLUB#${item.id}`),
          ...followed.map(item => `FEED#AUTHOR#${item.sk.slice(7)}`), `FEED#AUTHOR#${actor}`)
      }
      let pointers: Pointer[]
      if (options.mode === 'saved' && !options.club && !options.author && !options.work) {
        pointers = (await saved(actor)).map(item => ({ ...item, id: item.sk.slice(5), at: (item as Pointer).at }))
          .filter(item => !options.cursor || postOrder(item.at, item.id) < options.cursor)
      } else {
        const pages = await Promise.all(partitions.map(pk => store.page<Pointer>({ pk, sk: 'POST#' }, { limit: 16, cursor: options.cursor })))
        pointers = pages.flatMap(page => page.items)
      }
      pointers = [...new Map(pointers.map(item => [item.id, item])).values()]
      pointers.sort((a, b) => postOrder(b.at, b.id).localeCompare(postOrder(a.at, a.id)))
      const selected = pointers.slice(0, 15)
      const found = await Promise.all(selected.map(ptr => lookup(ptr.id)))
      const posts = await Promise.all(found.map(async item => item && await visible(actor, item) ? view(actor, item) : undefined))
      const last = selected.at(-1)
      return { posts: posts.filter((post): post is NonNullable<typeof post> => Boolean(post)), cursor: last && pointers.length > 15 ? postOrder(last.at, last.id) : undefined }
    },
    async one(actor: string, id: string) {
      return view(actor, (await access(actor, id)).item)
    },
    async upload(actor: string, type: Parameters<Context['media']['authorize']>[2], size: number) {
      return media.authorize(`community/${actor}`, 'post', type, size)
    },
    async create(actor: string, id: string, input: PostInput) {
      await profile(context, actor)
      const fingerprint = digest([actor, input])
      return retry(async () => {
        const existing = await lookup(id)
        if (existing) {
          if (existing.post.author !== actor || existing.ownerFingerprint !== fingerprint) throw conflict()
          return { id }
        }
        const club = input.club ? await requireClub(context, input.club, actor, 'member') : undefined
        const listing = input.bookId ? await publicListing(context, input.bookId) : undefined
        const imageKey = input.upload ? await media.publish(`community/${actor}`, 'post', input.upload) : undefined
        const at = clock().toISOString()
        const post: Post = { id, author: actor, text: input.text, club: club?.id, bookId: listing?.id, workId: listing?.bookId,
          request: input.request, at, likes: [], comments: [] }
        const ptr = (pk: string) => store.put({ ...row(pk, postOrder(at, id)), id, at, version: 1 })
        const event = { id: `post-${id}`, audience: mentions(post.text).filter(user => user !== actor), title: 'You were mentioned',
          text: 'Open the discussion to read the post.', href: `#/community/post/${id}`, at, club: club?.id, post: id, source: actor }
        await store.transact([store.put({ ...postKey(id), version: 1, post, imageKey, ownerFingerprint: fingerprint, likeCount: 0, commentCount: 0 }),
          ptr(`FEED#AUTHOR#${actor}`), ...checkClub(club), ...(club ? [ptr(`FEED#CLUB#${club.id}`)] : []),
          ...(!club?.private ? [ptr(`FEED#PUBLIC#${shard(id)}`)] : []),
          ...(post.workId ? [ptr(`FEED#WORK#${post.workId}`)] : []),
          ...(event.audience.length ? [notification(store, event)] : []),
        ])
        return { id }
      })
    },
    async change(actor: string, id: string, action: 'edit' | 'delete' | 'resolve', input?: PostInput) {
      return retry(async () => {
        const { item, club } = await access(actor, id, true)
        if (item.post.author !== actor) throw denied()
        if (action === 'resolve' && !item.post.request) throw conflict('This post does not have a book request.')
        const listing = input?.bookId ? await publicListing(context, input.bookId) : undefined
        const imageKey = input?.upload === null ? undefined : input?.upload ? await media.publish(`community/${actor}`, 'post', input.upload) : item.imageKey
        const post = action === 'edit' && input ? { ...item.post, text: input.text, edited: true, bookId: listing?.id,
          workId: listing?.bookId, request: input.request && { ...input.request, resolved: item.post.request?.resolved } } : action === 'resolve' ? { ...item.post,
          request: { ...item.post.request!, resolved: !item.post.request!.resolved } } : item.post
        const links: Writes = []
        if (post.workId !== item.post.workId) {
          const sk = postOrder(post.at, id)
          if (item.post.workId) links.push(store.remove(row(`FEED#WORK#${item.post.workId}`, sk), 1))
          if (post.workId) links.push(store.put({ ...row(`FEED#WORK#${post.workId}`, sk), version: 1, id, at: post.at }))
        }
        await store.transact([store.put({ ...item, version: item.version + 1, post, imageKey, deleted: action === 'delete' }), ...checkClub(club), ...links])
        return { id }
      })
    },
    async react(actor: string, id: string, enabled: boolean) {
      return retry(async () => {
        const { item, club } = await access(actor, id)
        const key = row(`POST#${id}`, `LIKE#${actor}`)
        const current = await store.get<Row>(key)
        if (Boolean(current) === enabled) return { count: item.likeCount }
        const count = item.likeCount + (enabled ? 1 : -1)
        await store.transact([enabled ? store.put({ ...key, version: 1, at: clock().toISOString() }) : store.remove(key, current!.version),
          store.put({ ...item, version: item.version + 1, likeCount: count }), ...checkClub(club)])
        return { count }
      })
    },
    async follow(actor: string, target: string, enabled: boolean) {
      if (actor === target || !await market.profile(target) || await context.block?.(actor, target)) throw denied()
      return preference(actor, `FOLLOW#${target}`, enabled, 'FOLLOW#', 16)
    },
    async save(actor: string, id: string, enabled: boolean) {
      if (enabled) await access(actor, id)
      return preference(actor, `SAVE#${id}`, enabled, 'SAVE#', 80)
    },
    async comment(actor: string, id: string, input: { id: string; text: string; parent?: string }) {
      await profile(context, actor)
      return retry(async () => {
        const { item, club } = await access(actor, id, true)
        const idx = row(`POST#${id}`, `COMMENT-ID#${input.id}`)
        const prior = await store.get<Row & { actor: string; fingerprint: string }>(idx)
        if (prior) {
          if (prior.actor !== actor || prior.fingerprint !== digest(input)) throw conflict()
          return { id: input.id }
        }
        const parentIndex = input.parent && await store.get<Row & { key: Key }>(row(`POST#${id}`, `COMMENT-ID#${input.parent}`))
        const parent = parentIndex && await store.get<CommentRow>(parentIndex.key)
        if (input.parent && (!parent || parent.entry.parent || parent.hidden || await context.block?.(actor, parent.entry.author))) throw denied()
        const at = clock().toISOString()
        const key = commentKey(id, at, input.id)
        const entry = { id: input.id, author: actor, text: input.text, parent: input.parent, at }
        const audience = [...new Set([item.post.author, ...(parent ? [parent.entry.author] : []), ...mentions(input.text)])].filter(user => user !== actor)
        await store.transact([store.put({ ...idx, key, actor, fingerprint: digest(input), version: 1 }),
          store.put({ ...key, entry, version: 1 }), store.put({ ...item, version: item.version + 1, commentCount: item.commentCount + 1 }),
          ...checkClub(club), ...(parent ? [store.check({ pk: parent.pk, sk: parent.sk }, parent.version)] : []),
          ...(audience.length ? [notification(store, { id: `comment-${id}-${input.id}`, audience,
            title: parent ? 'A reader replied' : 'New comment or mention', text: 'Open the discussion to read the comment.',
            href: `#/community/post/${id}`, at, club: item.post.club, post: id, comment: input.id, source: actor })] : [])])
        return { id: input.id }
      })
    },
    async editComment(actor: string, id: string, comment: string, text?: string) {
      return retry(async () => {
        const { item, club } = await access(actor, id, true)
        const entry = await findComment(id, comment)
        if (!entry || entry.hidden || entry.entry.author !== actor) throw denied()
        await store.transact([store.put({ ...entry, version: entry.version + 1, hidden: !text,
          entry: text ? { ...entry.entry, text, edited: true } : entry.entry }),
          ...checkClub(club), text ? store.check(postKey(id), item.version) :
            store.put({ ...item, version: item.version + 1, commentCount: item.commentCount - 1 })])
        return { id: comment }
      })
    },
    async report(actor: string, id: string, reason: string, comment?: string) {
      const deterministic = digest([id, comment, actor]).slice(0, 40)
      return retry(async () => {
        const { item, club } = await access(actor, id)
        const entry = comment ? await findComment(id, comment) : undefined
        if (comment && (!entry || entry.hidden)) throw missing()
        const author = entry?.entry.author ?? item.post.author
        if (author === actor) throw denied()
        const previous = await store.get<ReportRow>(moderationKey(deterministic))
        if (previous) return { id: deterministic }
        const report: Report = { id: deterministic, at: clock().toISOString(), post: id, from: actor, author, comment, reason, state: 'Open' }
        await store.transact([store.put({ ...moderationKey(deterministic), version: 1, report, club: club?.id, reportedText: entry?.entry.text ?? item.post.text }),
          store.put({ ...userKey(actor, `REPORT#${deterministic}`), version: 1, id: deterministic }),
          store.put({ ...userKey(author, `REPORT#${deterministic}`), version: 1, id: deterministic }),
          store.check(postKey(id), item.version), ...checkClub(club),
          ...(entry ? [store.check({ pk: entry.pk, sk: entry.sk }, entry.version)] : []),
          ...(club ? [store.put({ ...row(`MODERATION#${club.id}`, `REPORT#${deterministic}`), version: 1, id: deterministic })] : [])])
        return { id: deterministic }
      })
    },
    async moderation(actor: string, admin: boolean, clubId?: string, cursor?: string) {
      if (!admin) {
        if (!clubId) throw denied()
        await requireClub(context, clubId, actor, 'staff')
      }
      const page = await store.page<ReportRow & { id?: string }>(row(clubId ? `MODERATION#${clubId}` : 'MODERATION', 'REPORT#'), { cursor, limit: 30 })
      const items = await Promise.all(page.items.map(item => item.report ? item : store.get<ReportRow>(moderationKey(item.id!))))
      return { items: items.flatMap(item => item ? [{ ...item.report, content: item.reportedText }] : []), cursor: page.cursor }
    },
    async moderate(actor: string, admin: boolean, id: string, action: 'Dismissed' | 'Hidden' | 'Restored' | 'appeal' | 'analysis' | 'Upheld', reason: string, advice?: string[], operation?: string) {
      return retry(async () => {
        const record = await store.get<ReportRow>(moderationKey(id))
        if (!record) throw missing()
        const { report } = record
        const operationKey = operation ? row(`REPORT#${id}`, `REVIEW#${actor}#${operation}`) : undefined
        const previous = operationKey && await store.get<Row & { state: Report['state'] }>(operationKey)
        if (previous) return { id, state: previous.state }
        const target = await lookup(report.post)
        if (!target) throw missing()
        const club = record.club ? await visibleClub(context, record.club) : undefined
        const appeal = action === 'appeal'
        if (appeal ? actor !== report.author : (!admin && (!club || !clubStaff(club, actor))) || actor === report.from || actor === report.author) throw denied()
        if (appeal && (report.state !== 'Hidden' || report.appeal)) throw conflict('This report is not eligible for an appeal.')
        const uphold = action === 'Upheld'
        if (uphold && (report.state !== 'Hidden' || !report.appeal || report.appealResolution)) throw conflict('This appeal is already resolved or unavailable.')
        if (!appeal && !uphold && action !== 'analysis' && (action === 'Restored' ? report.state !== 'Hidden' : report.state !== 'Open')) throw conflict('This report is already resolved.')
        const entry = report.comment ? await findComment(report.post, report.comment) : undefined
        if (report.comment && !entry) throw missing()
        const wantsHide = action === 'Hidden'
        const wantsRestore = action === 'Restored'
        const currentHidden = entry ? entry.hidden : target.post.hidden
        if ((wantsHide || wantsRestore) && target.deleted) throw conflict('The post has been deleted.')
        if ((wantsHide && currentHidden) || (wantsRestore && !currentHidden)) throw conflict('Another decision already controls this content.')
        const at = clock().toISOString()
        const next = { ...report, state: appeal || uphold || action === 'analysis' ? report.state : action,
          appealResolution: uphold ? 'Upheld' : wantsRestore && report.appeal ? 'Restored' : report.appealResolution,
          appeal: appeal ? reason : report.appeal, advisory: action === 'analysis' ? advice : report.advisory,
          audit: [...(report.audit ?? []), { actor, at, reason, decision: action }].slice(-20) } satisfies Report
        const writes: Writes = [store.put({ ...record, report: next, version: record.version + 1 }),
          store.put({ ...row(`REPORT#${id}`, `AUDIT#${randomUUID()}`), version: 1, actor, at, reason, action }), ...checkClub(club),
          ...(operationKey ? [store.put({ ...operationKey, version: 1, state: next.state })] : [])]
        if (wantsHide || wantsRestore) {
          if (entry) writes.push(store.put({ ...entry, hidden: wantsHide, version: entry.version + 1 }),
            store.put({ ...target, commentCount: target.commentCount + (wantsHide ? -1 : 1), version: target.version + 1 }))
          else writes.push(store.put({ ...target, post: { ...target.post, hidden: wantsHide }, version: target.version + 1 }))
        }
        await store.transact(writes)
        return { id, state: next.state }
      })
    },
    async moderationText(actor: string, admin: boolean, id: string) {
      const record = await store.get<ReportRow>(moderationKey(id))
      if (!record || !admin && (!record.club || !clubStaff(await requireClub(context, record.club, actor, 'staff'), actor))) throw denied()
      if (record.report.from === actor || record.report.author === actor) throw denied()
      return record.reportedText
    },
  }
  async function findComment(id: string, comment: string) {
    const idx = await store.get<Row & { key: Key }>(row(`POST#${id}`, `COMMENT-ID#${comment}`))
    return idx ? store.get<CommentRow>(idx.key) : undefined
  }
  async function preference(actor: string, sk: string, enabled: boolean, prefix: string, maximum: number) {
    return retry(async () => {
      const key = userKey(actor, sk)
      const countKey = userKey(actor, `COUNT#${prefix}`)
      const [current, total] = await Promise.all([store.get<Row>(key), store.get<Row & { count: number }>(countKey)])
      if (Boolean(current) === enabled) return { enabled }
      const count = (total?.count ?? 0) + (enabled ? 1 : -1)
      if (count > maximum) throw conflict('This list has reached its limit.')
      await store.transact([
        store.put({ ...countKey, version: (total?.version ?? 0) + 1, count }),
        enabled ? store.put({ ...key, version: 1, at: clock().toISOString() }) : store.remove(key, current!.version),
      ])
      return { enabled }
    })
  }
}

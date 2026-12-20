import { createHash, randomUUID } from 'node:crypto'
import type { MarketplaceStore } from '../marketplace/store.ts'
import type { Query } from '../marketplace/model.ts'
import { HttpError } from '../utils/http.ts'
import { redact, type Model } from './bedrock.ts'
import { defaultPreferences, type Filters, type Preferences, type Price, type Result, type Turn, type VisionSlot } from './contracts.ts'
import { comparablePrices, inventory, matches, rank, type PriceInput } from './inventory.ts'
import { listingPhoto, photoDenied, rentalPhoto, type Source, type createAiPhotos } from './photos.ts'
import type { AiStore } from './store.ts'
import { conditionFindings, listingMetadata, modelFilters, moderation, priceBasis, recommendationReasons } from './validation.ts'

const result = (matches: Result['matches'], compare = false): Result => ({
  matches, compare, bounded: true,
  summary: matches.length ? `Found ${matches.length} matching physical ${matches.length === 1 ? 'copy' : 'copies'} for the checked dates.`
    : 'No matching physical copy was found in the inventory checked. Try changing the filters or rental dates.',
})
const explanation: Record<string, string> = {
  interests: 'Matches a reading interest or preferred author or genre.',
  similar: 'An edition related to your saved books or borrowing history.',
  budget: 'Fits your configured budget for the selected dates.',
  nearby: 'The listing is in your selected city.',
  available: 'A physical copy passed the availability check.',
}

export function createAiService(store: AiStore, market: MarketplaceStore, model: Model, readPhoto: ReturnType<typeof createAiPhotos>,
  daily: { text: number; vision: number }, clock = () => new Date()) {
  async function run(actor: string, task: Parameters<Model>[0], data: object, sources: Source[] = []) {
    await store.reserve(actor, clock(), sources.length ? daily.vision : daily.text, sources.length ? 'vision' : 'text')
    return model(task, data, await Promise.all(sources.map(readPhoto)))
  }
  const getPrefs = async (actor: string) => await store.preferences(actor) ?? defaultPreferences
  return {
    async concierge(actor: string, prompt: string, explicit: Filters, retryId?: string) {
      const now = clock()
      const previous = await store.history(actor, now)
      const existing = retryId && previous.turns.find(item => item.id === retryId)
      if (existing) {
        const rows = await inventory(market, existing.filters.category as Query['category'])
        return { turn: existing, result: result(await matches(rank(rows.filter(row => existing.ids.includes(row.id)), actor, existing.filters), store, actor, existing.filters, now), existing.filters.compare) }
      }
      const rows = await inventory(market)
      const startFresh = /^\s*(?:show|find|list) all (?:available )?(?:books|copies)\b/i.test(prompt)
      const prior = startFresh ? {} : previous.turns.at(-1)?.filters ?? {}
      const hint = prompt.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 3)
      const scoped = rows.filter(row => hint.some(word => `${row.book.title} ${row.book.authors.join(' ')} ${row.book.category}`.toLowerCase().includes(word)))
      const candidates = (scoped.length ? scoped : rows).slice(0, 14).map(row => ({ title: row.book.title.slice(0, 100), author: row.book.authors.join(', ').slice(0, 80), category: row.book.category }))
      const extracted = modelFilters(await run(actor, 'search', { prompt, prior, candidates, date: now.toISOString().slice(0, 10) }))
      const nearby = /\b(?:nearby|near me|in my city)\b/i.test(prompt) ? (await market.profile(actor))?.profile?.city : undefined
      const filters: Filters = { ...prior, ...extracted, ...(nearby && !extracted.city ? { city: nearby } : {}), ...explicit }
      const relevant = rank(rows, actor, filters)
      const found = result(await matches(relevant, store, actor, filters, now), filters.compare)
      const turn: Turn = { id: retryId ?? randomUUID(), prompt: redact(prompt), filters, summary: found.summary,
        ids: found.matches.map(item => item.book.id), at: now.toISOString() }
      await store.append(actor, previous.version, [...previous.turns.slice(-15), turn], now)
      return { turn, result: found }
    },
    async history(actor: string) { return { turns: (await store.history(actor, clock())).turns } },
    async clearHistory(actor: string) { await store.clearHistory(actor); return { deleted: true } },
    async preferences(actor: string) { return getPrefs(actor) },
    async savePreferences(actor: string, prefs: Preferences) { await store.savePreferences(actor, prefs); return prefs },
    async deletePreferences(actor: string) { await store.deletePreferences(actor); return { deleted: true } },
    async recommendations(actor: string, shelf: string[]) {
      const prefs = await getPrefs(actor)
      if (!prefs.enabled) return { ...result([]), summary: 'Personalized recommendations are disabled.', enabled: false }
      const [rows, profile, wishlist, ids] = await Promise.all([
        inventory(market), market.profile(actor), market.wishlist(actor, { limit: 20, order: 'newest' }), store.rentalIds(actor),
      ])
      const rentals = await Promise.all(ids.map(id => store.rental(id)))
      const historyBooks = rentals.flatMap(row => row && row.rental.borrower === actor ? [row.rental.book.workId] : [])
      const saved = [...new Set([...shelf, ...prefs.bookshelf, ...wishlist.items.map(row => row.id)])]
      const savedBooks = rows.filter(row => saved.includes(row.id)).map(row => row.bookId)
      const categories = [...new Set([...prefs.categories, ...(profile?.profile?.categories ?? [])])]
      const interests = [...prefs.interests, ...redact(profile?.profile?.interests ?? '').split(/[,;]/).map(value => value.trim()).filter(Boolean)].slice(0, 12)
      const filters: Filters = { city: prefs.city, budgetPaise: prefs.budgetPaise }
      const ranked = rank(rows, actor, filters, { ...prefs, categories, interests, bookshelf: saved }, [...historyBooks, ...savedBooks])
      const now = clock()
      const found = await matches(ranked, store, actor, filters, now)
      if (!found.length) return { ...result([]), enabled: true }
      const facts = found.map(({ book, quote }) => ({
        id: book.id, interests: interests.some(value => (book.subject + ' ' + book.title + ' ' + book.note).toLowerCase().includes(value.toLowerCase())) || categories.includes(book.category)
          || prefs.authors.some(author => book.author.toLowerCase().includes(author.toLowerCase())),
        similar: historyBooks.includes(book.workId) || savedBooks.includes(book.workId) || saved.includes(book.id),
        budget: prefs.budgetPaise !== undefined && quote.rent + quote.fee <= prefs.budgetPaise,
        nearby: !!prefs.city && prefs.city.toLowerCase() === book.city.toLowerCase(), available: true,
      }))
      const signature = createHash('sha256').update(JSON.stringify(facts)).digest('hex')
      let reasons = await store.cached(actor, signature, now)
      if (!reasons) {
        reasons = recommendationReasons(await run(actor, 'rank', { candidates: facts }), new Set(facts.map(item => item.id)))
        const enabled = (await getPrefs(actor)).enabled
        if (!enabled) return { ...result([]), summary: 'Personalized recommendations are disabled.', enabled: false }
        await store.cache(actor, signature, reasons, now)
      }
      return { ...result(found.map((match, index) => {
        const reason = reasons[match.book.id] as keyof typeof facts[number] | undefined
        return { ...match, reason: reason && facts[index][reason] === true ? explanation[reason] : explanation.available }
      })), enabled: true }
    },
    async listing(actor: string, photos: Partial<Record<VisionSlot, string>>) {
      const entries = Object.entries(photos) as [VisionSlot, string][]
      const sources = entries.map(([slot, key]) => listingPhoto(actor, slot, key))
      return { metadata: listingMetadata(await run(actor, 'listing', { slots: entries.map(([slot]) => slot) }, sources)), advisory: true }
    },
    async price(actor: string, input: PriceInput): Promise<Price> {
      const observed = comparablePrices(await inventory(market), input)
      if (!observed) return { status: 'insufficient' }
      const basis = priceBasis(await run(actor, 'price', { ...observed, days: input.days }))
      const local = basis === 'local' && observed.local > 0
      const similar = basis === 'similar' && observed.sameEdition > 0
      return { status: 'observed', lowPaise: observed.lowPaise, highPaise: observed.highPaise, count: observed.count,
        explanation: local ? 'The range uses observed daily rates, including copies in your city.'
          : similar ? 'The range uses observed daily rates, including comparable titles or ISBN matches.'
            : 'The range summarizes observed rates for comparable copies that support the requested duration.' }
    },
    async condition(actor: string, id: string) {
      const row = await store.rental(id)
      if (!row || (row.rental.borrower !== actor && row.rental.lender !== actor) || !row.rental.lender) throw photoDenied()
      const { rental } = row
      const attachments = (['before', 'after'] as const).flatMap(phase => (rental.condition?.[phase]?.photos ?? []).slice(0, 2).map(photo =>
        ({ phase, source: rentalPhoto(id, rental.lender!, phase, photo.src) })))
      if (!attachments.length) throw new HttpError(422, 'AI_NO_PHOTOS', 'Add a saved condition photograph before analysis.')
      const phases = attachments.map(item => item.phase)
      const findings = conditionFindings(await run(actor, 'condition', { phases }, attachments.map(item => item.source)), phases)
      return { findings, phases, advisory: true, comparison: phases.includes('before') && phases.includes('after') }
    },
    async moderate(actor: string, surface: 'listing' | 'review' | 'community', text: string) {
      const safe = redact(text)
      const advice = moderation(await run(actor, 'moderate', { surface, text: safe }))
      if (safe.includes('[email removed]') || safe.includes('[phone removed]') || safe.includes('[credential removed]') || safe.includes('[token removed]')) {
        return { ...advice, classification: 'review' as const, reasons: [...new Set([...advice.reasons, 'personal_information' as const])] }
      }
      return advice
    },
  }
}
export type AiService = ReturnType<typeof createAiService>

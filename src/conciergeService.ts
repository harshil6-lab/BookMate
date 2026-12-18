import { distanceFrom, type Book } from './catalog'
import { addDays, calculateRental, type RentalQuote } from './listingDetails'
import { money, toPaise, type RentalRates } from './money'

export type Criteria = {
  topic?: string
  titleIds?: string[]
  city?: string
  nearby?: boolean
  novels?: boolean
  beginner?: boolean
  highlighting?: boolean
  compare?: boolean
  lowCost?: boolean
  needsTitles?: boolean
  budget?: number
  perDay?: boolean
  days?: number
}
export type ConciergeContext = {
  inventory: readonly Book[]
  today: string
  city: string
  rates: (book: Book) => RentalRates
  reserved: (book: Book, start: string, end: string) => boolean
}
export type ConciergeRequest = { prompt: string; criteria: Criteria }
export type Match = { book: Book; quote: RentalQuote }
export type ConciergeResult = {
  status: 'matches' | 'no-match' | 'unavailable' | 'needs-city' | 'clarify'
  message: string
  matches: Match[]
  count: number
}
export type ConciergeService = {
  respond(request: ConciergeRequest, context: ConciergeContext, signal: AbortSignal, onText: (text: string) => void): Promise<ConciergeResult>
}
// A future adapter would call a first-party gateway. Bedrock invocation and authentication belong on that server.
export interface BedrockConciergeTransport {
  interpret(request: { prompt: string; criteria: Criteria }, signal: AbortSignal): Promise<Criteria>
}

const normalize = (value: string) => value.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const has = (text: string, phrase: string) => ` ${text} `.includes(` ${phrase} `)
const topics = [
  ['operating systems', /\b(?:operating systems?|os|linux kernels?)\b/, /\b(?:operating systems?|linux kernels?)\b/],
  ['Java backend', /\b(?:java|spring boot|jvm)\b/, /\b(?:java backend|backend java|spring boot|jakarta ee|java ee|java server)\b|\bjava\b.*\bbackend\b|\bbackend\b.*\bjava\b/],
  ['machine learning', /\b(?:machine learning|ml)\b/, /\b(?:machine learning|ml)\b/],
] as const
const findTitles = (text: string, inventory: readonly Book[]) => inventory.filter(book => {
  const title = normalize(book.title)
  const short = title.replace(/^the /, '')
  return Boolean(title && (has(text, title) || (short.includes(' ') && has(text, short)) || (book.isbn && has(text, normalize(book.isbn)))))
})

export function interpretPrompt(prompt: string, inventory: readonly Book[], previous?: Criteria, controls?: { budget?: number; days?: number; city?: string }): ConciergeRequest {
  const text = normalize(prompt)
  const followup = /^(?:only|make (?:it|that)|what about|how about|compare (?:these|those|the results)|sort by|show (?:me )?(?:cheaper|more)|for \d|under |same |try again)/.test(text)
  const compare = /\b(?:compare|versus|vs|side by side)\b/.test(text)
  const titles = findTitles(text, inventory)
  const topic = titles.length ? undefined : topics.find(([, pattern]) => pattern.test(text))?.[0]
  const novels = /\b(?:novels?|fiction)\b/.test(text) && !/\bnon fiction\b/.test(text)
  const nearby = /\b(?:nearby|near me|around me|local|close by)\b/.test(text)
  const beginner = /\b(?:beginners?|introductory|entry level|starting out)\b/.test(text)
  const highlighting = /\b(?:highlight\w*|unmarked|clean pages|no markings)\b/.test(text)
  const lowCost = /\b(?:cheaper|cheapest|lowest (?:price|charges)|least expensive)\b/.test(text)
  const budgetText = prompt.match(/(?:under|below|within|up to|budget(?: of)?|at most|max(?:imum)?)\s*(?:₹|rs\.?\s*|inr\s*)?([\d,]+(?:\.\d{1,2})?)/i) ?? prompt.match(/(?:₹|rs\.?\s*|inr\s*)([\d,]+(?:\.\d{1,2})?)/i)
  const duration = text.match(/\b(\d+|a|one|two|three|four)\s*(days?|weeks?|months?)\b/)
  const amount = duration ? (['a', 'one'].includes(duration[1]) ? 1 : ({ two: 2, three: 3, four: 4 } as Record<string, number>)[duration[1]] ?? Number(duration[1])) : undefined
  const days = duration && amount !== undefined ? amount * (duration[2].startsWith('week') ? 7 : duration[2].startsWith('month') ? 30 : 1) : undefined
  const city = [...new Set(inventory.map(book => book.city))].find(city => city && has(text, normalize(city)))
  const all = /\b(?:all|available|any) books\b|^(?:books|all|available|compare books)$/.test(text)
  const otherQuery = text.replace(/\b(?:find|show|me|recommend|suggest|some|books?|for|about|please|available|copies|copy|of|looking|borrow|rent|i|want|a|an|the)\b/g, ' ').replace(/\s+/g, ' ').trim()
  const search = !topic && !titles.length && !novels && !nearby && !beginner && !highlighting && !all && !followup && !budgetText && !duration && !compare && !city ? otherQuery : undefined
  const base = followup && !titles.length && !topic && !novels ? previous : undefined
  const namedPair = compare ? text.replace(/^compare /, '').split(/\s+(?:versus|vs|and)\s+/) : []
  const needsTitles = compare && (namedPair.length > 1
    ? namedPair.some(name => !findTitles(name, inventory).length)
    : !titles.length && !novels && !topic && !base && !all && !city && !nearby)
  return { prompt, criteria: {
    ...base, ...(topic || search ? { topic: topic || search } : {}),
    ...(titles.length ? { titleIds: titles.map(book => book.id) } : {}), ...(novels ? { novels } : {}),
    ...(nearby ? { nearby } : {}), ...(beginner ? { beginner } : {}), ...(highlighting ? { highlighting } : {}),
    ...(city || controls?.city ? { city: city || controls?.city } : {}),
    ...(lowCost ? { lowCost } : {}), compare, needsTitles,
    budget: budgetText ? Number(budgetText[1].replace(/,/g, '')) : controls?.budget ?? base?.budget,
    perDay: budgetText ? /(?:\/\s*day|per day|daily)\b/i.test(prompt) : controls?.budget === undefined ? base?.perDay : false,
    days: days ?? controls?.days ?? base?.days,
  } }
}

export function highlightingEvidence(book: Book) {
  const notes = `${book.physical?.notes ?? ''} ${book.physical?.other ?? ''} ${book.note}`
  if (/\b(?:no highlighting|no markings|never highlighted|unmarked)\b/i.test(notes) && !book.physical?.highlighting) return 'No highlighting reported'
  if (/\b(?:minimal|light|very little|occasional|a few)\s+highlight\w*\b/i.test(notes)) return 'Light highlighting noted'
  if (book.physical?.highlighting) return 'Highlighting reported; extent not specified'
  return book.physical ? 'No highlighting reported in the condition report' : 'Highlighting not documented'
}

export function discoverBooks({ criteria: c }: ConciergeRequest, context: ConciergeContext): ConciergeResult {
  const { inventory, today, city, rates, reserved } = context
  const origin = c.city || city
  const empty = (status: ConciergeResult['status'], message: string): ConciergeResult => ({ status, message, matches: [], count: 0 })
  if (c.needsTitles) return empty('clarify', 'I couldn’t identify both titles in the marketplace. Try spelling out both book titles, or select two copies from a result.')
  if (c.nearby && !origin) return empty('needs-city', 'Choose a pickup city in Search preferences, or include one in your question. I don’t use device location.')
  if (c.days !== undefined && (!Number.isInteger(c.days) || c.days < 1 || c.days > 60)) return empty('clarify', 'The demo calendar supports rentals from 1 to 60 days. Try a shorter rental.')
  const subject = topics.find(([name]) => name === c.topic)?.[2]
  const records = inventory.filter(book => {
    const metadata = normalize([book.title, book.author, book.category, book.subject, book.genre, book.keywords, book.note, book.metadata?.subtitle].filter(Boolean).join(' '))
    return (!c.titleIds || c.titleIds.includes(book.id))
      && (!c.topic || (subject ? subject.test(metadata) : c.topic.split(' ').every(term => has(metadata, term))))
      && (!c.novels || (book.category === 'Fiction' || /fiction|novels?/.test(metadata)) && !/\bshort stories\b/.test(metadata))
      && (!(c.city || c.nearby) || book.city === origin)
      && (!c.beginner || /\b(?:beginners?|introductory|entry level|no prerequisites)\b/.test(metadata))
      && (!c.highlighting || /^(?:No highlighting|Light highlighting)/.test(highlightingEvidence(book)))
  })
  const scope = [c.topic, c.novels && 'novels', c.beginner && 'documented beginner suitability', c.highlighting && 'documented minimal or no highlighting', (c.city || c.nearby) && origin].filter(Boolean).join(' · ')
  if (!records.length) return empty('no-match', `I couldn’t find a listing${scope ? ` matching ${scope}` : ' matching that request'} in the current marketplace. Try a different title or relax a preference.`)
  const matches = records.flatMap(book => {
    const end = addDays(today, c.days ?? book.minDays)
    const { quote } = calculateRental(book, today, today, end, 'Pickup', rates(book))
    return quote && !reserved(book, today, end) ? [{ book, quote }] : []
  })
  if (!matches.length) return empty('unavailable', 'I found matching listings, but none can be rented from today for that window. Try a different duration, or check the marketplace for future pickup dates.')
  const within = matches.filter(({ quote }) => c.budget === undefined || (c.perDay ? quote.daily : quote.rent + quote.fee) <= toPaise(c.budget))
  if (!within.length) return empty('no-match', `Matching copies are available, but none fit ${money(toPaise(c.budget!))}${c.perDay ? ' per day' : ' for rental charges including the platform fee'}. Deposits are separate.`)
  const price = ({ quote }: Match) => c.perDay ? quote.daily : quote.rent + quote.fee
  within.sort((a, b) => (c.lowCost || c.budget !== undefined ? price(a) - price(b) : 0)
    || (c.nearby ? distanceFrom(a.book, origin) - distanceFrom(b.book, origin) : 0) || b.book.popularity - a.book.popularity)
  const count = within.length
  return { status: 'matches', count, matches: within.slice(0, 6),
    message: `I found ${count === 1 ? 'one available copy' : `${count} available copies`}${scope ? ` for ${scope}` : ''}${c.days ? ` for ${c.days} ${c.days === 1 ? 'day' : 'days'}` : ''}, starting today. ${count > 6 ? 'Here are the top six. ' : ''}Estimates are for pickup; refundable deposits are shown separately from rental charges.` }
}

const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) { reject(signal.reason); return }
  const abort = () => { clearTimeout(timer); reject(signal.reason) }
  const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve() }, ms)
  signal.addEventListener('abort', abort, { once: true })
})

export function createMockConciergeService(shouldFail: () => boolean = () => false): ConciergeService {
  return {
    async respond(request, context, signal, onText) {
      await pause(420, signal)
      if (shouldFail()) throw new Error('Simulated service interruption')
      const result = discoverBooks(request, context)
      let text = ''
      for (const chunk of result.message.match(/\S+\s*(?:\S+\s*){0,3}/g) ?? []) {
        await pause(55, signal)
        text += chunk
        onText(text)
      }
      return result
    },
  }
}

export function suggestListingRate(draft: { title: string; author: string; isbn: string; category: string; city: string }, inventory: readonly Book[]) {
  const eligible = inventory.filter(book => !book.paused && book.price > 0)
  const same = eligible.filter(book => (draft.isbn && normalize(book.isbn).replace(/ /g, '') === normalize(draft.isbn).replace(/ /g, ''))
    || (draft.title.trim() && draft.author.trim() && normalize(book.title) === normalize(draft.title) && normalize(book.author) === normalize(draft.author)))
  const local = eligible.filter(book => book.category === draft.category && normalize(book.city) === normalize(draft.city))
  const pool = same.length ? same : local
  if (!pool.length) return null
  const prices = pool.map(book => toPaise(book.price)).sort((a, b) => a - b)
  const center = Math.floor(prices.length / 2)
  const median = prices.length % 2 ? prices[center] : (prices[center - 1] + prices[center]) / 2
  return { rupees: Math.max(1, Math.min(5000, Math.round(median / 100))), basis: same.length ? 'same title or ISBN' : 'same category and city', count: pool.length, low: prices[0], high: prices[prices.length - 1] }
}

export function suggestListingCopy(draft: { title: string; author: string; edition: string; binding: string; language: string; description: string }) {
  if (!draft.title.trim() || !draft.author.trim()) return ''
  const details = [draft.edition, draft.binding, draft.language].map(value => value.trim()).filter(Boolean)
  const opener = `Community rental copy of ${draft.title.trim()} by ${draft.author.trim()}.`
  const description = draft.description.trim()
  return description.startsWith(opener) ? description : [opener, details.length ? `${details.join(' · ')}.` : '', description].filter(Boolean).join(' ').slice(0, 1200)
}

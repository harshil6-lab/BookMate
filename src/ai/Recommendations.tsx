import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { categories, type Book } from '../catalog'
import MarketBookCard, { type MarketActions } from '../MarketBookCard'
import { money, toPaise } from '../money'
import { Action, ActionLink } from '../publicUi'
import { Badge, ErrorState, fieldClass } from '../ui'
import { aiApi, type Preferences, type Result } from './api'
import { useAiAction } from './Advice'

const fresh: Preferences = { enabled: false, authors: [], interests: [], categories: [], bookshelf: [] }

export default function Recommendations({ subject, books, bookshelf, actions }: { subject: string; books: Book[]; bookshelf: string[]; actions: MarketActions }) {
  const [prefs, setPrefs] = useState<Preferences>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState(false)
  const [interests, setInterests] = useState('')
  const [authors, setAuthors] = useState('')
  const [city, setCity] = useState('')
  const [budget, setBudget] = useState('')
  const action = useAiAction<Result & { enabled: boolean }>()
  const load = (value: Preferences) => {
    setPrefs(value); setInterests(value.interests.join(', ')); setAuthors(value.authors.join(', ')); setCity(value.city ?? '')
    setBudget(value.budgetPaise === undefined ? '' : String(value.budgetPaise / 100))
  }
  useEffect(() => {
    const controller = new AbortController()
    void aiApi(subject).preferences(controller.signal).then(value => { if (!controller.signal.aborted) load(value) })
      .catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not load AI preferences.') })
    return () => controller.abort()
  }, [subject, attempt])
  async function save() {
    if (!prefs || saving) return
    setSaving(true); setError(''); action.reset()
    try {
      const value = await aiApi(subject).setPreferences({ ...prefs, interests: interests.split(',').map(s => s.trim()).filter(Boolean),
        authors: authors.split(',').map(s => s.trim()).filter(Boolean), city: city.trim() || undefined,
        budgetPaise: budget ? toPaise(Number(budget)) : undefined, bookshelf: bookshelf.slice(0, 20) })
      setPrefs(value); setOpen(false)
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save AI preferences.') }
    finally { setSaving(false) }
  }
  async function erase() {
    if (saving) return
    setSaving(true); setError(''); action.reset()
    try { await aiApi(subject).deletePreferences(); load(fresh); setOpen(false) }
    catch (error) { setError(error instanceof Error ? error.message : 'Could not delete AI preferences.') }
    finally { setSaving(false) }
  }
  const result = prefs?.enabled ? action.result : undefined
  return <section className="space-y-3" aria-label="AI reading recommendations">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-editorial text-2xl font-semibold text-forest">Recommended for you</h2>
      <p className="text-sm text-muted">Use your reading interests and shelf to find available physical copies.</p></div><ActionLink href="#/marketplace">Explore marketplace</ActionLink></div>
    {error && <><ErrorState message={error}/>{!prefs && <Action variant="secondary" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Retry preferences</Action>}</>}
    {!prefs && !error && <p role="status" className="text-sm text-muted">Loading recommendation preferences…</p>}
    {prefs && <div className="flex flex-wrap gap-2"><Action variant="secondary" onClick={() => setOpen(!open)}>{open ? 'Hide preferences' : 'Personalization preferences'}</Action>
      {action.busy ? <Action variant="quiet" onClick={action.stop}>Stop recommendations</Action> :
        <Action disabled={!prefs.enabled || open} onClick={() => void action.run(signal => aiApi(subject).recommendations(bookshelf.slice(0, 20), signal))}><Sparkles size={16}/> Find recommendations</Action>}</div>}
    {prefs && !prefs.enabled && <p className="text-sm text-muted">Personalization is off.</p>}
    {prefs && open && <form className="space-y-3 rounded-xl border border-rule bg-white p-4" onSubmit={event => { event.preventDefault(); void save() }}>
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={prefs.enabled} onChange={e => setPrefs({ ...prefs, enabled: e.target.checked })}/> Enable AI personalization</label>
      <div className="grid gap-2 sm:grid-cols-2">{[['Interests (comma-separated)', interests, setInterests], ['Authors (comma-separated)', authors, setAuthors], ['Pickup city', city, setCity]].map(([label, value, setter]) =>
        <label key={String(label)} className="text-sm font-semibold">{String(label)}<input className={fieldClass} value={String(value)} maxLength={label === 'Pickup city' ? 60 : 320} onChange={event => (setter as (v: string) => void)(event.target.value)}/></label>)}
        <label className="text-sm font-semibold">Budget in rupees<input className={fieldClass} type="number" min={0} max={100000} step=".01" value={budget} onChange={event => setBudget(event.target.value)}/></label></div>
      <fieldset><legend className="text-sm font-semibold">Genres</legend><div className="flex flex-wrap gap-3">{categories.slice(1).map(category =>
        <label className="text-sm" key={category}><input type="checkbox" checked={prefs.categories.includes(category)}
          onChange={e => setPrefs({ ...prefs, categories: e.target.checked ? [...prefs.categories, category] : prefs.categories.filter(item => item !== category) })}/> {category}</label>)}</div></fieldset>
      <div className="flex flex-wrap gap-2"><Action type="submit" disabled={saving}>Save preferences</Action><Action type="button" variant="quiet" disabled={saving} onClick={() => void erase()}>Delete preferences</Action></div>
    </form>}
    {action.error && <ErrorState message={action.error}/>}
    {result && <><p className="text-sm text-muted"><Badge>AI-assisted</Badge> {result.summary}</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{result.matches.map(match => {
        const publicBook = books.find(book => book.id === match.book.id)
        const book = publicBook ? { ...match.book, inspection: publicBook.inspection, image: publicBook.image } : match.book
        return <div key={book.id}><MarketBookCard book={book} actions={actions}/><p className="mt-1 text-sm text-muted">{match.reason} {money(match.quote.rent + match.quote.fee)} rental charges.</p></div>
      })}</div></>}
  </section>
}

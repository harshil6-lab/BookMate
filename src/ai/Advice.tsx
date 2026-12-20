import { useEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Action } from '../publicUi'
import { Badge, ErrorState } from '../ui'
import { aiApi, type Finding, type Moderation } from './api'

export function useAiAction<T>() {
  const controller = useRef<AbortController | undefined>(undefined)
  const [result, setResult] = useState<T>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => () => controller.current?.abort(), [])
  async function run(task: (signal: AbortSignal) => Promise<T>) {
    if (controller.current) return
    const active = new AbortController()
    controller.current = active
    setError(''); setBusy(true); setResult(undefined)
    try {
      const value = await task(active.signal)
      if (!active.signal.aborted) setResult(value)
    } catch (error) {
      if (!active.signal.aborted) setError(error instanceof Error ? error.message : 'The AI service is unavailable.')
    } finally {
      if (controller.current === active) { controller.current = undefined; setBusy(false) }
    }
  }
  const stop = () => { controller.current?.abort(); controller.current = undefined; setBusy(false); setError('Analysis stopped.') }
  const reset = () => { controller.current?.abort(); controller.current = undefined; setBusy(false); setError(''); setResult(undefined) }
  return { result, error, busy, run, stop, reset }
}

export function ModerationAdvice({ subject, surface, text }: { subject: string; surface: 'listing' | 'review' | 'community'; text: string }) {
  const action = useAiAction<Moderation>()
  const [source, setSource] = useState('')
  if (!subject) return null
  return <div className="space-y-2 text-sm text-muted">
    {action.busy ? <Action type="button" variant="quiet" onClick={action.stop}>Stop analysis</Action> :
      <Action type="button" variant="quiet" disabled={!text.trim()} onClick={() => {
        setSource(text)
        void action.run(signal => aiApi(subject).moderate(surface, text, signal))
      }}><Sparkles size={15}/> Review text with AI</Action>}
    {action.error && <ErrorState message={action.error}/>}
    {action.result && source === text && <p role="status"><Badge>AI advisory</Badge> {action.result.classification === 'clear' ? 'No issues flagged by this check.' :
      `Flagged for human review: ${action.result.reasons.map(value => value.replaceAll('_', ' ')).join(', ')}.`}</p>}
  </div>
}

export function ConditionAdvice({ subject, rentalId }: { subject: string; rentalId: string }) {
  const action = useAiAction<{ findings: Finding[]; comparison: boolean }>()
  return <div className="rounded-lg border border-rule bg-paper p-3 text-sm text-muted">
    <p>AI can flag visible wear in saved photos. Review the photos yourself before making any return decision.</p>
    {action.busy ? <Action type="button" variant="quiet" onClick={action.stop}>Stop analysis</Action> :
      <Action type="button" variant="quiet" onClick={() => void action.run(signal => aiApi(subject).condition(rentalId, signal))}><Sparkles size={15}/> Analyze saved photos</Action>}
    {action.error && <ErrorState message={action.error}/>}
    {action.result && <div className="space-y-1" role="status"><Badge>AI advisory</Badge><p>{action.result.comparison ? 'Before and after photos reviewed.' : 'One phase of photos reviewed.'}</p>
      {action.result.findings.length ? <div className="grid gap-2 sm:grid-cols-2">{(action.result.comparison ? ['before', 'after'] : [...new Set(action.result.findings.map(item => item.phase))]).map(phase => {
        const observations = action.result!.findings.filter(item => item.phase === phase)
        return <section key={phase}><strong className="capitalize text-forest">{phase}</strong>{observations.length ? <ul className="list-disc pl-5">{observations.map(item => <li key={`${item.type}:${item.image}`}>Image {item.image} · {item.type.replaceAll('_', ' ')} · {item.visibility}</li>)}</ul> : <p>No visible issues flagged.</p>}</section>
      })}</div> : <p>No visible issues flagged.</p>}</div>}
  </div>
}

import { BookOpen, Crown, Landmark } from 'lucide-react'
import type { ReactNode } from 'react'
import { plans } from './finance'
import { money } from './money'

const description = 'text-sm leading-relaxed text-muted'
export const metricText = 'font-editorial text-[clamp(1.4rem,2.9vw,2.15rem)] font-semibold leading-tight tabular-nums [overflow-wrap:anywhere]'
const planIcons = { free: BookOpen, reader: Crown, lender: Landmark }

export function PlanCards({ actions }: { actions: (id: keyof typeof plans) => ReactNode }) {
  return <div className="grid items-stretch gap-3 md:grid-cols-3">{(['free', 'reader', 'lender'] as const).map(id => {
    const plan = plans[id], Icon = planIcons[id]
    return <article key={id} className={`flex min-w-0 flex-col rounded-xl border p-4 sm:p-5 ${id === 'reader' ? 'border-forest/20 bg-mosswash' : id === 'lender' ? 'border-[#dfd2b6] bg-[#fbf4e5]' : 'border-rule bg-white/75'}`}>
      <span className="mb-2 grid size-10 place-items-center rounded-lg border border-forest/15 bg-white/70 text-forest"><Icon size={20}/></span>
      <h3 className="font-editorial text-2xl font-semibold text-forest">{plan.name}</h3><p className={description}>{plan.description}</p>
      <p className="my-3 text-forest"><strong className={metricText}>{money(plan.price)}</strong> <span className={description}>/ month</span></p>
      <ul className="mb-3 flex-1 space-y-1.5 border-t border-forest/15 pt-3 text-sm text-ink">{plan.features.map(item => <li key={item} className="flex gap-2"><span className="shrink-0 text-forest" aria-hidden="true">✓</span>{item}</li>)}</ul>
      {actions(id)}
    </article>
  })}</div>
}

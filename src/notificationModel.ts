import type { Rental } from './rentalLifecycle'
import { labels } from './rentalLifecycle'
import { addDays, dateText } from './listingDetails'
import { daysBetween, inCustody, rentalUrl } from './readerData'
import { blockedBetween, getSettings, type Notice, type NoticeCategory, type RealtimeState } from './realtime'

export function rentalNotices(rentals: Rental[], email: string, today: string): Notice[] {
  const notices: Notice[] = []
  for (const r of rentals) {
    if (r.borrower !== email && r.lender !== email) continue
    const href = rentalUrl(r, email)
    const make = (suffix: string, at: string, category: NoticeCategory, title: string, text: string): Notice => ({
      id: `rental:${r.id}:${suffix}`, title, text: `${r.book.title} · ${text}`, at, href, category,
    })
    for (const [i, event] of r.events.entries()) {
      const note = event.note.toLowerCase()
      if (event.status === 'ACTIVE' && note.includes('extension')) {
        notices.push(make(String(i), event.at, 'Extensions', note.includes('approved') ? 'Extension approved' : note.includes('declined') ? 'Extension declined' : 'Rental extension requested', event.note))
        if (note.includes('sandbox payment')) notices.push(make(`${i}:payment`, event.at, 'Payments', 'Sandbox extension payment recorded', event.note))
      }
      else if (event.status === 'PAID' && !note.includes('mediator') || event.status === 'AWAITING_PAYMENT' && note.includes('payment declined')) notices.push(make(String(i), event.at, 'Payments', event.status === 'PAID' ? 'Sandbox payment recorded' : 'Sandbox payment declined', event.note))
      else if (event.status === 'COMPLETED' && !note.includes('review') && r.settlement !== undefined) {
        if (r.lender === email) notices.push(make(String(i), event.at, 'Payments', 'Sandbox lender settlement recorded', 'The loan is complete. No real funds moved.'))
        if (r.borrower === email && r.refund !== undefined && !r.events.some(e => e.note.toLowerCase().includes('deposit refund'))) notices.push(make(`${i}:refund`, event.at, 'Payments', 'Sandbox deposit refund recorded', 'The loan is complete. No real funds moved.'))
      }
      else if (note.includes('deposit refund') && r.borrower === email) notices.push(make(String(i), event.at, 'Payments', 'Sandbox deposit refund recorded', event.note))
      else if (event.status === 'CANCELLED' && r.borrower === email && (r.cancellationRefund ?? 0) > 0) notices.push(make(String(i), event.at, 'Payments', 'Sandbox cancellation refund recorded', event.note))
      else if (event.status === 'RETURN_REQUESTED' || event.status === 'RETURNED' && !note.includes('deposit refund')) notices.push(make(String(i), event.at, 'Returns', event.status === 'RETURN_REQUESTED' ? 'Return requested' : 'Book marked returned', event.note))
      else if (['REQUESTED', 'ACCEPTED', 'REJECTED', 'READY_FOR_HANDOVER', 'CANCELLED', 'DISPUTED'].includes(event.status)) {
        const titles: Record<string, string> = { REQUESTED: r.lender === email ? 'New rental request' : 'Rental request submitted', ACCEPTED: 'Rental approved', REJECTED: 'Rental declined', READY_FOR_HANDOVER: 'Handover scheduled', CANCELLED: 'Rental cancelled', DISPUTED: 'Rental dispute update' }
        notices.push(make(String(i), event.at, 'Rentals', titles[event.status] ?? labels[event.status], event.note))
      }
    }
    if (r.borrower === email && inCustody(r)) {
      const left = daysBetween(today, r.quote.end)
      if (r.quote.end < today) notices.push(make(`overdue:${r.quote.end}:${today}`, `${today}T08:01:00`, 'Returns', 'Return overdue', `Due ${dateText(r.quote.end)}. Open the rental to arrange your return.`))
      else if (r.quote.end <= addDays(today, 7)) notices.push(make(`due:${r.quote.end}:${today}`, `${today}T08:00:00`, 'Returns', left === 0 ? 'Return due today' : `Return due in ${left} ${left === 1 ? 'day' : 'days'}`, `Scheduled for ${dateText(r.quote.end)}.`))
    }
  }
  return notices
}
export function filterNotices(state: RealtimeState, actor: string, rental: Notice[], canSee: (notice: Notice) => boolean) {
  if (!actor) return []
  const settings = getSettings(state, actor)
  return [...rental, ...(state.alerts[actor] ?? [])].filter(n => !settings.disabled.includes(n.category)
    && (!n.source || !blockedBetween(state, actor, n.source))
    && (!n.thread || !settings.muted.includes(n.thread)) && canSee(n))
    .sort((a, b) => Number(Boolean(b.priority && !settings.read.includes(b.id))) - Number(Boolean(a.priority && !settings.read.includes(a.id))) || Date.parse(b.at) - Date.parse(a.at))
}

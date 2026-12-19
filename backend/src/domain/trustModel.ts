import type { Rental } from './rentalLifecycle.ts'

export type Evidence = { src: string; name: string }
export const conditionChecks = ['Cover & corners', 'Binding & spine', 'Pages present', 'Marks or highlighting', 'Moisture or stains'] as const
export const observations = ['No issue seen', 'Issue observed', 'Not checked'] as const
export type ConditionPhase = 'before' | 'after'
export type Checklist = Record<typeof conditionChecks[number], typeof observations[number]>
export type ConditionInput = { checklist: Checklist; notes: string; photos: Evidence[] }
export type ConditionReport = ConditionInput & { at: string; reportedBy: 'lender' }
export function validateEvidence(photos: readonly Evidence[]) {
  return photos.length <= 3 && photos.every(p => /^data:image\/(?:webp|jpeg|png);base64,[a-z\d+/=]+$/i.test(p.src) && p.src.length <= 5_000_000 && p.name.trim().length > 0)
}
export function recordCondition(input: ConditionInput, at = new Date().toISOString(), validEvidence = validateEvidence): ConditionReport {
  if (!input.notes.trim() || !conditionChecks.every(key => observations.includes(input.checklist[key])) || !conditionChecks.some(key => input.checklist[key] !== 'Not checked') || !validEvidence(input.photos)) {
    throw new Error('Add condition notes, inspect at least one checklist item, and use up to three valid photos.')
  }
  return { checklist: { ...input.checklist }, notes: input.notes.trim().slice(0, 600), photos: input.photos.map(p => ({ ...p, name: p.name.slice(0, 150) })), at, reportedBy: 'lender' }
}

export const disputeCategories = ['Damaged book', 'Missing pages', 'Incorrect book description', 'Late return', 'Non-return', 'Deposit disagreement', 'Payment disagreement', 'Inappropriate user behavior'] as const
export type DisputeCategory = typeof disputeCategories[number]
export const disputeStatuses = ['Submitted', 'Under review', 'Awaiting response', 'Resolved', 'Closed'] as const
export type DisputeStatus = typeof disputeStatuses[number]
export type CaseEvent = { status: DisputeStatus; at: string; note: string; actor: 'Participant' | 'Demo reviewer' | 'Authorized reviewer' }
export type DisputeInput = { rentalId: string; category: DisputeCategory; description: string; evidence: Evidence[] }
export type Dispute = DisputeInput & { id: string; reporter: string; holdsRental: boolean; timeline: CaseEvent[] }
export const caseStatus = (item: Dispute) => item.timeline[item.timeline.length - 1].status
export const participant = (rental: Rental, email: string) => Boolean(email && (rental.borrower === email || rental.lender === email))
export const canReadCase = (item: Dispute, rental: Rental | undefined, email: string) => Boolean(email && (item.reporter === email || (rental?.id === item.rentalId && participant(rental, email))))
export const terminalCase = (item: Dispute) => ['Resolved', 'Closed'].includes(caseStatus(item))
export function fileCase(input: DisputeInput, rental: Rental, reporter: string, existing: Dispute[], holdsRental: boolean, id: string, at = new Date().toISOString(), validEvidence = validateEvidence): Dispute {
  if (!participant(rental, reporter) || rental.id !== input.rentalId) throw new Error('Choose a rental linked to your account.')
  if (existing.some(item => item.rentalId === rental.id && !terminalCase(item))) throw new Error('This rental already has an open case. Open that case to follow its progress.')
  if (!disputeCategories.includes(input.category) || input.description.trim().length < 8 || !validEvidence(input.evidence)) throw new Error('Choose a category, describe what happened in at least eight characters, and use up to three valid attachments.')
  return { ...input, id, reporter, holdsRental, description: input.description.trim().slice(0, 1400), evidence: input.evidence.map(p => ({ ...p, name: p.name.slice(0, 150) })),
    timeline: [{ status: 'Submitted', at, note: 'Case submitted for review.', actor: 'Participant' }] }
}
export const reviewerActions: Record<DisputeStatus, DisputeStatus[]> = {
  Submitted: ['Under review'], 'Under review': ['Awaiting response', 'Resolved'], 'Awaiting response': [], Resolved: ['Closed'], Closed: [],
}
export function advanceCase(item: Dispute, status: DisputeStatus, note: string, actor: CaseEvent['actor'], at = new Date().toISOString()): Dispute {
  const previous = caseStatus(item)
  if (actor === 'Participant' ? (previous !== 'Awaiting response' || status !== 'Under review') : !reviewerActions[previous].includes(status)) throw new Error('That action is not available in this case status.')
  if (note.trim().length < 8) throw new Error('Add a note of at least eight characters.')
  return { ...item, timeline: [...item.timeline, { status, note: note.trim().slice(0, 1400), actor, at }] }
}

export const scorePolicy = { version: 'bookloop-demo-v1', minimumCompleted: 3, timelinessWeight: 60, ratingWeight: 40 } as const
export const mutualReviewsPublished = (rental: Rental) => Boolean(rental.reviews.borrower && rental.reviews.lender)
export function trustSummary(rentals: readonly Rental[], email: string) {
  const mine = rentals.filter(rental => participant(rental, email))
  const completed = mine.filter(r => r.status === 'COMPLETED')
  const returns = mine.filter(r => r.borrower === email && r.returnedOn).sort((a, b) => (b.returnedOn ?? '').localeCompare(a.returnedOn ?? ''))
  const onTime = returns.filter(r => r.returnedOn! <= r.quote.end).length
  const ratings = completed.filter(mutualReviewsPublished)
  const borrower = ratings.flatMap(r => r.borrower === email ? [r.reviews.lender!.rating] : [])
  const lender = ratings.flatMap(r => r.lender === email ? [r.reviews.borrower!.rating] : [])
  const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
  const all = mean([...borrower, ...lender])
  const timeWeight = returns.length ? scorePolicy.timelinessWeight : 0
  const ratingWeight = all !== null ? scorePolicy.ratingWeight : 0
  const weight = timeWeight + ratingWeight
  const score = completed.length < scorePolicy.minimumCompleted || !weight ? null :
    Math.round(((timeWeight ? onTime / returns.length * 100 * timeWeight : 0) + (all === null ? 0 : all / 5 * 100 * ratingWeight)) / weight)
  return { completed: completed.length, returns, onTime, borrowerRating: mean(borrower), lenderRating: mean(lender), borrowerReviews: borrower.length, lenderReviews: lender.length, score,
    condition: mine.filter(r => r.condition?.before || r.condition?.after || r.verification) }
}

// Future API: compute the versioned projection from server-validated rental events and authenticated actors.
// The client must never submit its own score or treat this mock projection as an authorization decision.
export interface TrustProfileService {
  readOwnProfile(signal?: AbortSignal): Promise<{ policyVersion: string; profile: ReturnType<typeof trustSummary>; verification: 'Unverified' | 'Verified' }>
}

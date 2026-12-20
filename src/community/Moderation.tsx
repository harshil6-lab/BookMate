import { useState } from 'react'
import type { Report } from '../../backend/src/domain/community'
import { Action, ActionLink, Field } from '../publicUi'
import { Badge, Empty } from '../ui'
import { editorial, paperCard, secondary, showPath, type SocialProps } from '../CommunityPosts'

export function Moderation({ social, club, personal }: { social: SocialProps; club: string; personal: boolean }) {
  const [filter, setFilter] = useState('Open')
  const items = personal ? social.state.reports : social.queue?.items ?? []
  const reports = items.filter(report => personal || filter === 'All' || report.state === filter)
  const group = social.state.clubs.find(item => item.id === club)
  const authorized = club ? group?.host === social.viewer || group?.roles?.[social.viewer] === 'moderator' || social.staff : social.staff
  if (!personal && !authorized) return <Empty title="Moderator access required"><p>Only authorized moderators can open this queue.</p></Empty>
  return <div className="space-y-4">
    <h1 className={editorial}>{personal ? 'My reports and appeals' : 'Moderation queue'}</h1>
    {!personal && <div className="flex flex-wrap gap-1" aria-label="Report status">{['Open', 'Hidden', 'All'].map(status =>
      <Action key={status} variant={status === filter ? 'primary' : 'secondary'} aria-pressed={status === filter} onClick={() => setFilter(status)}>{status}</Action>)}</div>}
    {reports.length ? reports.map(report => <Case key={report.id} report={report} social={social} personal={personal}/>) : <Empty title="No reports in this view"><p>Choose another status to see earlier reports.</p></Empty>}
    {!personal && social.queue?.cursor && <Action onClick={() => void social.loadQueue(club || undefined, social.queue?.cursor)}>Load more reports</Action>}
  </div>
}

function Case({ report, social, personal }: { report: Report; social: SocialProps; personal: boolean }) {
  const [reason, setReason] = useState('')
  const canReview = !personal && report.from !== social.viewer && report.author !== social.viewer
  const canAppeal = personal && report.author === social.viewer && report.state === 'Hidden' && !report.appeal
  async function decide(decision: string) {
    if (reason.trim() && await social.command({ kind: 'moderate', id: report.id, decision, reason: reason.trim() })) setReason('')
  }
  return <article className={`${paperCard} space-y-2 p-4`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className={editorial}>{report.comment ? 'Comment report' : 'Post report'}</h2><Badge>{report.state}</Badge></div>
    <p className={secondary}>{report.reason}</p>
    {report.content && <p className="whitespace-pre-wrap rounded-lg bg-paper p-3 text-sm text-ink [overflow-wrap:anywhere]">{report.content}</p>}
    {report.state !== 'Hidden' && <ActionLink href={showPath('post', report.post)}>Open discussion</ActionLink>}
    {report.appeal && <p className={secondary}>Appeal · {report.appeal}{report.appealResolution && ` · ${report.appealResolution}`}</p>}
    {report.advisory?.length ? <p className={secondary}>AI advice · {report.advisory.join(' · ')}</p> : null}
    {report.audit?.length ? <ol className={`list-inside list-disc ${secondary}`}>{report.audit.map((entry, index) => <li key={index}>{entry.decision} · {new Date(entry.at).toLocaleString()} · {entry.reason}</li>)}</ol> : null}
    {(canReview || canAppeal) && <Field id={`case-reason-${report.id}`} label={canAppeal ? 'Appeal reason' : 'Review reason'} required maxLength={600} value={reason} onChange={e => setReason(e.target.value)}/>}
    <div className="flex flex-wrap gap-2">
      {canAppeal && <Action disabled={!reason.trim() || social.busy} onClick={() => void decide('appeal')}>Submit appeal</Action>}
      {canReview && <>
        <Action variant="secondary" disabled={!reason.trim() || social.busy} onClick={() => void decide('analysis')}>Request AI advice</Action>
        {report.state === 'Open' && <><Action disabled={!reason.trim() || social.busy} onClick={() => void decide('Hidden')}>Hide content</Action><Action variant="secondary" disabled={!reason.trim() || social.busy} onClick={() => void decide('Dismissed')}>Dismiss report</Action></>}
        {report.state === 'Hidden' && <><Action variant="secondary" disabled={!reason.trim() || social.busy} onClick={() => void decide('Restored')}>Restore content</Action>
          {report.appeal && !report.appealResolution && <Action variant="secondary" disabled={!reason.trim() || social.busy} onClick={() => void decide('Upheld')}>Uphold decision</Action>}
        </>}
      </>}
    </div>
  </article>
}

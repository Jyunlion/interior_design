import { useState } from 'react'
import { Link } from 'react-router'
import { errorMessage, intakeApi, leadApi } from '../../api/client.ts'
import type { ClientIntake, Lead, PortfolioLink } from '../../api/types.ts'
import { recordTodoReminder } from '../../lib/clientTodoReminders.ts'
import { daysAwaitingDesigner, meetingStage, meetingText } from '../../lib/clientIntakes.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { leadAction } from '../../lib/leadActions.ts'
import { leadDetails, leadIdleText, leadStepLabels, leadTitle } from '../../lib/leads.ts'
import { sentText } from '../../lib/portfolio.ts'
import { lineShareUrl, shareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import FirstMeetingLink from './FirstMeetingLink.tsx'
import IntakeDetails from './IntakeDetails.tsx'
import MeetingForm from './MeetingForm.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'

type Props = { lead: Lead; intake?: ClientIntake; portfolio?: PortfolioLink; open: boolean; onChanged: () => void }

function LeadActionButton({ lead, portfolio, onReminded }: { lead: Lead; portfolio?: PortfolioLink; onReminded: () => void }) {
  const action = leadAction(lead, portfolio && shareUrl(portfolio.token))
  if ('to' in action) {
    return (
      <Link className={`button button--small ${lead.waitingFor === 'designer' ? 'button--primary' : 'button--secondary'}`} to={action.to}>
        {action.label}
      </Link>
    )
  }
  return (
    <a className="button button--line button--small" href={lineShareUrl(action.message)} target="_blank" rel="noreferrer" onClick={action.records ? onReminded : undefined}>
      {action.label}
    </a>
  )
}

function PauseForm({ lead, onPaused, onCancel }: { lead: Lead; onPaused: () => void; onCancel: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function store(): Promise<boolean> {
    setBusy(true)
    try {
      await leadApi.pause(lead.kind, lead.id, reason.trim())
      onPaused()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: reason, what: `${leadTitle(lead)}暫不進行的原因`, save: store })

  return (
    <form ref={form} className="stack lead-row__pause" onSubmit={submit} aria-label={`暫不進行：${leadTitle(lead)}`}>
      <label className="field">
        <span>原因（選填，只有你看得到）</span>
        <input className="input" value={reason} maxLength={100} placeholder="例：預算不夠、先緩一緩" onChange={(e) => setReason(e.target.value)} />
      </label>
      {lead.kind === 'case' && <p className="hint">案件會移到「已封存案件」，隨時可以恢復。</p>}
      <ErrorText message={error} />
      <div className="button-row">
        <button type="submit" className="button button--secondary button--small" disabled={busy}>
          確定暫不進行
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

function LeadRow({ lead, intake, portfolio, open, onChanged }: Props) {
  const [pausing, setPausing] = useState(false)
  const [arranging, setArranging] = useState(false)
  const [error, setError] = useState('')
  const title = leadTitle(lead)
  const answered = lead.step === 'intake_submitted' ? intake : undefined
  const today = todayInTaipei()
  const meeting = answered ? meetingStage(answered, today) : 'none'
  const details = leadDetails(meeting === 'ahead' ? { ...lead, nextAppointment: undefined } : lead)
  const waitedDays = answered && meeting === 'none' ? daysAwaitingDesigner(answered, today) : 0

  async function recordReminder() {
    try {
      await (lead.reminder ? recordTodoReminder(lead.id, lead.reminder) : intakeApi.recordReminder(lead.id))
      setError('')
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <li className={`group__item lead-row lead-row--${lead.waitingFor}`}>
      <div className="lead-row__head">
        {lead.kind === 'case' ? (
          <Link className="group__title lead-row__name" to={`/cases/${lead.id}`}>
            {title}
          </Link>
        ) : (
          <span className="group__title lead-row__name">{title}</span>
        )}
        <span className={`badge${lead.waitingFor === 'designer' ? ' badge--attention' : ''}`}>{meeting === 'ahead' ? '約好了' : lead.waitingFor === 'designer' ? '換你處理' : '等對方'}</span>
      </div>
      <span>
        {leadStepLabels[lead.step]}・
        {answered && meeting !== 'none' ? (
          <span className="lead-row__meeting">
            {meetingText(answered)}
            {meeting === 'passed' && '，見過了嗎？選下一步'}
          </span>
        ) : (
          <span className={lead.stale || waitedDays > 0 ? 'text-warning lead-row__stale' : undefined}>{waitedDays > 0 ? `已等你 ${waitedDays} 天` : leadIdleText(lead)}</span>
        )}
      </span>
      {details.length > 0 && <span className="muted">{details.join('・')}</span>}
      {portfolio && <span className="muted">{sentText(portfolio)}</span>}
      <ErrorText message={error} />
      {arranging && answered ? (
        <MeetingForm intake={answered} onSaved={() => { setArranging(false); onChanged() }} onCancel={() => setArranging(false)} />
      ) : pausing ? (
        <PauseForm lead={lead} onPaused={onChanged} onCancel={() => setPausing(false)} />
      ) : (
        <div className="lead-row__actions">
          <LeadActionButton lead={lead} portfolio={portfolio} onReminded={() => void recordReminder()} />
          {answered && meeting === 'none' && <FirstMeetingLink intake={answered} />}
          {answered && (
            <Link className="button button--secondary button--small" to={`/cases/new?intake=${lead.id}&then=estimate`} aria-label={`建案抓概算：${title}`}>
              建案抓概算
            </Link>
          )}
          {answered && (
            <button type="button" className="button button--secondary button--small" aria-label={`${meeting === 'none' ? '約好了' : '改見面時間'}：${title}`} onClick={() => setArranging(true)}>
              {meeting === 'none' ? '約好了' : '改見面時間'}
            </button>
          )}
          <button type="button" className="button button--quiet button--small" aria-label={`暫不進行：${title}`} onClick={() => setPausing(true)}>
            暫不進行
          </button>
        </div>
      )}
      {intake && <IntakeDetails intake={intake} open={open} onChanged={onChanged} />}
    </li>
  )
}

export default LeadRow

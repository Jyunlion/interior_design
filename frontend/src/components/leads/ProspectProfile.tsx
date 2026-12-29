import { useState } from 'react'
import { Link } from 'react-router'
import { intakeApi } from '../../api/intakes.ts'
import type { ClientIntake, Lead } from '../../api/types.ts'
import { intakeMessage, intakeStatus } from '../../lib/clientIntakes.ts'
import { mapHref, telHref } from '../../lib/contactLinks.ts'
import { formatNearDate, formatNearDateTime, todayInTaipei } from '../../lib/format.ts'
import { halfYearPath } from '../../lib/halfYear.ts'
import type { LeadActionView } from '../../lib/leadActions.ts'
import { rowKey, tryNextCasePath } from '../../lib/nextCase.ts'
import { profileGroups, type Prospect, type ProspectEvent, prospectDetails, prospectHistory, prospectStage, prospectSteps, stepsDone } from '../../lib/prospects.ts'
import { copyText, shareUrl } from '../../lib/share.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import OpenedForm from '../OpenedForm.tsx'
import ShareActions from '../ShareActions.tsx'
import { ProspectNote } from './IntakeTextForm.tsx'
import MeetingAnswers from './MeetingAnswers.tsx'
import ProspectFacts from './ProspectFacts.tsx'
import ProspectPhotos from './ProspectPhotos.tsx'
import { useProspectActions } from './useProspectActions.tsx'
import { errorMessage } from '../../api/request.ts'
import { movingText } from '../../lib/appointments.ts'
import { formatDay } from '../../lib/dateText.ts'

function StepTape({ lead }: { lead: Lead }) {
  const done = stepsDone(lead)
  return (
    <ol className="prospect-steps" aria-label="談到哪裡">
      {prospectSteps.map((name, index) => (
        <li key={name} className={index < done ? 'prospect-steps__done' : undefined} aria-current={index === done ? 'step' : undefined}>
          {name}
        </li>
      ))}
    </ol>
  )
}

function StageHead({ prospect: { lead, paused, intake } }: { prospect: Prospect }) {
  if (!lead) {
    return <p className="muted">{paused ? '暫不進行' : intake && intakeStatus(intake).text}</p>
  }
  const { text, wait, late } = prospectStage({ lead, intake }, todayInTaipei())
  const details = prospectDetails({ lead, intake })
  return (
    <div className="prospect-head">
      <StepTape lead={lead} />
      <p className="prospect-head__stage">
        <strong>{text}</strong> <span className={late ? 'text-warning' : 'muted'}>{wait}</span>
      </p>
      {details.length > 0 && <p className="muted">{details.join('・')}</p>}
    </div>
  )
}

function LineText({ step }: { step: LeadActionView | null }) {
  const [copied, setCopied] = useState('')
  if (!step || 'to' in step) {
    return null
  }
  return (
    <section className="prospect-line" aria-label="要傳的 LINE">
      <p className="pre-wrap">{step.message}</p>
      <button type="button" className="button button--quiet button--small" onClick={() => void copyText(step.message).then((done) => setCopied(done ? step.message : ''))}>
        {copied === step.message ? '已複製' : '複製文字'}
      </button>
    </section>
  )
}

function SurveyLink({ intake, sentByMain, onChanged }: { intake: ClientIntake; sentByMain: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function disable() {
    setBusy(true)
    try {
      await intakeApi.disable(intake.id)
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <details>
      <summary>需求調查連結</summary>
      <div className="stack">
        <ErrorText message={error} />
        <ShareActions
          token={intake.token}
          tracked={false}
          title={intake.submittedAt ? '對方建案前都能再修改' : '傳給對方填寫'}
          message={intakeMessage(intake.label, shareUrl(intake.token), intake.portfolio && shareUrl(intake.portfolio.token))}
          previewLabel="預覽對方畫面"
          lineTone={sentByMain ? 'elsewhere' : 'secondary'}
          onRevoke={busy ? undefined : () => void disable()}
        />
      </div>
    </details>
  )
}

function eventDay(at: string): string {
  return at.endsWith('T00:00:00+08:00') ? formatNearDate(at) : formatNearDateTime(at)
}

function HistoryPart({ title, events }: { title: string; events: ProspectEvent[] }) {
  if (events.length === 0) {
    return null
  }
  return (
    <section className="prospect-history" aria-label={title}>
      <h4 className="prospect-history__title">{title}</h4>
      <ol>
        {events.map(({ at, text }) => (
          <li key={`${at}-${text}`}>
            <time dateTime={at}>{eventDay(at)}</time>
            <span>{text}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

type Props = { prospect: Prospect; headed: boolean; onChanged: () => void }

function ProspectProfile({ prospect, headed, onChanged }: Props) {
  const { name, lead, intake } = prospect
  const { step, main, menu, form, message, openMeeting } = useProspectActions({ prospect, onChanged })
  const phone = lead?.phone || intake?.phone || ''
  const address = lead?.address || intake?.address || ''
  const groups = profileGroups(prospect)
  const history = prospectHistory(prospect, todayInTaipei())
  const caseId = lead?.kind === 'case' ? lead.id : null
  const meeting = lead?.nextAppointment
  const canArrange = lead?.step === 'intake_submitted'
  return (
    <section className="prospect-profile" data-tab-content aria-label={name}>
      {headed && <h2 className="prospect-profile__name">{name}</h2>}
      <StageHead prospect={prospect} />
      {(phone || address) && (
        <div className="prospect-contact">
          {phone && (
            <a className="button button--secondary button--small" href={telHref(phone)} aria-label={`撥打 ${phone}`}>
              撥打 {phone}
            </a>
          )}
          {address && (
            <a className="button button--secondary button--small" href={mapHref(address)} target="_blank" rel="noreferrer" aria-label={`地圖：${address}`}>
              地圖
            </a>
          )}
        </div>
      )}
      {form && <OpenedForm label={`更多：${name}`}>{form}</OpenedForm>}
      {message}
      <LineText step={step} />
      {intake && <ProspectPhotos key={intake.id} intake={intake} />}
      {lead && lead.step !== 'intake_waiting' && (
        <ul className="group prospect-fit" aria-label="接得下嗎">
          {[
            { to: halfYearPath(rowKey(lead)), ask: '這位想幾月開工？看那幾個月滿不滿' },
            { to: tryNextCasePath(rowKey(lead)), ask: '接了這案，現金撐得住嗎？' },
          ].map(({ to, ask }) => (
            <li key={to}>
              <Link className="group__link" to={to}>
                <span className="group__title">{ask}</span>
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {groups.map(({ title, facts }) => (
        <section key={title} aria-label={title}>
          <h3 className="section-title">{title}</h3>
          <ProspectFacts facts={facts} />
        </section>
      ))}
      {(canArrange || meeting || caseId !== null || intake) && (
        <section className="prospect-meeting" aria-label="見面與筆記">
          <h3 className="section-title">見面與筆記</h3>
          {(meeting || canArrange) && (
            <div className="prospect-meeting__when">
              <span>{meeting ? `${[formatDay(meeting.startsOn), meeting.startsAt].filter(Boolean).join(' ')} ${meeting.title}` : lead?.metOn ? `${formatDay(lead.metOn)}見過` : intake?.meetingMoving ? `${formatDay(intake.meetingOn ?? '')}的見面，${movingText}` : '還沒約'}</span>
              {canArrange && !form && (
                <button type="button" className="button button--secondary button--small" onClick={openMeeting}>
                  {meeting || lead?.metOn ? '改見面時間' : '約好了，記時間'}
                </button>
              )}
            </div>
          )}
          {intake && <ProspectNote key={intake.id} intake={intake} onSaved={onChanged} />}
          {caseId !== null && <MeetingAnswers caseId={caseId} />}
        </section>
      )}
      {history.agreed.length + history.happened.length > 0 && (
        <section aria-label="往來紀錄">
          <h3 className="section-title">往來紀錄</h3>
          <HistoryPart title="約定" events={history.agreed} />
          <HistoryPart title="發生" events={history.happened} />
        </section>
      )}
      {lead?.kind === 'intake' && intake && <SurveyLink intake={intake} sentByMain={lead.action.kind === 'send_intake'} onChanged={onChanged} />}
      {(main || menu) && (
        <ActionBar>
          {menu}
          {main}
        </ActionBar>
      )}
    </section>
  )
}

export default ProspectProfile

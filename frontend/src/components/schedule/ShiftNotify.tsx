import { type ReactNode, type RefObject, useState } from 'react'
import { api } from '../../api/client.ts'
import { rememberDatesTold } from '../../api/crewWeek.ts'
import { crewShiftApi } from '../../api/crewShift.ts'
import type { ShiftedCrewVisit, ShiftNotice } from '../../api/types.ts'
import { sameDates, shortRange } from '../../lib/crewDateChange.ts'
import { type CrewToTell, crewsToTell, withCurrentVisits } from '../../lib/crewShift.ts'
import { messageWithLink } from '../../lib/share.ts'
import { clientRowText, shiftClientMessage } from '../../lib/shiftClientMessage.ts'
import { crewShiftMessage } from '../../lib/shiftMessages.ts'
import { clientKey, leftToTell } from '../../lib/shiftNotices.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { type Needed, useLoaded } from '../../lib/useLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import ShiftMisfits from './ShiftMisfits.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'
import { formatDayRange } from '../../lib/dateText.ts'

type Props = { notice: ShiftNotice; today: string; typing: RefObject<HTMLElement | null>; onChanged: () => void; onTold: () => void; onClose: () => void }

const notRecorded = '「已傳」沒記到，下次打開還會列出來。'

function olderDatesNote(visits: ShiftedCrewVisit[]): string {
  const older = visits.find(({ dateChange, movedFrom }) => dateChange && !sameDates(dateChange, movedFrom))
  return older?.dateChange ? `訊息寫原本 ${shortRange(older.dateChange)}，是師傅最後知道的日期` : ''
}

function ShiftNotify({ notice, today, typing, onChanged, onTold, onClose }: Props) {
  const { caseId } = notice
  const [sent, setSent] = useState(notice.sent)
  const [tokens, setTokens] = useState<Record<number, string>>({})
  const [prepared, setPrepared] = useState('')
  const [clientMessage, setClientMessage] = useState('')
  const [busy, setBusy] = useState('')
  const [undone, setUndone] = useState(false)
  const [error, setError] = useState('')
  const current = useLoaded(`shift-visits:${caseId}:${notice.key}`, () => casePageApi.listCaseSchedule(caseId))
  const visits = (current.value ? withCurrentVisits(notice.visits, current.value) : notice.visits).map((visit) => ({ ...visit, shareToken: visit.shareToken || tokens[visit.id] || '' }))
  const crews = crewsToTell(visits)
  const left = leftToTell({ visits, finishChange: notice.finishChange, sent })
  const next = crews.find(({ key, confirmed }) => !confirmed && !sent.includes(key))?.key ?? clientKey

  useUnsavedEdit({ dirty: clientMessage !== prepared && !sent.includes(clientKey), what: '給業主的訊息', element: typing, notSent: true })

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key)
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy('')
  }

  function markSent(key: string) {
    if (sent.includes(key)) {
      return
    }
    setSent([...sent, key])
    setError('')
    crewShiftApi.told(caseId, notice.key, key).then(onTold, () => setError(notRecorded))
  }

  const skipRest = () =>
    run('skip', async () => {
      await crewShiftApi.done(caseId, notice.key)
      onTold()
      onClose()
    })

  const undo = () =>
    run('undo', async () => {
      await crewShiftApi.undo(caseId, notice.key)
      setUndone(true)
      onChanged()
    })

  const linkCrew = ({ key, visits: own }: CrewToTell) =>
    run(key, async () => {
      const missing = own.filter(({ shareToken }) => !shareToken)
      const links = await Promise.all(missing.map(({ id }) => casePageApi.crewAssignmentLink(id)))
      setTokens((known) => ({ ...known, ...Object.fromEntries(missing.map(({ id }, index) => [id, links[index].token])) }))
    })

  const prepareClient = () =>
    run(clientKey, async () => {
      const [link, caseData, assignments, todos] = await Promise.all([casePageApi.progressLink(caseId), casePageApi.getCase(caseId), casePageApi.listCaseSchedule(caseId), api.clientTodos(caseId)])
      const message = messageWithLink(shiftClientMessage({ caseData, notice, assignments, todos, today }), link.token)
      setPrepared(message)
      setClientMessage(message)
    })

  if (undone) {
    return (
      <>
        <p className="notice notice--done" role="status">
          ✓ 已復原，日期都改回來了
        </p>
        <button type="button" className="button button--primary button--block" onClick={onClose}>
          好
        </button>
      </>
    )
  }

  return (
    <>
      <div className="notice notice--done notice--action" role="status">
        <span>
          ✓ {notice.caseName}已改 {notice.visits.length} 組的日期
        </span>
        {sent.length === 0 && (
          <button type="button" className="button button--quiet button--small" disabled={busy !== ''} onClick={() => void undo()}>
            復原
          </button>
        )}
      </div>
      <ErrorText message={error} />
      <section ref={typing} className="shift-group" aria-label="通知名單">
        <h3>
          通知名單 <span className="muted">{left > 0 ? `還有 ${left} 位沒傳` : '都通知了'}</span>
        </h3>
        <ul className="group">
          {crews.map((crew) => (
            <NotifyRow
              key={crew.key}
              title={[crew.visits.map(({ trade }) => trade).join('、'), crew.visits[0].crewName].filter(Boolean).join('・')}
              details={crew.visits.map(({ startsOn, endsOn }) => formatDayRange(startsOn, endsOn))}
              note={crew.confirmed ? '' : olderDatesNote(crew.visits)}
              done={crew.confirmed ? '師傅已確認' : sent.includes(crew.key) ? '已傳' : ''}
              who={crew.who}
              message={crew.visits.every(({ shareToken }) => shareToken) ? crewShiftMessage(crew.visits) : ''}
              needs={[current]}
              lead={next === crew.key}
              busy={busy !== ''}
              onPrepare={() => void linkCrew(crew)}
              onSent={() => {
                rememberDatesTold(...crew.visits)
                markSent(crew.key)
              }}
            />
          ))}
          <NotifyRow
            title="業主"
            details={[clientRowText(notice)]}
            done={sent.includes(clientKey) ? '已傳' : ''}
            who="業主"
            message={clientMessage}
            needs={[]}
            lead={next === clientKey}
            busy={busy !== ''}
            prepare="寫好訊息"
            onPrepare={() => void prepareClient()}
            onSent={() => markSent(clientKey)}
          >
            {prepared && (
              <label className="field shift-notify__message">
                <span>給業主的訊息</span>
                <textarea className="input" rows={7} value={clientMessage} onChange={(event) => setClientMessage(event.target.value)} />
              </label>
            )}
          </NotifyRow>
        </ul>
      </section>
      <ShiftMisfits appointments={notice.appointments} deliveries={notice.deliveries} caseId={caseId} />
      {left > 0 && (
        <button
          type="button"
          className="button button--quiet button--small shift-skip"
          disabled={busy !== ''}
          onClick={() => void skipRest()}
        >
          其他的不用傳
        </button>
      )}
    </>
  )
}

type RowProps = { title: string; details: string[]; note?: string; prepare?: string; children?: ReactNode; done: string; who: string; message: string; needs: Needed[]; lead: boolean; busy: boolean; onPrepare: () => void; onSent: () => void }

function NotifyRow({ title, details, note, prepare = '產生連結', children, done, who, message, needs, lead, busy, onPrepare, onSent }: RowProps) {
  const tone = (leading: string) => `button button--small ${lead ? leading : 'button--secondary'}`
  return (
    <li className="shift-notify">
      <span className="group__main">
        <span className="group__title">{title}</span>
        {details.map((detail) => (
          <span key={detail} className="muted">
            {detail}
          </span>
        ))}
        {note && <span className="shift-notify__note">{note}</span>}
        {done && <span className="reminder-done">✓ {done}</span>}
      </span>
      {message ? (
        <LineShareLink className={tone('button--line')} message={message} needs={needs} label={`${done ? '再傳' : '傳 LINE'}給${who}`} onShared={onSent}>
          {done ? '再傳' : '傳 LINE'}
        </LineShareLink>
      ) : (
        <button type="button" className={tone('button--primary')} disabled={busy} aria-label={`${prepare}給${who}`} onClick={onPrepare}>
          {prepare}
        </button>
      )}
      {children}
    </li>
  )
}

export default ShiftNotify

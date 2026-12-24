import { useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import { crewShiftApi } from '../../api/crewShift.ts'
import type { FinishChange } from '../../api/types.ts'
import { type CrewToTell, crewsToTell, withCurrentVisits } from '../../lib/crewShift.ts'
import { finishDelayMessage } from '../../lib/finishNotice.ts'
import { formatDay, formatDayRange } from '../../lib/schedule.ts'
import { messageWithLink } from '../../lib/share.ts'
import { crewShiftMessage } from '../../lib/shiftMessages.ts'
import { clientKey, forgetShiftNotice, keepShiftNotice, leftToTell, type ShiftNotice } from '../../lib/shiftNotices.ts'
import { type Needed, useLoaded } from '../../lib/useLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import ShiftMisfits from './ShiftMisfits.tsx'

type Props = { notice: ShiftNotice; today: string; onChanged: () => void; onClose: () => void }

function ShiftNotify({ notice, today, onChanged, onClose }: Props) {
  const { caseId } = notice
  const [sent, setSent] = useState(notice.sent)
  const [tokens, setTokens] = useState<Record<number, string>>({})
  const [clientMessage, setClientMessage] = useState('')
  const [busy, setBusy] = useState('')
  const [undone, setUndone] = useState(false)
  const [error, setError] = useState('')
  const current = useLoaded(`shift-visits:${caseId}:${notice.key}`, () => api.listCaseSchedule(caseId))
  const visits = (current.value ? withCurrentVisits(notice.visits, current.value) : notice.visits).map((visit) => ({ ...visit, shareToken: visit.shareToken || tokens[visit.id] || '' }))
  const crews = crewsToTell(visits)
  const left = leftToTell({ visits, finishChange: notice.finishChange, sent })
  const next = crews.find(({ key, confirmed }) => !confirmed && !sent.includes(key))?.key ?? clientKey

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
    const told = sent.includes(key) ? sent : [...sent, key]
    setSent(told)
    if (leftToTell({ visits, finishChange: notice.finishChange, sent: told }) > 0) {
      keepShiftNotice({ ...notice, visits, sent: told })
    } else {
      forgetShiftNotice(caseId)
    }
  }

  const undo = () =>
    run('undo', async () => {
      await crewShiftApi.undo(caseId, notice.key)
      forgetShiftNotice(caseId)
      setUndone(true)
      onChanged()
    })

  const linkCrew = ({ key, visits: own }: CrewToTell) =>
    run(key, async () => {
      const missing = own.filter(({ shareToken }) => !shareToken)
      const links = await Promise.all(missing.map(({ id }) => api.crewAssignmentLink(id)))
      setTokens((known) => ({ ...known, ...Object.fromEntries(missing.map(({ id }, index) => [id, links[index].token])) }))
    })

  const prepareClient = (change: FinishChange) =>
    run(clientKey, async () => {
      const [link, caseData, assignments] = await Promise.all([api.progressLink(caseId), api.getCase(caseId), api.listCaseSchedule(caseId)])
      setClientMessage(messageWithLink(finishDelayMessage(caseData, change, assignments, today), link.token))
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
      <section className="shift-group" aria-label="通知名單">
        <h3>
          通知名單 <span className="muted">{left > 0 ? `還有 ${left} 位沒傳` : '都通知了'}</span>
        </h3>
        <ul className="group">
          {crews.map((crew) => (
            <NotifyRow
              key={crew.key}
              title={[crew.visits.map(({ trade }) => trade).join('、'), crew.visits[0].crewName].filter(Boolean).join('・')}
              details={crew.visits.map(({ startsOn, endsOn }) => formatDayRange(startsOn, endsOn))}
              done={crew.confirmed ? '師傅已確認' : sent.includes(crew.key) ? '已傳' : ''}
              who={crew.who}
              message={crew.visits.every(({ shareToken }) => shareToken) ? crewShiftMessage(crew.visits) : ''}
              needs={[current]}
              lead={next === crew.key}
              busy={busy !== ''}
              onPrepare={() => void linkCrew(crew)}
              onSent={() => markSent(crew.key)}
            />
          ))}
          {notice.finishChange && (
            <NotifyRow
              title="業主"
              details={[`預計完工改到 ${formatDay(notice.finishChange.toOn)}`]}
              done={sent.includes(clientKey) ? '已傳' : ''}
              who="業主"
              message={clientMessage}
              needs={[]}
              lead={next === clientKey}
              busy={busy !== ''}
              onPrepare={() => notice.finishChange && void prepareClient(notice.finishChange)}
              onSent={() => markSent(clientKey)}
            />
          )}
        </ul>
      </section>
      <ShiftMisfits appointments={notice.appointments} deliveries={notice.deliveries} caseId={caseId} />
      {left > 0 && (
        <button
          type="button"
          className="button button--quiet button--small shift-skip"
          onClick={() => {
            forgetShiftNotice(caseId)
            onClose()
          }}
        >
          其他的不用傳
        </button>
      )}
    </>
  )
}

type RowProps = { title: string; details: string[]; done: string; who: string; message: string; needs: Needed[]; lead: boolean; busy: boolean; onPrepare: () => void; onSent: () => void }

function NotifyRow({ title, details, done, who, message, needs, lead, busy, onPrepare, onSent }: RowProps) {
  const tone = `button button--small ${lead ? 'button--line' : 'button--secondary'}`
  return (
    <li className="shift-notify">
      <span className="group__main">
        <span className="group__title">{title}</span>
        {details.map((detail) => (
          <span key={detail} className="muted">
            {detail}
          </span>
        ))}
        {done && <span className="reminder-done">✓ {done}</span>}
      </span>
      {message ? (
        <LineShareLink className={tone} message={message} needs={needs} label={`${done ? '再傳' : '傳 LINE'}給${who}`} onShared={onSent}>
          {done ? '再傳' : '傳 LINE'}
        </LineShareLink>
      ) : (
        <button type="button" className={tone} disabled={busy} aria-label={`產生連結給${who}`} onClick={onPrepare}>
          產生連結
        </button>
      )}
    </li>
  )
}

export default ShiftNotify

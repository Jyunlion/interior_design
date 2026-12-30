import { useState } from 'react'
import { leftoverVisitsApi } from '../../api/leftoverVisits.ts'
import type { LeftoverVisit, LeftoverVisits } from '../../api/types.ts'
import { calledOffMessage, calledOffStatus, keptRecordsText, needsNotice, visitName } from '../../lib/leftoverVisits.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import '../../styles/leftover-visits.css'
import { errorMessage } from '../../api/request.ts'
import { formatDayRange } from '../../lib/dateText.ts'
import { scheduleAnchor } from '../../lib/casePlaces.ts'
import TradeIcon from '../TradeIcon.tsx'

type Props = { caseId: number; visits: LeftoverVisit[]; onChanged: (visits: LeftoverVisits) => void; onBroughtBack: () => void }

function CalledOffVisits({ caseId, visits, onChanged, onBroughtBack }: Props) {
  const { busy, run } = useSingleRun()
  const [error, setError] = useState('')
  const [tellAgain, setTellAgain] = useState('')
  const untold = visits.filter(needsNotice)

  const change = (action: () => Promise<LeftoverVisits>, then?: () => void) =>
    void run(async () => {
      try {
        onChanged(await action())
        setError('')
        then?.()
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  function bringBack(back: LeftoverVisit[]) {
    const knew = back.filter(({ toldOffAt, seenOffAt }) => toldOffAt || seenOffAt).map(visitName)
    const visitIds = back.map(({ id }) => id)
    change(
      () => leftoverVisitsApi.undo(caseId, visitIds),
      () => {
        setTellAgain(knew.join('、'))
        onBroughtBack()
      },
    )
  }

  if (visits.length === 0 && !tellAgain && !error) {
    return null
  }
  return (
    <section className="called-off" aria-label="不用再進場的師傅">
      {tellAgain && (
        <p className="notice" role="status">
          ✓ 已改回要進場。{tellAgain}已經知道不用來，記得再把日期傳給他。
        </p>
      )}
      <ErrorText message={error} reveal />
      {visits.length > 0 && (
        <>
          <div className="called-off__head">
            <h3>
              不用再進場 <span className="muted">{untold.length > 0 ? `還有 ${untold.length} 位沒通知` : `${visits.length} 次`}</span>
            </h3>
            {visits.length > 1 && (
              <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => bringBack(visits)}>
                全部復原
              </button>
            )}
          </div>
          <ul className="group">
            {visits.map((visit) => (
              <li key={visit.id} id={scheduleAnchor(visit.id)} tabIndex={-1} className="called-off__visit">
                <TradeIcon trade={visit.trade} />
                <span className="group__main">
                  <span className="group__title">{visitName(visit)}</span>
                  <span className="muted">原本 {formatDayRange(visit.startsOn, visit.endsOn)}</span>
                  <span className={needsNotice(visit) ? 'called-off__untold' : 'muted'}>{calledOffStatus(visit)}</span>
                  {keptRecordsText(visit) && <span className="muted">{keptRecordsText(visit)}</span>}
                </span>
                <span className="called-off__actions">
                  <button type="button" className="button button--quiet button--small" aria-label={`復原${visitName(visit)}，還是要進場`} disabled={busy} onClick={() => bringBack([visit])}>
                    復原
                  </button>
                  {visit.told && (
                    <LineShareLink
                      className={`button button--small ${visit.id === untold[0]?.id ? 'button--line' : 'button--secondary'}`}
                      message={calledOffMessage(visit)}
                      label={`${needsNotice(visit) ? '傳 LINE' : '再傳'}告訴${visitName(visit)}不用來了`}
                      onShared={() => change(() => leftoverVisitsApi.told(caseId, [visit.id]))}
                    >
                      {needsNotice(visit) ? '傳 LINE' : '再傳'}
                    </LineShareLink>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

export default CalledOffVisits

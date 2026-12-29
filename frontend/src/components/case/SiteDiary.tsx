import { Suspense, useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import type { Case, CrewAssignment, SiteLog } from '../../api/types.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { crewsThere, monthsOf, monthTitle, nearestLog, searchLogs } from '../../lib/siteDiary.ts'
import { isSiteLogHash, siteLogAnchor } from '../../lib/siteLogs.ts'
import { useKeptPhotos } from '../../lib/useKeptPhotos.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import MoreRows from '../MoreRows.tsx'
import DiaryDay from './DiaryDay.tsx'
import { formatDay } from '../../lib/dateText.ts'

const SiteLogViewer = lazyPage(() => import('./SiteLogViewer.tsx'))

type Props = { caseData: Case; logs: SiteLog[]; schedule: CrewAssignment[]; progressToken: string | null }

const longDiary = 10
const foundAtOnce = 20

function seenByClient(log: SiteLog, progressToken: string | null): string {
  if (log.fromIntake) {
    return '需求調查附件，不列入業主看的進度'
  }
  if (log.onlyMe) {
    return '只給自己看'
  }
  return progressToken === null ? '' : progressToken ? '業主看得到' : '業主還沒有進度連結'
}

function SiteDiary({ caseData, logs, schedule, progressToken }: Props) {
  const { hash } = useLocation()
  const kept = useKeptPhotos(caseData.id)
  const viewing = usePhotoViewing()
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  const [words, setWords] = useState('')
  const [foundShown, setFoundShown] = useState(foundAtOnce)
  const [jump, setJump] = useState<{ day: string; log: SiteLog } | null>(null)
  const months = monthsOf(logs)
  const landing = isSiteLogHash(hash) ? logs.find(({ id }) => `#${siteLogAnchor(id)}` === hash) : undefined
  const landingId = landing?.id
  const searching = words.trim() !== ''
  const found = searching ? searchLogs(logs, words, schedule) : []

  useEffect(() => {
    const written = landingId === undefined ? null : document.getElementById(siteLogAnchor(landingId))
    return written ? revealWhenSettled(written) : undefined
  }, [landingId])

  useEffect(() => {
    const day = jump && document.getElementById(siteLogAnchor(jump.log.id))
    return day ? revealWhenSettled(day) : undefined
  }, [jump])

  function jumpTo(day: string) {
    const log = day === '' ? undefined : nearestLog(logs, day)
    if (log) {
      setWords('')
      setFolded((current) => ({ ...current, [log.logDate.slice(0, 7)]: false }))
      setJump({ day, log })
    }
  }

  const firstShown = (searching ? found : logs).find(({ photoIds }) => photoIds.length > 0)

  const days = (shown: SiteLog[]) => shown.map((log) => <DiaryDay key={log.id} log={log} first={log === firstShown} crews={crewsThere(log, schedule)} kept={kept} seenByClient={seenByClient(log, progressToken)} onOpen={viewing.open} />)

  return (
    <>
      {logs.length > longDiary && (
        <div className="diary-find">
          <input
            className="input"
            type="search"
            aria-label="找日誌"
            placeholder="找內容、工班"
            value={words}
            onChange={(event) => {
              setWords(event.target.value)
              setFoundShown(foundAtOnce)
            }}
          />
          <label className="diary-find__jump">
            跳到日期
            <input
              type="date"
              min={logs.at(-1)?.logDate}
              max={logs[0].logDate}
              value={jump?.day ?? ''}
              onClick={(event) => event.currentTarget.showPicker?.()}
              onChange={(event) => jumpTo(event.target.value)}
            />
          </label>
        </div>
      )}
      <p className="diary-find__result muted" role="status">
        {searching ? (found.length > 0 ? `找到 ${found.length} 篇` : '沒有符合的日誌') : jump && jump.log.logDate !== jump.day ? `${formatDay(jump.day)}沒有日誌，停在 ${formatDay(jump.log.logDate)}` : ''}
      </p>
      {searching ? (
        <ul className="diary-days">
          {days(found.slice(0, foundShown))}
          <MoreRows hidden={Math.max(found.length - foundShown, 0)} open={false} unit="篇" onToggle={() => setFoundShown((count) => count + foundAtOnce)} />
        </ul>
      ) : (
        months.map((month, index) => {
          const isFolded = folded[month.key] ?? (index > 0 && landing?.logDate.slice(0, 7) !== month.key)
          return (
            <section key={month.key} className="diary-month" aria-label={monthTitle(month.key)}>
              <h2>
                <button type="button" aria-expanded={!isFolded} onClick={() => setFolded((current) => ({ ...current, [month.key]: !isFolded }))}>
                  {monthTitle(month.key)}
                  <span className="muted">
                    {month.days} 天{month.photos > 0 && `・${month.photos} 張`}
                    <span aria-hidden="true">{isFolded ? ' ▾' : ' ▴'}</span>
                  </span>
                </button>
              </h2>
              {!isFolded && <ul className="diary-days">{days(month.logs)}</ul>}
            </section>
          )
        })
      )}
      {viewing.viewed > 0 && (
        <Suspense>
          <SiteLogViewer caseData={caseData} logs={logs} viewed={viewing.viewed} onClose={viewing.close} />
        </Suspense>
      )}
    </>
  )
}

export default SiteDiary

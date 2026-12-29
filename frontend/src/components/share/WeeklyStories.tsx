import { useEffect, useRef, useState } from 'react'
import type { WeeklyReport } from '../../api/types.ts'
import { monthDay } from '../../lib/dateText.ts'
import { comingNow, isFresh, weekName } from '../../lib/weekStory.ts'
import WeekStory from './WeekStory.tsx'
import '../../styles/week-story.css'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'

type Props = { token: string; reports: WeeklyReport[]; schedule: { trade: string; startsOn: string }[]; today: string; accepted: boolean; onOpen: (photoId: number) => void }

function WeeklyStories({ token, reports, schedule, today, accepted, onOpen }: Props) {
  const [picked, setPicked] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const newest = !accepted && reports[0] && isFresh(reports[0], today) ? reports[0] : undefined
  const shown = reports.find((report) => report.id === picked) ?? newest
  const photoSrc = (id: number) => sharePhotoUrl(token, id)

  useEffect(() => {
    if (picked) {
      heading.current?.focus({ preventScroll: true })
      heading.current?.closest('section')?.scrollIntoView?.({ block: 'start' })
    }
  }, [picked])

  if (reports.length === 0) {
    return null
  }
  return (
    <div className="week-stories">
      {shown && <WeekStory key={shown.id} report={shown === newest ? { ...shown, coming: comingNow(shown, schedule) } : shown} headingId="week-story-title" headingRef={heading} showAsks={shown === newest} photoSrc={photoSrc} onOpen={onOpen} />}
      {(reports.length > 1 || !shown) && (
        <nav className="week-past" aria-labelledby="week-past-title">
          <h2 id="week-past-title">每一週的家</h2>
          <ul>
            {reports.map((report) => {
              const [cover] = report.photos
              return (
                <li key={report.id}>
                  <button type="button" aria-current={report === shown || undefined} onClick={() => setPicked(report.id)}>
                    {cover ? <img src={thumbUrl(photoSrc(cover.photoId))} alt="" loading="lazy" /> : <span className="week-past__words">{report.words || report.done}</span>}
                    <strong>{weekName(report)}</strong>
                    {report.weekNo ? <small>{monthDay(report.to)}</small> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
      )}
    </div>
  )
}

export default WeeklyStories

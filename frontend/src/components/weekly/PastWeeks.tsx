import { photoUrl } from '../../api/client.ts'
import type { WeeklyReport } from '../../api/types.ts'
import { taipeiDay } from '../../lib/dateText.ts'
import { formatDay } from '../../lib/schedule.ts'
import { openedText, weekName } from '../../lib/weekStory.ts'
import WeekStory from '../share/WeekStory.tsx'
import TakeBackWeek from './TakeBackWeek.tsx'

type Props = { reports: WeeklyReport[]; busy: boolean; onOpen: (photoId: number) => void; onTakeBack: (id: number) => void }

function PastWeeks({ reports, busy, onOpen, onTakeBack }: Props) {
  if (reports.length === 0) {
    return null
  }
  return (
    <section aria-labelledby="past-weeks-title">
      <h2 id="past-weeks-title">之前傳的</h2>
      <div className="group">
        {reports.map((report) => (
          <details key={report.id} className="group__item past-week">
            <summary>
              <strong>{weekName(report)}</strong>
              <span className="muted">{[`${formatDay(taipeiDay(report.sentAt ?? ''))}傳`, openedText(report)].join('，')}</span>
            </summary>
            <WeekStory report={report} headingId={`past-week-${report.id}`} showAsks photoSrc={photoUrl} onOpen={onOpen} />
            <TakeBackWeek week={weekName(report)} label="從進度頁收回" busy={busy} onTakeBack={() => onTakeBack(report.id)} />
          </details>
        ))}
      </div>
    </section>
  )
}

export default PastWeeks

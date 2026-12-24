import type { Ref } from 'react'
import type { WeeklyReport } from '../../api/types.ts'
import { linesOf, weekHeading } from '../../lib/weekStory.ts'
import WeekPhotos from './WeekPhotos.tsx'

type Props = {
  report: WeeklyReport
  headingId: string
  headingRef?: Ref<HTMLHeadingElement>
  showAsks: boolean
  photoSrc: (id: number) => string
  onOpen: (photoId: number) => void
}

function Lines({ title, text }: { title: string; text: string }) {
  const lines = linesOf(text)
  if (lines.length === 0) {
    return null
  }
  return (
    <div>
      <dt>{title}</dt>
      {lines.map((line) => (
        <dd key={line}>{line}</dd>
      ))}
    </div>
  )
}

function WeekStory({ report, headingId, headingRef, showAsks, photoSrc, onOpen }: Props) {
  const { week, days } = weekHeading(report)
  return (
    <section className={`week-story${report.photos.length > 0 ? '' : ' week-story--plain'}`} aria-labelledby={headingId}>
      <WeekPhotos label={`${week}的照片`} photos={report.photos} photoSrc={photoSrc} onOpen={onOpen} />
      <div className="week-story__text">
        <h2 id={headingId} ref={headingRef} tabIndex={-1}>
          <span className="week-story__when">
            {week} <span>{days}</span>
          </span>
          {report.words}
        </h2>
        {report.progress && <p className="week-story__progress">{report.progress}</p>}
        <dl className="week-story__lines">
          <Lines title="這週" text={report.done} />
          <Lines title="接下來" text={report.coming} />
          {showAsks && <Lines title="請您幫忙" text={report.asks} />}
        </dl>
      </div>
    </section>
  )
}

export default WeekStory

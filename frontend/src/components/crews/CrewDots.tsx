import { pastDayRange } from '../../lib/crews.ts'
import { monthDay } from '../../lib/dateText.ts'
import { jobMarks, markCounts, type JobDot, type JobMark } from '../../lib/crewRecord.ts'

function Dot({ mark }: { mark: JobMark }) {
  return (
    <span className={`crew-dot crew-dot--${mark}`} aria-hidden="true">
      {jobMarks[mark].sign}
    </span>
  )
}

type Props = { dots: JobDot[]; picked: number | null; today: string; onPick: (jobId: number) => void }

function CrewDots({ dots, picked, today, onPick }: Props) {
  return (
    <>
      <ul className="crew-dots" aria-label="每次進場，新的在前面">
        {dots.map(({ job, done, mark }) => (
          <li key={job.id}>
            <button
              type="button"
              className="crew-dots__job"
              aria-pressed={job.id === picked}
              aria-label={`${done.caseName} ${job.trade} ${pastDayRange(job.startsOn, job.endsOn, today)}：${jobMarks[mark].name}`}
              onClick={() => onPick(job.id)}
            >
              <Dot mark={mark} />
              <span>{monthDay(job.startsOn)}</span>
            </button>
          </li>
        ))}
      </ul>
      <ul className="crew-dots__legend">
        {markCounts(dots).map(({ mark, count }) => (
          <li key={mark}>
            <Dot mark={mark} />
            {jobMarks[mark].name} {count}
          </li>
        ))}
      </ul>
    </>
  )
}

export default CrewDots

import { useState } from 'react'
import { Link } from 'react-router'
import type { CrewContactAssignment } from '../../api/types.ts'
import { assignmentState, pastDayRange } from '../../lib/crews.ts'
import { formatDayRange, schedulePath } from '../../lib/schedule.ts'
import MoreRows from '../MoreRows.tsx'
import CrewFold from './CrewFold.tsx'

type Props = { visits: CrewContactAssignment[]; today: string }

const shownAhead = 3

function VisitLink({ visit, days, state }: { visit: CrewContactAssignment; days: string; state: string }) {
  return (
    <Link className="group__link" to={schedulePath(visit.caseId, visit.id)}>
      <span className="group__main">
        <span className="group__title">{visit.caseName}</span>
        <span className="muted">
          {visit.trade}・{days}
        </span>
      </span>
      {state && <span className="crew-visit__state">{state}</span>}
    </Link>
  )
}

function aheadState({ startsOn, confirmed }: CrewContactAssignment, today: string): string {
  if (startsOn <= today) {
    return '施工中'
  }
  return confirmed ? '' : '還沒確認'
}

export function WorkAhead({ visits, today }: Props) {
  const [all, setAll] = useState(false)
  return (
    <section className="crew-part" aria-label="接下來的行程">
      <h3 className="section-title">接下來的行程</h3>
      {visits.length === 0 ? (
        <p className="crew-part__none">還沒排下一次進場</p>
      ) : (
        <ul className="group">
          {(all ? visits : visits.slice(0, shownAhead)).map((visit) => (
            <li key={visit.id}>
              <VisitLink visit={visit} days={formatDayRange(visit.startsOn, visit.endsOn)} state={aheadState(visit, today)} />
            </li>
          ))}
          <MoreRows hidden={Math.max(0, visits.length - shownAhead)} open={all} onToggle={() => setAll(!all)} unit="次" />
        </ul>
      )}
    </section>
  )
}

export function PastWork({ visits, today }: Props) {
  if (visits.length === 0) {
    return null
  }
  const unreported = visits.filter((visit) => assignmentState(visit, today) !== 'done').length
  return (
    <CrewFold label="合作過的案件" title={`合作過 ${new Set(visits.map((visit) => visit.caseId)).size} 案`} status={unreported > 0 ? `${unreported} 次沒回報完工` : ''}>
      <ul className="crew-rows">
        {visits.map((visit) => (
          <li key={visit.id}>
            <VisitLink visit={visit} days={pastDayRange(visit.startsOn, visit.endsOn, today)} state={assignmentState(visit, today) === 'done' ? '' : '沒回報完工'} />
          </li>
        ))}
      </ul>
    </CrewFold>
  )
}

import { useState } from 'react'
import { Link } from 'react-router'
import type { CrewContactAssignment } from '../../api/types.ts'
import MoreRows from '../MoreRows.tsx'
import { formatDayRange } from '../../lib/dateText.ts'
import { schedulePath } from '../../lib/casePlaces.ts'
import TradeIcon from '../TradeIcon.tsx'

type Props = { visits: CrewContactAssignment[]; today: string }

const shownAhead = 3

function VisitLink({ visit, days, state }: { visit: CrewContactAssignment; days: string; state: string }) {
  return (
    <Link className="group__link" to={schedulePath(visit.caseId, visit.id)}>
      <TradeIcon trade={visit.trade} />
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

import { Link } from 'react-router'
import type { CrewWeek, CrewWeekPerson } from '../../api/types.ts'
import { crewWeekMessage } from '../../lib/crewWeekSend.ts'
import { standInPath } from '../../lib/standInPath.ts'
import LineShareLink from '../LineShareLink.tsx'
import WeekVisits from './WeekVisits.tsx'
import { schedulePath } from '../../lib/casePlaces.ts'

type Props = { person: CrewWeekPerson; week: CrewWeek; today: string; next: boolean; onSent: () => void }

function PersonWeek({ person, week, today, next, onSent }: Props) {
  const asked = person.visits.find(({ state }) => state === 'reschedule')
  return (
    <li className={`week-person${next ? ' week-person--next' : ''}`}>
      <div className="week-person__main">
        <h3 className="week-person__name">
          {person.name}
          {person.state === 'changed' && <span className="badge badge--warning">改過</span>}
          {asked && <span className="badge badge--warning">要改期</span>}
        </h3>
        <WeekVisits visits={person.visits} />
      </div>
      {asked ? (
        <div className="week-person__choices">
          <Link className="button button--secondary button--small" to={schedulePath(asked.caseId, asked.id)} aria-label={`去回覆${person.name}`}>
            去回覆
          </Link>
          <Link className="button button--quiet button--small" to={standInPath(asked.id)} aria-label={`${person.name}要改期，找別人來做`}>
            找別人來做
          </Link>
        </div>
      ) : (
        <LineShareLink className={`button button--small ${next ? 'button--line' : 'button--secondary'}`} message={crewWeekMessage(person, week, today)} label={`傳 LINE 給${person.name}`} onShared={onSent}>
          傳 LINE
        </LineShareLink>
      )}
    </li>
  )
}

export default PersonWeek

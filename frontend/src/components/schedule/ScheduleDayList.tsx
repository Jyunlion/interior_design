import { Link } from 'react-router'
import type { Appointment, DayRange, OpenMaterialOrder, ScheduledCrew } from '../../api/types.ts'
import { awayOn } from '../../lib/awayDays.ts'
import { telHref } from '../../lib/contactLinks.ts'
import { uninsuredOnDay } from '../../lib/crewInsurance.ts'
import { type Clash, clashesOf, clashSites } from '../../lib/scheduleBoard.ts'
import AppointmentList from '../AppointmentList.tsx'
import DeliveryList from './DeliveryList.tsx'
import { doneOnDay, scheduledCrewsOnDay, offCasesOnDay } from '../../lib/crewsOnDay.ts'
import { schedulePath } from '../../lib/casePlaces.ts'
import { namedDay } from '../../lib/dateText.ts'
import TradeIcon from '../TradeIcon.tsx'

type Props = { dates: string[]; today: string; assignments: ScheduledCrew[]; appointments: Appointment[]; deliveries: OpenMaterialOrder[]; clashes: Clash[]; away: DayRange[] }

function ScheduleDayList({ dates, today, assignments, appointments, deliveries, clashes, away }: Props) {
  const days = dates
    .map((day) => ({
      day,
      crews: scheduledCrewsOnDay(assignments, day),
      offCases: offCasesOnDay(assignments, day),
      visits: appointments.filter((a) => a.startsOn === day),
      arrivals: deliveries.filter((order) => order.expectedOn === day),
    }))
    .filter((entry) => entry.day === today || entry.crews.length > 0 || entry.visits.length > 0 || entry.arrivals.length > 0 || entry.offCases)
  if (days.every((entry) => entry.crews.length === 0 && entry.visits.length === 0 && entry.arrivals.length === 0 && !entry.offCases)) {
    return <p className="empty">這兩週沒有排工班。到案件的「工地 → 工班排程」安排進場日。</p>
  }
  return (
    <div className="day-list">
      {days.map(({ day, crews, offCases, visits, arrivals }) => (
        <section key={day} className="stack" aria-label={namedDay(day, today)}>
          <h2 className="section-title">
            {namedDay(day, today)} {crews.length > 0 && <span className="muted">{crews.length} 組</span>}
            {awayOn(away, day) && <span className="text-warning"> 你不在</span>}
          </h2>
          {crews.length === 0 && visits.length === 0 && arrivals.length === 0 && !offCases && <p className="muted">沒有排工班</p>}
          {visits.length > 0 && <AppointmentList appointments={visits} />}
          {arrivals.length > 0 && <DeliveryList orders={arrivals} today={today} />}
          {offCases && <p className="muted">不能施工：{offCases}</p>}
          {crews.length > 0 && (
            <ul className="group">
              {crews.map((crew) => (
                <li key={crew.id} className="crew-row">
                  <Link className="group__link" to={schedulePath(crew.caseId, crew.id)}>
                    <TradeIcon trade={crew.trade} size="large" />
                    <span className="group__main">
                      <span className="group__title">
                        {crew.trade}
                        {crew.crewName && `・${crew.crewName}`}
                      </span>
                      <span className="muted">{crew.caseName}</span>
                      {doneOnDay(crew, day) && <span className="badge badge--confirmed crew-row__done">已完工</span>}
                      {clashesOf(clashes, crew.id, day).map((clash) => (
                        <span key={clash.days[0]} className="text-danger">
                          撞期：同一天也排在{clashSites(clash, crew.caseId)}
                        </span>
                      ))}
                      {crew.reschedule && <span className="text-danger">師傅要求改期</span>}
                      {uninsuredOnDay(crew, day) && <span className="text-danger">意外險已過期</span>}
                    </span>
                    <span className="chevron" aria-hidden="true">
                      ›
                    </span>
                  </Link>
                  {crew.crewPhone && (
                    <span className="crew-row__actions">
                      <a
                        className="button button--secondary button--small"
                        href={telHref(crew.crewPhone)}
                        data-call={`visit:${crew.id}`}
                        aria-label={`撥打給${crew.crewName || crew.trade}`}
                      >
                        撥打
                      </a>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}

export default ScheduleDayList

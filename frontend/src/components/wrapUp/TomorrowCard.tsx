import { Link } from 'react-router'
import type { Appointment } from '../../api/types.ts'
import { mapHref } from '../../lib/contactLinks.ts'
import { formatDay } from '../../lib/dateText.ts'
import { nextVisit, nextVisitText, visitPath } from '../../lib/todayAgenda.ts'
import type { Tomorrow } from '../../lib/wrapUp.ts'

const othersShown = 3

function TomorrowCard({ plan: { day, first, others }, ahead, today }: { plan: Tomorrow; ahead: Appointment[]; today: string }) {
  const next = nextVisit(ahead.filter(({ startsOn }) => startsOn > day), today)
  return (
    <section className="wrap-tomorrow" aria-labelledby="wrap-tomorrow">
      <h2 id="wrap-tomorrow">明天 {formatDay(day)}</h2>
      {first ? (
        <>
          <Link className="wrap-tomorrow__first" to={first.to}>
            {first.time && <span className="wrap-tomorrow__time">{first.time}</span>}{' '}
            <strong>{first.what}</strong>
          </Link>
          {first.place && (
            <p className="wrap-tomorrow__place">
              <span>{first.place}</span>
              <a className="button button--secondary button--small" href={mapHref(first.place)} target="_blank" rel="noreferrer" aria-label={`地圖：${first.place}`}>
                地圖
              </a>
            </p>
          )}
          {others.length > 0 && (
            <ul className="wrap-tomorrow__others">
              {others.slice(0, othersShown).map(({ key, text, to }) => (
                <li key={key}>
                  <Link to={to}>{text}</Link>
                </li>
              ))}
              {others.length > othersShown && (
                <li>
                  <Link to="/schedule">還有 {others.length - othersShown} 件，看工班行程</Link>
                </li>
              )}
            </ul>
          )}
        </>
      ) : (
        <p className="wrap-tomorrow__free">明天沒有排行程</p>
      )}
      {!first && next && (
        <p className="wrap-tomorrow__next">
          <Link to={visitPath(next)}>下一個約 {nextVisitText(next, today)} ›</Link>
        </p>
      )}
    </section>
  )
}

export default TomorrowCard

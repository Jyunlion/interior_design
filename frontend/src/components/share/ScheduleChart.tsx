import { scheduleChart, type ScheduleItem } from '../../lib/scheduleChart.ts'
import { formatDay, formatDayRange } from '../../lib/schedule.ts'
import ShareFold from './ShareFold.tsx'

function ScheduleChart({ items, today }: { items: ScheduleItem[]; today: string }) {
  const chart = scheduleChart(items, today)
  if (!chart) {
    return null
  }
  return (
    <ShareFold id="schedule-chart-title" title="工程進度" meta={formatDayRange(chart.from, chart.to)}>
      <div className="gantt">
        <ul className="gantt__rows">
          {chart.rows.map((row) => (
            <li key={row.trade} className="gantt__row">
              <span className="gantt__trade">{row.trade}</span>
              <span className="gantt__track" role="img" aria-label={`${row.trade} ${row.bars.map((bar) => bar.label).join('、')}`}>
                {row.bars.map((bar) => (
                  <span key={bar.label} className="gantt__bar" style={{ left: `${bar.left}%`, width: `${bar.width}%` }} />
                ))}
                {chart.today !== null && <span className="gantt__today" style={{ left: `${chart.today}%` }} />}
              </span>
            </li>
          ))}
        </ul>
        <div className="gantt__axis muted">
          <span>{formatDay(chart.from)}</span>
          {chart.today !== null && <span className="gantt__legend">紅線是今天</span>}
          <span>{formatDay(chart.to)}</span>
        </div>
      </div>
    </ShareFold>
  )
}

export default ScheduleChart

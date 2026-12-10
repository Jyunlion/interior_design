import { scheduleChart, type ScheduleItem } from '../../lib/scheduleChart.ts'
import { formatDay } from '../../lib/schedule.ts'

function ScheduleChart({ items, today }: { items: ScheduleItem[]; today: string }) {
  const chart = scheduleChart(items, today)
  if (!chart) {
    return null
  }
  return (
    <>
      <h2>工程進度</h2>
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
    </>
  )
}

export default ScheduleChart

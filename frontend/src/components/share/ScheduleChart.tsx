import { scheduleChart, type ScheduleItem } from '../../lib/scheduleChart.ts'
import ShareFold from './ShareFold.tsx'
import { formatDay, monthDay } from '../../lib/dateText.ts'
import { tradeLook } from '../../lib/tradeIcons.ts'
import TradeIcon from '../TradeIcon.tsx'

function finishLine(lastDay: string, finishOn?: string): string {
  if (!finishOn || finishOn === lastDay) {
    return finishOn ? `預計完工也是 ${formatDay(finishOn)}` : ''
  }
  return finishOn > lastDay ? `工班做到 ${formatDay(lastDay)}，預計完工是 ${formatDay(finishOn)}` : `工班排到 ${formatDay(lastDay)}，比預計完工 ${formatDay(finishOn)} 晚`
}

function ScheduleChart({ items, today, finishOn }: { items: ScheduleItem[]; today: string; finishOn?: string }) {
  const chart = scheduleChart(items, today)
  if (!chart) {
    return null
  }
  const planned = finishLine(chart.to, finishOn)
  return (
    <ShareFold id="schedule-chart-title" title="各工種哪天來" meta={`${monthDay(chart.from)}～${monthDay(chart.to)}`}>
      <div className="gantt">
        <ul className="gantt__rows">
          {chart.rows.map((row) => (
            <li key={row.trade} className="gantt__row">
              <TradeIcon trade={row.trade} />
              <span className="gantt__trade">{row.trade}</span>
              <span className="gantt__days">{row.bars.map((bar) => bar.label).join('、')}</span>
              <span className="gantt__track" aria-hidden="true">
                {row.bars.map((bar) => (
                  <span key={bar.label} className="gantt__bar" style={{ left: `${bar.left}%`, width: `${bar.width}%`, background: tradeLook(row.trade).ink }} />
                ))}
                {chart.today !== null && <span className="gantt__today" style={{ left: `${chart.today}%` }} />}
              </span>
            </li>
          ))}
        </ul>
        <div className="gantt__axis muted" aria-hidden="true">
          <span>{formatDay(chart.from)}</span>
          {chart.today !== null && <span className="gantt__legend">紅線是今天</span>}
          <span>{formatDay(chart.to)}</span>
        </div>
        {planned && <p className="hint">{planned}</p>}
      </div>
    </ShareFold>
  )
}

export default ScheduleChart

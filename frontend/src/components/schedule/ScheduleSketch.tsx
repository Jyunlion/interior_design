import EmptySketch from '../EmptySketch.tsx'
import '../../styles/schedule-sketch.css'

const visits = [
  { trade: '拆除', days: '3/2–3/4', from: 1, to: 4 },
  { trade: '水電', days: '3/5–3/9', from: 4, to: 8 },
  { trade: '泥作', days: '3/9–3/16', from: 8, to: 14 },
  { trade: '木作', days: '3/16–3/20', from: 14, to: 18 },
]

function ScheduleSketch() {
  return (
    <EmptySketch title="還沒有排程">
      <span className="schedule-sketch">
        {visits.map(({ trade, days, from, to }) => (
          <span key={trade} className="schedule-sketch__visit">
            <span className="empty-sketch__name">{trade}</span>
            <span className="schedule-sketch__track">
              <span className="schedule-sketch__bar" style={{ gridColumn: `${from} / ${to}` }} />
            </span>
            <span className="empty-sketch__end">{days}</span>
          </span>
        ))}
      </span>
    </EmptySketch>
  )
}

export default ScheduleSketch

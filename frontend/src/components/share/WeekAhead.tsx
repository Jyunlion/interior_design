import ShareFold from './ShareFold.tsx'
import { formatDay, formatDayRange, namedDay } from '../../lib/dateText.ts'

export type WeekAheadDay = { date: string; trades: string[]; offReason?: string; noisy?: boolean }

type ScheduleItem = { trade: string; startsOn: string; endsOn: string }

type Props = { days: WeekAheadDay[]; upcoming: ScheduleItem[] }

const extraOffDayReason = '不施工日'

function offText(reason: string): string {
  return reason === extraOffDayReason ? '不施工' : `不施工（${reason}）`
}

function DayPlan({ day }: { day: WeekAheadDay }) {
  if (day.trades.length > 0) {
    return (
      <span className="week-ahead__trades">
        {day.trades.join('、')}
        {day.noisy && <span className="week-ahead__noisy">比較吵</span>}
      </span>
    )
  }
  if (day.offReason) {
    return <span className="week-ahead__off">{offText(day.offReason)}</span>
  }
  return <span className="muted">沒有安排</span>
}

function weekSummary(days: WeekAheadDay[]): string {
  const [today] = days
  if (today.trades.length > 0) {
    return `今天 ${today.trades.join('、')}`
  }
  const next = days.find((day) => day.trades.length > 0)
  return next ? `${formatDay(next.date)} ${next.trades.join('、')}` : '沒有安排'
}

function noisyDays(days: WeekAheadDay[]): string {
  const runs: string[][] = []
  let open = false
  for (const { date, noisy, offReason } of days) {
    if (noisy && open) {
      runs[runs.length - 1].push(date)
    } else if (noisy) {
      runs.push([date])
    }
    open = Boolean(noisy) || (open && Boolean(offReason))
  }
  return runs.map((run) => formatDayRange(run[0], run[run.length - 1])).join('、')
}

function WeekAhead({ days, upcoming }: Props) {
  if (days.length === 0) {
    return null
  }
  const today = days[0].date
  const lastDay = days[days.length - 1].date
  const later = upcoming.filter((item) => item.startsOn > lastDay)
  const noisy = noisyDays(days)
  return (
    <>
      {noisy && (
        <p className="notice">
          <strong>這幾天比較吵：</strong>
          {noisy}，會有敲打或切割的聲音。
        </p>
      )}
      <ShareFold id="week-ahead-title" title="接下來 7 天" meta={weekSummary(days)}>
        <ul className="week-ahead__days">
          {days.map((day) => (
            <li key={day.date} className="week-ahead__day">
              <span className="week-ahead__date">{namedDay(day.date, today)}</span>
              <DayPlan day={day} />
            </li>
          ))}
        </ul>
        {later.length > 0 && (
          <p className="muted week-ahead__later">
            之後進場：{later.map((item) => `${item.trade} ${formatDayRange(item.startsOn, item.endsOn)}`).join('、')}
          </p>
        )}
      </ShareFold>
    </>
  )
}

export default WeekAhead

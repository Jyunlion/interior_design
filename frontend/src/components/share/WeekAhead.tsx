import ShareFold from './ShareFold.tsx'
import { stillOn } from '../../lib/appointmentDays.ts'
import { formatDay, formatDayRange, namedDay } from '../../lib/dateText.ts'

export type WeekAheadDay = { date: string; trades: string[]; offReason?: string; noisy?: boolean }

type ScheduleItem = { trade: string; startsOn: string; endsOn: string }

type Visit = { id: number; title: string; startsOn: string; startsAt: string; moving?: boolean }

type Props = { days: WeekAheadDay[]; upcoming: ScheduleItem[]; appointments?: Visit[] }

const extraOffDayReason = '不施工日'

function offText(reason: string): string {
  return reason === extraOffDayReason ? '不施工' : `不施工（${reason}）`
}

function visitText({ startsAt, title }: Visit): string {
  return startsAt ? `${startsAt} ${title}` : title
}

function DayPlan({ day, visits }: { day: WeekAheadDay; visits: Visit[] }) {
  if (visits.length === 0) {
    return <CrewPlan day={day} />
  }
  return (
    <span className="week-ahead__plans">
      {(day.trades.length > 0 || day.offReason) && <CrewPlan day={day} />}
      {visits.map((visit) => (
        <span key={visit.id} className="week-ahead__trades">
          {visitText(visit)}（需要您到場）
        </span>
      ))}
    </span>
  )
}

function CrewPlan({ day }: { day: WeekAheadDay }) {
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

function weekSummary(days: WeekAheadDay[], visits: Visit[]): string {
  const plans = days.map(({ date, trades }) => ({ date, texts: [...trades, ...visits.filter(({ startsOn }) => startsOn === date).map(visitText)] }))
  const next = plans.find(({ texts }) => texts.length > 0)
  if (!next) {
    return '沒有安排'
  }
  return `${next === plans[0] ? '今天' : formatDay(next.date)} ${next.texts.join('、')}`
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

function WeekAhead({ days, upcoming, appointments = [] }: Props) {
  if (days.length === 0) {
    return null
  }
  const today = days[0].date
  const lastDay = days[days.length - 1].date
  const later = upcoming.filter((item) => item.startsOn > lastDay)
  const noisy = noisyDays(days)
  const visits = stillOn(appointments)
  return (
    <>
      {noisy && (
        <p className="notice">
          <strong>這幾天比較吵：</strong>
          {noisy}，會有敲打或切割的聲音。
        </p>
      )}
      <ShareFold id="week-ahead-title" title="接下來 7 天" meta={weekSummary(days, visits)}>
        <ul className="week-ahead__days">
          {days.map((day) => (
            <li key={day.date} className="week-ahead__day">
              <span className="week-ahead__date">{namedDay(day.date, today)}</span>
              <DayPlan day={day} visits={visits.filter(({ startsOn }) => startsOn === day.date)} />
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

import { useState, type CSSProperties, type PointerEvent } from 'react'
import { areaShape, balanceLine, balanceScale, heightOf, type CashOutlook, type DayBalance } from '../../lib/cashPicture.ts'
import { nearestMoneyDay } from '../../lib/cashTrial.ts'
import { monthDay, monthName, formatDay } from '../../lib/dateText.ts'
import { unbrokenMoney } from '../../lib/format.ts'
import { usualTrialDays } from '../../lib/nextCase.ts'
import { costNames } from '../../lib/studioCosts.ts'
import Money from '../Money.tsx'
import '../../styles/cash-picture.css'

type Original = { days: DayBalance[]; outlook: CashOutlook }

type PictureWords = { balance: string; short: string; roughAfter: number }

const studioWords: PictureWords = { balance: '帳上餘額', short: '起不夠', roughAfter: usualTrialDays }

type Props = { days: DayBalance[]; opening: number; known: boolean; outlook: CashOutlook; words?: PictureWords; original?: Original; onPickDay?: (on: string | null) => void }

const mondayGap = 14
const edgeDays = 4
const todayLabelDays = 8
const firstMonthLabelAfter = 14

function pinned(index: number, count: number): CSSProperties {
  const across = ((index + 0.5) / count) * 100
  return { left: `${across}%`, transform: `translateX(-${across}%)` }
}

function pictureText(days: DayBalance[], known: boolean, { lowest, firstShort, estimatedFrom }: CashOutlook, words: PictureWords, original?: Original): string {
  const last = days[days.length - 1]
  const parts = [
    `${original ? '試算：' : ''}未來 ${days.length} 天的${words.balance}${known ? '' : '，還沒填帳上現金，從 0 起算'}`,
    `今天 ${monthDay(days[0].on)} ${unbrokenMoney(days[0].balance)}`,
    known && firstShort !== null ? `${monthDay(days[firstShort].on)} ${words.short}` : '',
    `最低 ${monthDay(days[lowest].on)} ${unbrokenMoney(days[lowest].balance)}`,
    `${monthDay(last.on)} ${unbrokenMoney(last.balance)}`,
    estimatedFrom === null ? '' : `${monthDay(days[estimatedFrom].on)} 起含估計`,
    days.length > words.roughAfter ? `${monthDay(days[words.roughAfter].on)} 以後只看大概` : '',
    original ? `原本最低 ${monthDay(original.days[original.outlook.lowest].on)} ${unbrokenMoney(original.days[original.outlook.lowest].balance)}` : '',
  ]
  return parts.filter(Boolean).join('；')
}

function DayReadout({ day, index, count, estimated }: { day: DayBalance; index: number; count: number; estimated: boolean }) {
  return (
    <span className="cash-picture__readout" style={pinned(index, count)}>
      <span>
        {formatDay(day.on)} <Money amount={day.balance} />
        {estimated && '（含估計）'}
      </span>
      {(day.moneyIn > 0 || day.moneyOut > 0) && (
        <span className="muted">
          {[day.moneyIn > 0 && `收 ${unbrokenMoney(day.moneyIn)}`, day.moneyOut > 0 && `付 ${unbrokenMoney(day.moneyOut)}`].filter(Boolean).join('・')}
        </span>
      )}
      {day.studioCosts.length > 0 && <span className="muted">{costNames(day.studioCosts)}</span>}
    </span>
  )
}

function Ruler({ days }: { days: DayBalance[] }) {
  const firstMonday = days.findIndex(({ on }, index) => index > todayLabelDays && new Date(`${on}T00:00:00Z`).getUTCDay() === 1)
  const weekStart = firstMonday % 7
  const byMonth = days.length > usualTrialDays
  const startsMonth = (index: number) => days[index].on.endsWith('-01')
  const labelled = days.flatMap((_, index) => ((byMonth ? index > firstMonthLabelAfter && startsMonth(index) : index >= firstMonday && (index - firstMonday) % mondayGap === 0) && index < days.length - edgeDays ? [index] : []))
  const ticks = days.flatMap((_, index) => (byMonth ? (startsMonth(index) ? [`M${index} 0V100`] : index % 7 === weekStart ? [`M${index} 0V45`] : []) : [`M${index} 0V${index % 7 === weekStart ? 100 : 45}`])).join('')
  return (
    <div className="cash-picture__ruler">
      <svg viewBox={`0 0 ${days.length} 100`} preserveAspectRatio="none">
        <path d={ticks} />
      </svg>
      {days.map(({ on, receives }, index) => receives && <span key={on} className={`cash-picture__receives cash-picture__receives--${receives}`} style={{ left: `${(index / days.length) * 100}%`, width: `${100 / days.length}%` }} />)}
      <strong className="cash-picture__today">今天</strong>
      {labelled.map((index) => (
        <span key={index} className="cash-picture__date" style={{ left: `${(index / days.length) * 100}%` }}>
          {byMonth ? monthName(days[index].on) : monthDay(days[index].on)}
        </span>
      ))}
    </div>
  )
}

function CashPicture({ days, opening, known, outlook, words = studioWords, original, onPickDay }: Props) {
  const [picked, setPicked] = useState<number | null>(null)
  const { lowest, firstShort, estimatedFrom } = outlook
  const count = days.length
  const scale = balanceScale(original ? [...days, ...original.days] : days, opening)
  const sureUntil = estimatedFrom ?? count
  const low = days[lowest]
  const rough = count > words.roughAfter
  const middleOf = (index: number) => `${((index + 0.5) / count) * 100}%`

  function dayAt(event: PointerEvent<HTMLDivElement>): number {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    return Math.min(count - 1, Math.max(0, Math.floor(((event.clientX - left) / width) * count)))
  }

  function press(event: PointerEvent<HTMLDivElement>) {
    const index = onPickDay ? nearestMoneyDay(days, dayAt(event)) : dayAt(event)
    const next = event.pointerType === 'touch' && picked === index ? null : index
    setPicked(next)
    onPickDay?.(next === null ? null : days[next].on)
  }

  const reading = {
    onPointerDown: press,
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => event.pointerType === 'mouse' && setPicked(dayAt(event)),
    onPointerLeave: (event: PointerEvent<HTMLDivElement>) => event.pointerType === 'mouse' && setPicked(null),
    onPointerCancel: () => setPicked(null),
  }

  return (
    <figure className={`cash-picture${known ? '' : ' cash-picture--from-zero'}`}>
      <div className="cash-picture__plot" role="img" aria-label={pictureText(days, known, outlook, words, original)} {...reading}>
        <div className="cash-picture__lane">
          {known && firstShort !== null && (
            <strong className="cash-picture__short" style={pinned(firstShort, count)}>
              {firstShort === 0 ? '今天' : `${monthDay(days[firstShort].on)} `}
              {words.short}
            </strong>
          )}
        </div>
        <div className="cash-picture__space">
          <div className="cash-picture__above" style={{ clipPath: areaShape(days, scale, 'above') }} />
          <div className="cash-picture__below" style={{ clipPath: areaShape(days, scale, 'below') }} />
          {rough && <span className="cash-picture__rough" style={{ left: `${(words.roughAfter / count) * 100}%` }} />}
          <span className="cash-picture__zero" style={{ top: `${heightOf(0, scale)}%` }}>
            {scale.bottom < 0 && <span>0</span>}
          </span>
          {known && firstShort !== null && <span className="cash-picture__short-line" style={{ left: `${(firstShort / count) * 100}%`, height: `${heightOf(0, scale)}%` }} />}
          <svg className="cash-picture__line" viewBox={`0 0 ${count} 100`} preserveAspectRatio="none">
            {original && <path className="cash-picture__original" d={balanceLine(original.days, opening, scale, 0, original.days.length)} />}
            <path d={balanceLine(days, opening, scale, 0, sureUntil)} />
            <path className="cash-picture__estimated" d={balanceLine(days, opening, scale, sureUntil, count)} />
          </svg>
          {picked !== null && <span className="cash-picture__hair" style={{ left: middleOf(picked) }} />}
          <span className="cash-picture__low-line" style={{ left: middleOf(lowest), top: `${heightOf(low.balance, scale)}%` }} />
          <span className="cash-picture__low-dot" style={{ left: middleOf(lowest), top: `${heightOf(low.balance, scale)}%` }} />
        </div>
        <div className="cash-picture__lane">
          <span className="cash-picture__low" style={pinned(lowest, count)}>
            最低 {monthDay(low.on)} <Money amount={low.balance} />
          </span>
        </div>
        <Ruler days={days} />
        {picked !== null && <DayReadout day={days[picked]} index={picked} count={count} estimated={picked >= sureUntil} />}
      </div>
      <figcaption className="cash-picture__legend">
        {original && <span className="cash-picture__key cash-picture__key--original">原本</span>}
        {estimatedFrom !== null && <span className="cash-picture__key cash-picture__key--estimated">{estimatedFrom === 0 ? '今天' : `${monthDay(days[estimatedFrom].on)} `}起含估計</span>}
        {rough && <span className="cash-picture__key cash-picture__key--rough">{monthDay(days[words.roughAfter].on)} 以後只看大概</span>}
        {days.some(({ receives }) => receives === 'confirmed') && <span className="cash-picture__key cash-picture__key--received">收款日</span>}
        {days.some(({ receives }) => receives === 'estimated') && <span className="cash-picture__key cash-picture__key--maybe">估計收款日</span>}
      </figcaption>
    </figure>
  )
}

export default CashPicture

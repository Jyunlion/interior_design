import type { NeighborNoticeNoise, NoisyTrade } from '../../api/types.ts'
import { addDays, formatDay } from '../../lib/dateText.ts'
import { loudChoice, loudDays, loudText } from '../../lib/neighborNotice.ts'
import { shortDay, weekdayOf } from '../../lib/siteWall.ts'
import SeenBy from '../SeenBy.tsx'
import TradeIcon from '../TradeIcon.tsx'

type Props = { noise: NoisyTrade[]; onChange: (choice: NeighborNoticeNoise) => void }

function NoiseRow({ noisy, onChange }: { noisy: NoisyTrade; onChange: Props['onChange'] }) {
  const { trade, dates } = noisy
  const loud = loudDays(noisy)
  const pick = (count: number) => onChange(loudChoice(noisy, count))
  return (
    <li className="noise-row">
      <p className="noise-row__head">
        <span className="trade-name">
          <TradeIcon trade={trade} />
          <strong>{trade}</strong>
        </span>
        <span aria-live="polite">{loudText(noisy)}</span>
      </p>
      <div className="noise-days" role="group" aria-label={`${trade}吵到哪一天`}>
        <button type="button" className="noise-days__none" aria-pressed={loud === 0} onClick={() => pick(0)}>
          不吵
        </button>
        {dates.map((date, index) => (
          <button
            key={date}
            type="button"
            className={`noise-days__day${index > 0 && addDays(dates[index - 1], 1) !== date ? ' noise-days__day--apart' : ''}`}
            aria-pressed={index < loud}
            onClick={() => pick(index + 1)}
          >
            <span className="visually-hidden">吵到 {formatDay(date)}</span>
            <span aria-hidden="true">{shortDay(date)}</span>
            <small aria-hidden="true">{weekdayOf(date)}</small>
          </button>
        ))}
      </div>
    </li>
  )
}

function NoticeNoise({ noise, onChange }: Props) {
  return (
    <section className="wall-options__part">
      <h2>
        會吵到哪一天
        <SeenBy who="client" />
      </h2>
      <ul className="wall-ticks">
        {noise.map((noisy) => (
          <NoiseRow key={noisy.key} noisy={noisy} onChange={onChange} />
        ))}
      </ul>
    </section>
  )
}

export default NoticeNoise

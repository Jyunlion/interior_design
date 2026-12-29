import type { CSSProperties } from 'react'
import type { YearGoal } from '../../api/types.ts'
import { aboutAmount, isAtMost, missingTo, pictureText, stillMissesCosts, wanText, yearPicture } from '../../lib/yearGoal.ts'

const wide = (percent: number): CSSProperties => ({ width: `${percent}%` })

function EmptyTape() {
  return (
    <figure className="year-tape">
      <div role="img" aria-label="還沒設目標">
        <span className="year-tape__goal">目標 ？</span>
        <span className="year-tape__track">
          <span className="year-tape__gap" style={wide(100)}>
            <span style={wide(100)} />
          </span>
          <span className="year-tape__line" style={{ left: '100%' }} />
        </span>
      </div>
    </figure>
  )
}

function YearPicture({ year, inviting = false }: { year: YearGoal; inviting?: boolean }) {
  const picture = yearPicture(year)
  if (!picture) {
    return year.goal === 0 && inviting ? <EmptyTape /> : null
  }
  const { solid, ahead, toPay, gap, boxes, goalAt } = picture
  const more = aboutAmount(year.byYearEnd) - aboutAmount(year.earned)
  const missing = missingTo(year.goal, year.byYearEnd, year.usual)
  return (
    <figure className="year-tape">
      <div role="img" aria-label={pictureText(year)}>
        {goalAt !== null && (
          <span className={`year-tape__goal${goalAt < 50 ? ' year-tape__goal--early' : ''}`} style={{ '--goal': `${goalAt}%` } as CSSProperties}>
            目標 {wanText(year.goal)}
          </span>
        )}
        <span className="year-tape__track">
          {solid > 0 && <span className="year-tape__earned" style={wide(solid)} />}
          {ahead > 0 && <span className="year-tape__ahead" style={wide(ahead)} />}
          {toPay > 0 && <span className="year-tape__to-pay" style={wide(toPay)} />}
          {gap > 0 && (
            <span className="year-tape__gap" style={wide(gap)}>
              {boxes.map((size, index) => (
                <span key={index} style={wide(size)} />
              ))}
            </span>
          )}
          {goalAt !== null && <span className="year-tape__line" style={{ left: `${goalAt}%` }} />}
        </span>
      </div>
      <dl className="year-tape__legend">
        <div className="year-tape__key year-tape__key--earned">
          <dt>已經留下</dt>
          <dd>
            {stillMissesCosts(year.done) && '約 '}
            {wanText(year.earned)}
          </dd>
        </div>
        {more !== 0 && (
          <div className={`year-tape__key ${more > 0 ? 'year-tape__key--ahead' : 'year-tape__key--to-pay'}`}>
            <dt>{more > 0 ? '手上的案子' : '年底前還會少'}</dt>
            <dd>
              {more > 0 && (isAtMost(year) ? '最多 ' : '約 ')}
              {wanText(Math.abs(more))}
            </dd>
          </div>
        )}
        {year.goal > 0 && missing.amount > 0 && (
          <div className="year-tape__key year-tape__key--gap">
            <dt>還差{boxes.length > 1 && '，一格一案'}</dt>
            <dd>約 {wanText(missing.amount)}</dd>
          </div>
        )}
      </dl>
    </figure>
  )
}

export default YearPicture

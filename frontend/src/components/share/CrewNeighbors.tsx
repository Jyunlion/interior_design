import type { CrewNeighbor, ShareCrew } from '../../api/types.ts'
import { crewReviewState } from '../../lib/crewDoneReview.ts'
import { unfinishedPrevious } from '../../lib/crewHolds.ts'
import { neighborState, type NeighborState } from '../../lib/crewNeighbors.ts'
import { todayInTaipei } from '../../lib/format.ts'
import DayRangeText from './DayRangeText.tsx'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'

type Row = { key: string; trade: string; startsOn: string; endsOn: string; state: NeighborState; own: boolean; previous: boolean }

function ownStatus(crew: ShareCrew): CrewNeighbor['status'] {
  const review = crewReviewState(crew)
  if (review !== 'none') {
    return review === 'rework' ? 'rework' : 'done'
  }
  return crew.confirmedAt ? 'confirmed' : 'pending'
}

function rows(crew: ShareCrew, today: string): Row[] {
  const own: Row = {
    key: 'own',
    trade: crew.trade,
    startsOn: crew.startsOn,
    endsOn: crew.endsOn,
    state: neighborState({ trade: crew.trade, startsOn: crew.startsOn, endsOn: crew.endsOn, status: ownStatus(crew), previous: false }, today),
    own: true,
    previous: false,
  }
  const others = crew.neighbors.map((neighbor, index) => ({
    key: String(index),
    trade: neighbor.trade,
    startsOn: neighbor.startsOn,
    endsOn: neighbor.endsOn,
    state: neighborState(neighbor, today),
    own: false,
    previous: neighbor.previous,
  }))
  const before = others.filter((row) => row.startsOn <= crew.startsOn)
  const after = others.filter((row) => row.startsOn > crew.startsOn)
  return [...before, own, ...after]
}

function CrewNeighbors({ crew, today = todayInTaipei() }: { crew: ShareCrew; today?: string }) {
  if (crew.neighbors.length === 0) {
    return null
  }
  const previous = crew.neighbors.find((neighbor) => neighbor.previous)
  const previousState = previous && neighborState(previous, today)
  return (
    <ShareFold
      icon={<CrewIcon shape="neighbors" />}
      id="crew-neighbors-title"
      className="crew-neighbors"
      title="本案工程進度"
      meta={previousState && previous.status === 'done' && !crew.doneAt ? `前一個${previous.trade}${previousState.text}` : `${crew.neighbors.length + 1} 個工種`}
      before={
        previous &&
        previousState &&
        previous.status !== 'done' &&
        !crew.doneAt &&
        !unfinishedPrevious(crew, today) && (
          <p className="notice notice--warning crew-neighbors__previous">
            前一個工種：{previous.trade} <DayRangeText startsOn={previous.startsOn} endsOn={previous.endsOn} /> {previousState.text}
          </p>
        )
      }
    >
      <ol className="crew-neighbors__list">
        {rows(crew, today).map((row) => (
          <li
            key={row.key}
            className={`crew-neighbors__item${row.own ? ' crew-neighbors__item--own' : ''}${row.previous ? ' crew-neighbors__item--previous' : ''}`}
            aria-current={row.own ? 'true' : undefined}
          >
            <span className="crew-neighbors__trade">{row.trade}</span>
            <span className="crew-neighbors__dates"><DayRangeText startsOn={row.startsOn} endsOn={row.endsOn} /></span>
            <span className="crew-neighbors__badges">
              {row.own && <span className="badge badge--sent">你的工程</span>}
              <span className={`badge badge--${row.state.badge}`}>{row.state.text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="hint">前一個工種沒做完，進場前先 LINE 問設計師。</p>
    </ShareFold>
  )
}

export default CrewNeighbors

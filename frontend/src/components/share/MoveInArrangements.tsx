import { useState } from 'react'
import { errorMessage } from '../../api/request.ts'
import { shareApi } from '../../api/share.ts'
import type { MoveInArrangement } from '../../api/types.ts'
import { arrangeBy, arrangementsSection, arrangementsSummary, movedSince, trackedAsClientItems } from '../../lib/arrangements.ts'
import { clientItemsAnchor } from '../../lib/casePlaces.ts'
import { formatDay, monthDay } from '../../lib/dateText.ts'
import '../../styles/arrangements.css'
import ErrorText from '../ErrorText.tsx'
import FoldLink from './FoldLink.tsx'
import ShareFold from './ShareFold.tsx'
import type { UpdateProps } from './updateProps.ts'

type RowProps = UpdateProps & { arrangement: MoveInArrangement; movingOn: string; today: string }

function ArrangementRow({ token, arrangement, movingOn, today, onUpdated }: RowProps) {
  const [ticking, setTicking] = useState<boolean | null>(null)
  const [error, setError] = useState('')
  const done = ticking ?? Boolean(arrangement.doneOn)
  const moved = done ? movedSince(arrangement, movingOn) : ''
  const tracked = trackedAsClientItems(arrangement)

  async function mark(next: boolean) {
    setTicking(next)
    try {
      onUpdated(await shareApi.markArrangement(token, { key: arrangement.key, done: next, movingOn }))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setTicking(null)
    }
  }

  return (
    <li className={done ? 'arrange__item arrange__item--done' : 'arrange__item'}>
      <label className="arrange__line">
        <input type="checkbox" checked={done} disabled={ticking !== null} onChange={(event) => void mark(event.target.checked)} />
        <span className="arrange__name">{arrangement.name}</span>
        <span className={!done && arrangement.by <= today ? 'arrange__by arrange__by--now' : 'arrange__by'}>{done ? `✓ ${monthDay(arrangement.doneOn ?? today)} 辦好` : arrangeBy(arrangement, today)}</span>
      </label>
      {!done && arrangement.why && <p className="arrange__why">{arrangement.why}</p>}
      {!done && tracked && (
        <p className="arrange__why">
          {tracked}列在 <FoldLink to={clientItemsAnchor}>您自備的物品</FoldLink>，送到後在那裡按就好；這裡勾其他的家電。
        </p>
      )}
      {moved && (
        <div className="arrange__moved">
          <p>{moved}</p>
          <button type="button" className="button button--secondary button--small" disabled={ticking !== null} onClick={() => void mark(true)}>
            已經確認過了
          </button>
        </div>
      )}
      <ErrorText message={error} />
    </li>
  )
}

type Props = UpdateProps & { arrangements: MoveInArrangement[]; movingOn: string; today: string }

function MoveInArrangements({ token, arrangements, movingOn, today, onUpdated }: Props) {
  if (arrangements.length === 0 || !movingOn) {
    return null
  }
  return (
    <ShareFold id={arrangementsSection} title="搬進來之前要辦的事" meta={arrangementsSummary(arrangements, today)}>
      <p className="muted arrange__intro">從大約 {formatDay(movingOn)}搬進來往前推的建議，不是規定；日子改了這裡會跟著改。辦好就打勾，家人打開同一個連結也看得到。</p>
      <ul className="arrange">
        {arrangements.map((arrangement) => (
          <ArrangementRow key={arrangement.key} token={token} arrangement={arrangement} movingOn={movingOn} today={today} onUpdated={onUpdated} />
        ))}
      </ul>
    </ShareFold>
  )
}

export default MoveInArrangements

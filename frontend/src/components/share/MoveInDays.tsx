import type { MoveInItem } from '../../api/types.ts'
import { canBookNow, moveInBooking, moveInChange, moveInDay, moveInEarlier, moveInReason, moveInSection, moveInSummary } from '../../lib/moveIn.ts'
import '../../styles/move-in.css'
import ShareFold from './ShareFold.tsx'

type Props = { items: MoveInItem[]; today: string }

function MoveInDays({ items, today }: Props) {
  if (items.length === 0) {
    return null
  }
  return (
    <ShareFold id={moveInSection} title="哪天可以搬進來" meta={moveInSummary(items, today)} className="move-in-fold">
      <ul className="move-in">
        {items.map((item) => {
          const change = moveInChange(item, today)
          const booking = moveInBooking(item, today)
          const earlier = moveInEarlier(item)
          return (
            <li key={item.key} className="move-in__item">
              <p className="move-in__line">
                <span>{item.name}</span>
                <strong className={item.on ? 'move-in__day' : 'move-in__day move-in__day--open'}>{moveInDay(item, today)}</strong>
              </p>
              {change && <p className="move-in__change">{change}</p>}
              {booking && (
                <p className={canBookNow(item, today) ? 'move-in__book move-in__book--now' : 'move-in__book'}>
                  <strong>{booking}</strong>
                  {item.bookWhy}
                </p>
              )}
              <p className="move-in__why">{moveInReason(item, today)}</p>
              {earlier && <p className="move-in__why">{earlier}</p>}
            </li>
          )
        })}
      </ul>
      <p className="muted move-in__foot">日期照目前的排程估，排程改了這裡會跟著改。付訂金或約人之前，先跟設計師確認一次。</p>
    </ShareFold>
  )
}

export default MoveInDays

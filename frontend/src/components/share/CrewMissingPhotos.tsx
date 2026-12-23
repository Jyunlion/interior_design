import type { ShareCrewPhotoItem } from '../../api/types.ts'
import { notDoneThisTime } from '../../lib/photoLists.ts'

const reasons = ['已經封起來了', notDoneThisTime, '改天補拍']
const maxReasonLength = 100

type Props = { items: ShareCrewPhotoItem[]; reason: string; onReason: (reason: string) => void }

function CrewMissingPhotos({ items, reason, onReason }: Props) {
  return (
    <div className="stack">
      <strong>
        還有 {items.length} 項沒拍：{items.map((item) => item.name).join('、')}
      </strong>
      <span>沒辦法拍的話，選一個原因：</span>
      <div className="chip-row" role="group" aria-label="沒拍的原因">
        {reasons.map((choice) => (
          <button key={choice} type="button" className={`chip-link${reason === choice ? ' chip-link--active' : ''}`} aria-pressed={reason === choice} onClick={() => onReason(choice)}>
            {choice}
          </button>
        ))}
      </div>
      <input className="input" aria-label="其他原因" placeholder="或自己寫原因" maxLength={maxReasonLength} value={reasons.includes(reason) ? '' : reason} onChange={(event) => onReason(event.target.value)} />
    </div>
  )
}

export default CrewMissingPhotos

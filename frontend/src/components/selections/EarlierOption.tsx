import { Link } from 'react-router'
import { photoUrl, thumbUrl } from '../../api/client.ts'
import type { Selection } from '../../api/types.ts'
import { priceDeltaText } from '../../lib/selectionPrice.ts'
import { selectionAnchor, selectionTitle } from '../../lib/selections.ts'
import { answerText, changeOrderText } from '../../lib/selectionHistory.ts'
import type { Run } from './SelectionTradeEditor.tsx'
import { useOptionMenu } from './useOptionMenu.tsx'

const outcomes: Record<Selection['status'], string> = { draft: '', confirmed: '之前選定', declined: '業主沒選', rejected: '業主都不喜歡' }

type Props = { selection: Selection; run: Run; onDeleted: (selection: Selection) => void; onView: (photoId: number) => void }

function EarlierOption({ selection, run, onDeleted, onView }: Props) {
  const { id, spec, status, photoIds, clientComment, changeOrderId } = selection
  const { menu, after } = useOptionMenu({ selection, run, onDeleted })
  const changeOrder = changeOrderText(selection)
  return (
    <li id={selectionAnchor(id)} className="earlier__option">
      <div className="earlier__row">
        {photoIds.length > 0 && (
          <button type="button" className="earlier__photo" aria-label={`看大圖：${spec}`} onClick={() => onView(photoIds[0])}>
            <img src={thumbUrl(photoUrl(photoIds[0]))} alt={`${selectionTitle(selection)} 樣品照片`} loading="lazy" />
          </button>
        )}
        <div className="earlier__text">
          <span>{spec}</span>
          <span className="muted">{[outcomes[status], priceDeltaText(selection.priceDelta)].filter(Boolean).join('・')}</span>
          {status !== 'declined' && answerText(selection) && <span className="muted">{answerText(selection)}</span>}
          {clientComment && <span className="pre-wrap">業主說：{clientComment}</span>}
          {changeOrderId && changeOrder && <Link to={`/change-orders/${changeOrderId}`}>{changeOrder}</Link>}
        </div>
        {menu}
      </div>
      {after}
    </li>
  )
}

export default EarlierOption

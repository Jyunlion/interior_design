import { Link } from 'react-router'
import type { FamilyOpinion, Selection } from '../../api/types.ts'
import { familyComments, likedBy, whoSaid } from '../../lib/family.ts'
import { ownPurchaseText, priceDeltaText } from '../../lib/selectionPrice.ts'
import { selectionAnchor } from '../../lib/selections.ts'
import { answerText, changeOrderText } from '../../lib/selectionHistory.ts'
import FamilyNames from '../FamilyNames.tsx'
import FamilyWords from '../FamilyWords.tsx'
import type { Run } from './SelectionTradeEditor.tsx'
import { useOptionMenu } from './useOptionMenu.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

const outcomes: Record<Selection['status'], string> = { draft: '', confirmed: '之前選定', declined: '業主沒選', rejected: '業主都不喜歡' }

type Props = { selection: Selection; family: FamilyOpinion[]; run: Run; onDeleted: (selection: Selection) => void; onView: (photoId: number) => void }

function EarlierOption({ selection, family, run, onDeleted, onView }: Props) {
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
          <span className="muted">{[outcomes[status], ownPurchaseText(selection, '業主') || priceDeltaText(selection.priceDelta)].filter(Boolean).join('・')}</span>
          {answerText(selection) && <span className="muted">{answerText(selection)}</span>}
          <FamilyNames text={likedBy(whoSaid(family, { selectionId: id }))} />
          <FamilyWords comments={familyComments(family, [id])} />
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

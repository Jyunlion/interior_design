import type { ShareCrewSelection } from '../../api/types.ts'
import { crewSelectionsMeta, crewSwapHold, onHold } from '../../lib/crewSelections.ts'
import PhotoLinks from '../PhotoLinks.tsx'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

function selectionBadge(selection: ShareCrewSelection): string {
  if (selection.waiting) {
    return '待確認'
  }
  if (selection.changing) {
    return '業主想換'
  }
  return selection.priceUnsigned ? '價錢還沒簽' : '業主已選定'
}

function CrewSelections({ token, selections }: { token: string; selections: ShareCrewSelection[] }) {
  if (selections.length === 0) {
    return null
  }
  const anyHeld = selections.some(onHold)
  const showsSpecs = selections.some((selection) => !selection.waiting)
  return (
    <ShareFold icon={<CrewIcon shape="selections" />} id="crew-selections-title" title="業主選定的材料" meta={crewSelectionsMeta(selections)} metaTone={anyHeld ? 'part' : undefined}>
      <ul className="group">
        {selections.map((selection, index) => {
          const title = selectionTitle(selection)
          return (
            <li key={index} className="group__item">
              <div className="row">
                <span className="group__title">{title}</span>
                <span className={`badge badge--${onHold(selection) ? 'warning' : 'confirmed'}`}>{selectionBadge(selection)}</span>
              </div>
              {selection.waiting ? (
                <p className="text-danger">還在等業主確認，先不要施作</p>
              ) : (
                <>
                  {selection.changing && <p className="text-danger">{crewSwapHold}</p>}
                  {!selection.changing && selection.priceUnsigned && <p className="text-danger">款式定了，價錢還沒簽，先等設計師通知</p>}
                  <p>
                    {selection.changing && '原本選的：'}
                    {selection.spec}
                  </p>
                  {selection.surfaces && <p>用在：{selection.surfaces.join('、')}</p>}
                  {selection.note && <p className="muted pre-wrap">{selection.note}</p>}
                  <PhotoLinks ids={selection.photoIds} srcFor={(id) => sharePhotoUrl(token, id)} alt={`${title} 樣品照片`} />
                </>
              )}
            </li>
          )
        })}
      </ul>
      {showsSpecs && <p className="hint">現場的料和這裡不一樣，先不要施作，請直接 LINE 設計師。</p>}
    </ShareFold>
  )
}

export default CrewSelections

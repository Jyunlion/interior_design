import { sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ShareCrewSelection } from '../../api/types.ts'
import { crewSelectionsMeta, onHold } from '../../lib/crewSelections.ts'
import { selectionTitle } from '../../lib/selections.ts'
import ShareFold from './ShareFold.tsx'

function SelectionPhotos({ token, title, photoIds }: { token: string; title: string; photoIds: number[] }) {
  if (photoIds.length === 0) {
    return null
  }
  return (
    <div className="photo-grid">
      {photoIds.map((id) => (
        <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
          <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${title} 樣品照片`} loading="lazy" />
        </a>
      ))}
    </div>
  )
}

function selectionBadge(selection: ShareCrewSelection): string {
  if (selection.waiting) {
    return '待確認'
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
    <ShareFold id="crew-selections-title" title="業主選定的材料" meta={crewSelectionsMeta(selections)} metaTone={anyHeld ? 'danger' : undefined}>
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
                  {selection.priceUnsigned && <p className="text-danger">款式定了，價錢還沒簽，先等設計師通知</p>}
                  <p>{selection.spec}</p>
                  {selection.surfaces && <p>用在：{selection.surfaces.join('、')}</p>}
                  {selection.note && <p className="muted pre-wrap">{selection.note}</p>}
                  <SelectionPhotos token={token} title={title} photoIds={selection.photoIds} />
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

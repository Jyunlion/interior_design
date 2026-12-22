import { sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ShareCrewSelection } from '../../api/types.ts'
import { crewSelectionsMeta } from '../../lib/crewSelections.ts'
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

function CrewSelections({ token, selections, done }: { token: string; selections: ShareCrewSelection[]; done: boolean }) {
  if (selections.length === 0) {
    return null
  }
  const anyWaiting = selections.some((selection) => selection.waiting)
  return (
    <ShareFold
      id="crew-selections-title"
      title="業主選定的材料"
      meta={crewSelectionsMeta(selections)}
      metaTone={anyWaiting ? 'danger' : undefined}
      defaultOpen={!done}
    >
      <ul className="group">
        {selections.map((selection, index) => {
          const title = selectionTitle(selection)
          return (
            <li key={index} className="group__item">
              <div className="row">
                <span className="group__title">{title}</span>
                <span className={`badge badge--${selection.waiting ? 'warning' : 'confirmed'}`}>{selection.waiting ? '待確認' : '業主已確認'}</span>
              </div>
              {selection.waiting ? (
                <p className="text-danger">還在等業主確認，先不要施作</p>
              ) : (
                <>
                  <p>{selection.spec}</p>
                  {selection.note && <p className="muted pre-wrap">{selection.note}</p>}
                  <SelectionPhotos token={token} title={title} photoIds={selection.photoIds} />
                </>
              )}
            </li>
          )
        })}
      </ul>
      {selections.length > (anyWaiting ? 1 : 0) && <p className="hint">現場的料和這裡不一樣，先不要施作，請直接 LINE 設計師。</p>}
    </ShareFold>
  )
}

export default CrewSelections

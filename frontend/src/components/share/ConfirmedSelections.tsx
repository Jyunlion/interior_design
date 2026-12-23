import { sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { Selection } from '../../api/types.ts'
import ShareFold from './ShareFold.tsx'

function ConfirmedSelections({ token, selections }: { token: string; selections: Selection[] }) {
  if (selections.length === 0) {
    return null
  }
  return (
    <ShareFold id="confirmed-selections-title" title="已確認的選材" meta={`${selections.length} 項`}>
      <ul className="group">
        {selections.map((selection) => {
          const title = [selection.location, selection.item].filter(Boolean).join('・')
          return (
            <li key={selection.id} className="group__item">
              <span className="group__title">{title}</span>
              <span>{selection.spec}</span>
              {selection.photoIds.length > 0 && (
                <div className="photo-grid">
                  {selection.photoIds.map((id) => (
                    <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                      <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${title} 樣品照片`} loading="lazy" />
                    </a>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </ShareFold>
  )
}

export default ConfirmedSelections

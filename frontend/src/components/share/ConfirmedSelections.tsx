import type { Selection } from '../../api/types.ts'
import PhotoLinks from '../PhotoLinks.tsx'
import ShareFold from './ShareFold.tsx'
import { sharePhotoUrl } from '../../api/shareUrls.ts'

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
              <PhotoLinks ids={selection.photoIds} srcFor={(id) => sharePhotoUrl(token, id)} alt={`${title} 樣品照片`} />
            </li>
          )
        })}
      </ul>
    </ShareFold>
  )
}

export default ConfirmedSelections

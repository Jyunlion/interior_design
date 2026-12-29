import type { Selection } from '../../api/types.ts'
import SharePhotos from './SharePhotos.tsx'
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
              <SharePhotos token={token} ids={selection.photoIds} title={title} spec={selection.spec} />
            </li>
          )
        })}
      </ul>
    </ShareFold>
  )
}

export default ConfirmedSelections

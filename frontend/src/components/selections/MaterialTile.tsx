import { Link, type Path } from 'react-router'
import { photoUrl, thumbUrl } from '../../api/client.ts'
import { isOpenPlace, photographable, placeStateLabels, specsText, type MaterialPlace } from '../../lib/materialWall.ts'
import { optionLetter } from '../../lib/selections.ts'
import AddSelectionPhoto from './AddSelectionPhoto.tsx'

const mostSwatches = 3

type Props = {
  place: MaterialPlace
  to: Partial<Path>
  linkState: object
  replace: boolean
  opened: boolean
  withSpace: boolean
  saved: string
  onOpen: () => void
  onPhotoAdded: () => void
}

function Swatches({ place }: { place: MaterialPlace }) {
  const shown = place.current.slice(0, mostSwatches)
  const count = place.current.length > 1 && <span className="swatches__count">{place.current.length} 選 1</span>
  if (shown.every(({ photoIds }) => photoIds.length === 0)) {
    return (
      <span className="swatches swatches--card">
        <span aria-hidden="true">{place.item}</span>
        {count}
      </span>
    )
  }
  return (
    <span className="swatches">
      {shown.map(({ id, photoIds }, index) =>
        photoIds.length > 0 ? (
          <img key={id} src={thumbUrl(photoUrl(photoIds[0]))} alt="" loading="lazy" decoding="async" />
        ) : (
          <span key={id} className="swatches__blank" aria-hidden="true">
            {optionLetter(index)}
          </span>
        ),
      )}
      {count}
    </span>
  )
}

function MaterialTile({ place, to, linkState, replace, opened, withSpace, saved, onOpen, onPhotoAdded }: Props) {
  const { id, location, item, state } = place
  const open = isOpenPlace(place)
  const bare = photographable(place)
  return (
    <li className={`material-tile${open ? ' material-tile--open' : ''}`}>
      <Link className="material-tile__link" data-tile={id} to={to} state={linkState} replace={replace} aria-current={opened || undefined} onClick={onOpen}>
        <Swatches place={place} />
        <span className="material-tile__name">
          {location && <span className={withSpace ? undefined : 'visually-hidden'}>{location}・</span>}
          {item}
        </span>
        <span className="material-tile__spec">{specsText(place)}</span>
        {!saved && <span className="material-tile__state">{placeStateLabels[state]}</span>}
      </Link>
      {saved && (
        <span className="material-tile__saved" role="status">
          ✓ {saved}
        </span>
      )}
      {bare && <AddSelectionPhoto selection={bare} className="material-tile__add" onAdded={onPhotoAdded} />}
    </li>
  )
}

export default MaterialTile

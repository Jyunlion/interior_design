import { Link, type Path } from 'react-router'
import { isOpenPlace, photographable, placeStateText, specsText, decidedPrice } from '../../lib/materialWall.ts'
import type { MaterialPlace } from '../../lib/materialWall.ts'
import AddSelectionPhoto from './AddSelectionPhoto.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { optionLetter } from '../../lib/format.ts'

const mostSwatches = 3

type Props = {
  place: MaterialPlace
  to: Partial<Path>
  linkState: object
  replace: boolean
  opened: boolean
  withSpace: boolean
  saved: string
  onAddOption: () => void
  onOpen: () => void
  onPhotoAdded: () => void
}

function Swatches({ place }: { place: MaterialPlace }) {
  const shown = place.current.slice(0, mostSwatches)
  const count = place.current.length > 1 && <span className="swatches__count">{place.current.length} 選 1</span>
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

function MaterialTile({ place, to, linkState, replace, opened, withSpace, saved, onAddOption, onOpen, onPhotoAdded }: Props) {
  const { id, location, item } = place
  const open = isOpenPlace(place)
  const price = decidedPrice(place)
  const bare = photographable(place)
  const alone = place.state === 'choosing' && place.current.length === 1 && Boolean(place.current[0].unasked)
  const pictured = place.current.some(({ photoIds }) => photoIds.length > 0)
  return (
    <li className={`material-tile${open ? ' material-tile--open' : ''}${pictured ? '' : ' material-tile--plain'}`}>
      <Link className="material-tile__link" data-tile={id} to={to} state={linkState} replace={replace} aria-current={opened || undefined} onClick={onOpen}>
        {pictured && <Swatches place={place} />}
        <span className="material-tile__name">
          {location && <span className={withSpace ? undefined : 'visually-hidden'}>{location}・</span>}
          {item}
        </span>
        <span className="material-tile__spec">{specsText(place)}</span>
        {!pictured && place.current.length > 1 && <span className="material-tile__count">{place.current.length} 選 1</span>}
        {price && <span className={price.open ? 'material-tile__price material-tile__price--open' : 'material-tile__price'}>{price.text}</span>}
        {!saved && <span className="material-tile__state">{placeStateText(place)}</span>}
      </Link>
      {saved && (
        <span className="material-tile__saved" role="status">
          ✓ {saved}
        </span>
      )}
      {alone && (
        <button type="button" className="button button--quiet button--small material-tile__option" aria-label={`再加一款讓業主選：${place.title}`} onClick={onAddOption}>
          ＋ 再加一款
        </button>
      )}
      {bare && <AddSelectionPhoto selection={bare} className="material-tile__add" onAdded={onPhotoAdded} />}
    </li>
  )
}

export default MaterialTile

import { Link } from 'react-router'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

type Props = { to: string; label?: string; title: string; detail?: (string | false | null | undefined)[]; state?: string; done?: string; photo?: number | null; amount?: string }

function SpaceRow({ to, label, title, detail = [], state, done, photo, amount }: Props) {
  const details = detail.filter(Boolean)
  return (
    <li>
      <Link className={`space-row${photo === undefined ? '' : ' space-row--photo'}`} to={to}>
        {photo !== undefined && <span className="space-row__photo">{photo !== null && <img src={thumbUrl(photoUrl(photo))} alt="" loading="lazy" />}</span>}
        <span className="space-row__main">
          <span>
            {label && <span className="space-row__label">{label}</span>}
            {title && <span className="space-row__title">{title}</span>}
          </span>
          {details.length > 0 && (
            <span className="space-row__detail">
              {details.map((part, index) => (
                <span key={index}>
                  {part}
                  {index < details.length - 1 && '・'}
                </span>
              ))}
            </span>
          )}
        </span>
        {state && <span className="space-open">{state}</span>}
        {done && <span className="space-row__done">{done}</span>}
        {amount && <span className="space-row__amount">{amount}</span>}
      </Link>
    </li>
  )
}

export default SpaceRow

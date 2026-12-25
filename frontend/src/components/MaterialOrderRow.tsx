import { useId, type ReactNode } from 'react'
import { photoUrl, thumbUrl } from '../api/client.ts'
import '../styles/material-order-row.css'

type Props = {
  title: string
  meta: string
  alert?: string
  badge?: ReactNode
  note?: ReactNode
  photoId?: number
  open: boolean
  onToggle: () => void
  action?: ReactNode
  below?: ReactNode
  children: ReactNode
}

function MaterialOrderRow({ title, meta, alert, badge, note, photoId, open, onToggle, action, below, children }: Props) {
  const moreId = useId()
  return (
    <li className="order-row">
      <div className="order-row__head">
        <button type="button" className="order-row__toggle" aria-expanded={open} aria-controls={open ? moreId : undefined} onClick={onToggle}>
          {photoId !== undefined && <img className="order-row__photo" src={thumbUrl(photoUrl(photoId))} alt="" loading="lazy" />}
          <span className="order-row__main">
            <span className="order-row__title">
              <span className="group__title">{title}</span> {badge}
            </span>{' '}
            <span className="muted">{meta}</span> {alert && <span className="order-row__alert text-danger">{alert}</span>} {note}
          </span>
        </button>
        {action}
      </div>
      {below && <div className="order-row__below">{below}</div>}
      {open && (
        <div id={moreId} className="order-row__more stack">
          {children}
        </div>
      )}
    </li>
  )
}

export default MaterialOrderRow

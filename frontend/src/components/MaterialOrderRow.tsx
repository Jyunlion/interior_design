import { useId, type ReactNode } from 'react'
import FirstMark from './FirstMark.tsx'
import '../styles/material-order-row.css'
import { photoUrl, thumbUrl } from '../api/fileUrls.ts'

type Props = {
  title: string
  meta: ReactNode
  alert?: string
  alertTone?: 'danger' | 'warning' | 'plain'
  first?: boolean
  badge?: ReactNode
  note?: ReactNode
  photoId?: number
  timeline?: ReactNode
  open: boolean
  onToggle: () => void
  action?: ReactNode
  below?: ReactNode
  children: ReactNode
}

function MaterialOrderRow({ title, meta, alert, alertTone = 'danger', first = false, badge, note, photoId, timeline, open, onToggle, action, below, children }: Props) {
  const moreId = useId()
  return (
    <li className={first ? 'order-row order-row--first' : 'order-row'}>
      {first && <FirstMark />}
      <div className="order-row__head">
        <button type="button" className="order-row__toggle" aria-expanded={open} aria-controls={open ? moreId : undefined} onClick={onToggle}>
          {photoId !== undefined && <img className="order-row__photo" src={thumbUrl(photoUrl(photoId))} alt="" loading="lazy" />}
          <span className="order-row__main">
            <span className="order-row__title">
              <span className="group__title">{title}</span> {badge}
            </span>{' '}
            <span className="muted">{meta}</span> {alert && <span className={timeline ? 'visually-hidden' : `order-row__alert${alertTone === 'plain' ? '' : ` text-${alertTone}`}`}>{alert}</span>} {timeline} {note}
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

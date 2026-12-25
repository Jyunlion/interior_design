import { Link } from 'react-router'
import type { WaitingRow } from '../lib/siteMaterials.ts'
import LineShareLink from './LineShareLink.tsx'
import '../styles/material-order-row.css'

type Props = { row: WaitingRow; urgent: boolean; remind?: { message: string; onReminded: () => void } }

function WaitingMaterialRow({ row, urgent, remind }: Props) {
  const { title, meta, when, note, step } = row
  return (
    <li className="order-row">
      <div className="order-row__head">
        <div className="order-row__plain">
          <span className="order-row__main">
            <span className="group__title">{title}</span> <span className="muted">{meta}</span>{' '}
            {when && <span className={urgent ? 'order-row__alert text-danger' : 'muted'}>{when}</span>} {note && <span className="order-row__asked muted">{note}</span>}
          </span>
        </div>
        {remind ? (
          <LineShareLink className="button button--small button--line" label={`LINE 催業主選：${title}`} message={remind.message} onShared={remind.onReminded}>
            催業主
          </LineShareLink>
        ) : (
          <Link className={`button button--small button--${step.tone}`} aria-label={`${step.text}：${title}`} to={step.to}>
            {step.text}
          </Link>
        )}
      </div>
    </li>
  )
}

export default WaitingMaterialRow

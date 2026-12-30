import { Link } from 'react-router'
import type { MaterialWhen, WaitingRow } from '../lib/siteMaterials.ts'
import type { MaterialStep } from '../lib/materialSteps.ts'
import FirstMark from './FirstMark.tsx'
import LineShareLink from './LineShareLink.tsx'
import MaterialTimeline from './MaterialTimeline.tsx'
import '../styles/material-order-row.css'

type Props = { row: WaitingRow; when: MaterialWhen; steps: MaterialStep[]; today: string; first: boolean; remind?: { message: string; count: number; onReminded: () => void } }

const pressing: MaterialWhen[] = ['late', 'tight']

function toneOf(when: MaterialWhen, first: boolean) {
  if (!pressing.includes(when)) {
    return 'muted'
  }
  return `order-row__alert${first ? ` text-${when === 'late' ? 'danger' : 'warning'}` : ''}`
}

function WaitingMaterialRow({ row, when, steps, today, first, remind }: Props) {
  const { title, meta, note, step } = row
  const together = first && remind && remind.count > 1 ? `這一案 ${remind.count} 項還沒選，一則訊息一起催` : ''
  return (
    <li className={first ? 'order-row order-row--first' : 'order-row'}>
      {first && <FirstMark />}
      <div className="order-row__head">
        <div className="order-row__plain">
          <span className="order-row__main">
            <span className="group__title">{title}</span> <span className="muted">{meta}</span>{' '}
            {row.when && <span className={steps.length > 0 ? 'visually-hidden' : toneOf(when, first)}>{row.when}</span>} {steps.length > 0 && <MaterialTimeline steps={steps} today={today} />} {note && <span className="order-row__asked muted">{note}</span>}
            {together && <span className="muted">{together}</span>}
          </span>
        </div>
        {remind ? (
          <LineShareLink className={`button button--small ${first ? 'button--line' : 'button--secondary'}`} label={`LINE 催業主選：${title}`} message={remind.message} onShared={remind.onReminded}>
            催業主
          </LineShareLink>
        ) : (
          <Link className={`button button--small ${first ? 'button--primary' : 'button--secondary'}`} aria-label={`${step.text}：${title}`} to={step.to}>
            {step.text}
          </Link>
        )}
      </div>
    </li>
  )
}

export default WaitingMaterialRow

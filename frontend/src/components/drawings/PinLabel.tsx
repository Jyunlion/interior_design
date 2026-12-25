import { Link } from 'react-router'
import type { PlanPinKind } from '../../api/types.ts'
import PlanMark from '../plan/PlanMark.tsx'

type Props = { kind: PlanPinKind; number?: number; title: string; detail: string; to?: string }

function PinLabel({ kind, number, title, detail, to }: Props) {
  const text = (
    <>
      <PlanMark kind={kind} number={number} />
      <span className="sheet-label__text">
        <strong>{title}</strong>
        {detail && <span>{detail}</span>}
      </span>
    </>
  )
  return to ? (
    <Link className="sheet-label__card" to={to} draggable={false}>
      {text}
      <span aria-hidden="true">›</span>
    </Link>
  ) : (
    <div className="sheet-label__card">{text}</div>
  )
}

export default PinLabel

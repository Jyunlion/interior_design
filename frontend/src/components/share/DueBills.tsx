import type { ReactNode } from 'react'
import type { ShareOtherDue } from '../../api/types.ts'
import { formatDay } from '../../lib/dateText.ts'
import Money from '../Money.tsx'
import '../../styles/due-bills.css'

type Props = { other: ShareOtherDue; bill: ReactNode; canReport: boolean; reportable: number }

function DueBills({ other, bill, canReport, reportable }: Props) {
  return (
    <>
      <ul className="due-bills" aria-label="這次要付的每一筆">
        {bill && <li className="stack">{bill}</li>}
        {other.lines.map((line, index) => (
          <li key={`${line.name}-${index}`}>
            <div className="row">
              <strong>{line.name}</strong>
              <Money amount={line.amount} />
            </div>
            <p className="muted">付款期限 {formatDay(line.dueOn)}</p>
            {canReport && !line.reportableId && <p className="muted">已回報過幾次，等設計師確認後才能再回報這筆。</p>}
          </li>
        ))}
      </ul>
      {reportable > 1 && <p className="hint">可以一次匯，在這裡回報一次就好；也可以分開付。</p>}
      {reportable === 0 && <p className="hint">每一筆都有自己的請款連結。</p>}
    </>
  )
}

export default DueBills

import { useState } from 'react'
import { Link } from 'react-router'
import type { PaymentMilestone, Receivable, Studio } from '../../api/types.ts'
import { installmentPath } from '../../lib/billingTrigger.ts'
import { howLongText, isLate, lastContactLines, partPaidText } from '../../lib/moneyDue.ts'
import { formatNearDate } from '../../lib/format.ts'
import { deadlineLabel } from '../../lib/payments.ts'
import type { Loaded } from '../../lib/useLoaded.ts'
import Money from '../Money.tsx'
import OwedActions from './OwedActions.tsx'
import RecordPayment from './RecordPayment.tsx'

export type OwedRowProps = {
  receivable: Receivable
  today: string
  sendsFirst: boolean
  studio: Loaded<Studio>
  onReminded: (id: number) => void
  onPaid: (receivable: Receivable, paid: PaymentMilestone) => void
}

export function OwedListRow({ receivable, today, onPaid, ...actions }: OwedRowProps) {
  const [paying, setPaying] = useState(false)
  const paid = (milestone: PaymentMilestone) => {
    setPaying(false)
    onPaid(receivable, milestone)
  }
  return (
    <li className="owed">
      <Link className="group__link owed__link" to={installmentPath(receivable.caseId, receivable.milestoneId)}>
        <span className="group__main">
          <span className="group__title">{receivable.caseName}</span>
          <span>{receivable.name}</span>
        </span>
        <span className="group__aside">
          <Money amount={receivable.amount} />
          <strong className={isLate(receivable) ? 'text-danger' : 'owed__when'}>{howLongText(receivable, today)}</strong>
        </span>
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
      <p className="muted owed__facts">{[partPaidText(receivable), deadlineLabel(receivable.dueOn), ...lastContactLines(receivable)].filter(Boolean).join('・')}</p>
      {paying ? (
        <RecordPayment receivable={receivable} onPaid={paid} onCancel={() => setPaying(false)} />
      ) : (
        <div className="owed__actions">
          <OwedActions receivable={receivable} onPay={() => setPaying(true)} {...actions} />
        </div>
      )}
    </li>
  )
}

export function OwedTableRow({ receivable, today, onPaid, ...actions }: OwedRowProps) {
  const [paying, setPaying] = useState(false)
  const paid = (milestone: PaymentMilestone) => {
    setPaying(false)
    onPaid(receivable, milestone)
  }
  const path = installmentPath(receivable.caseId, receivable.milestoneId)
  const partPaid = partPaidText(receivable)
  return (
    <>
      <tr>
        <th scope="row">
          <Link to={path}>{receivable.caseName}</Link>
        </th>
        <td>{receivable.name}</td>
        <td className="owed-table__number">
          <Money amount={receivable.amount} />
          {partPaid && <span className="muted">{partPaid}</span>}
        </td>
        <td className="owed-table__short">{formatNearDate(receivable.dueOn)}</td>
        <td className="owed-table__short">
          <strong className={isLate(receivable) ? 'text-danger' : 'owed__when'}>{isLate(receivable) ? `${receivable.daysOverdue} 天` : howLongText(receivable, today)}</strong>
        </td>
        <td className="muted">
          {lastContactLines(receivable).map((line) => (
            <span key={line}>{line}</span>
          ))}
        </td>
        <td>
          <span className="owed__actions">
            <OwedActions short receivable={receivable} onPay={() => setPaying(true)} {...actions} />
          </span>
        </td>
      </tr>
      {paying && (
        <tr>
          <td colSpan={7}>
            <RecordPayment receivable={receivable} onPaid={paid} onCancel={() => setPaying(false)} />
          </td>
        </tr>
      )}
    </>
  )
}

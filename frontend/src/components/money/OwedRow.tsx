import { useState } from 'react'
import { Link } from 'react-router'
import type { PaymentMilestone, Receivable, Studio } from '../../api/types.ts'
import { howLongText, isLate, lastContactLines, partPaidText } from '../../lib/moneyDue.ts'
import { caseLabel } from '../../lib/caseLabel.ts'
import { formatNearDate } from '../../lib/format.ts'
import { deadlineLabel } from '../../lib/payments.ts'
import type { Loaded } from '../../lib/useLoaded.ts'
import Money from '../Money.tsx'
import OwedActions from './OwedActions.tsx'
import RecordPayment from './RecordPayment.tsx'
import { installmentPath } from '../../lib/casePlaces.ts'

export type OwedRowProps = {
  receivable: Receivable
  remindTogether: Receivable[]
  dueTogether: number
  today: string
  sendsFirst: boolean
  studio: Loaded<Studio>
  onReminded: (ids: number[]) => void
  onPaid: (receivable: Receivable, paid: PaymentMilestone) => void
  onAlreadySent: () => unknown
}

export function OwedListRow({ receivable, today, onPaid, onAlreadySent, ...actions }: OwedRowProps) {
  const [paying, setPaying] = useState(false)
  const paid = (milestone: PaymentMilestone) => {
    setPaying(false)
    onPaid(receivable, milestone)
  }
  return (
    <li className="owed">
      <Link className="group__link owed__link" to={installmentPath(receivable.caseId, receivable.milestoneId)}>
        <span className="group__main">
          <span className="group__title">{caseLabel(receivable)}</span>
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
        <RecordPayment receivable={receivable} onPaid={paid} onAlreadySent={onAlreadySent} onCancel={() => setPaying(false)} />
      ) : (
        <div className="owed__actions">
          <OwedActions receivable={receivable} today={today} onPay={() => setPaying(true)} {...actions} />
        </div>
      )}
    </li>
  )
}

export function OwedTableRow({ receivable, today, onPaid, onAlreadySent, ...actions }: OwedRowProps) {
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
          <Link to={path}>{caseLabel(receivable)}</Link>
        </th>
        <td>{receivable.name}</td>
        <td className="owed-table__number">
          <Money amount={receivable.amount} />
          {partPaid && <span className="muted">{partPaid}</span>}
        </td>
        <td className="owed-table__short">
          <strong className={isLate(receivable) ? 'text-danger' : 'owed__when'}>{howLongText(receivable, today)}</strong>
          <span className="muted">{formatNearDate(receivable.dueOn)}</span>
        </td>
        <td className="muted">
          {lastContactLines(receivable).map((line) => (
            <span key={line}>{line}</span>
          ))}
        </td>
        <td>
          <span className="owed__actions">
            <OwedActions short receivable={receivable} today={today} onPay={() => setPaying(true)} {...actions} />
          </span>
        </td>
      </tr>
      {paying && (
        <tr>
          <td colSpan={6}>
            <RecordPayment receivable={receivable} onPaid={paid} onAlreadySent={onAlreadySent} onCancel={() => setPaying(false)} />
          </td>
        </tr>
      )}
    </>
  )
}

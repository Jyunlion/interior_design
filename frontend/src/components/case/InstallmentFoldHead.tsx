import type { PaymentMilestone } from '../../api/types.ts'
import { formatNearDate, unbrokenMoney } from '../../lib/format.ts'
import { lateDaysOf } from '../../lib/paymentStory.ts'
import { deadlineLabel, paymentBalanceText } from '../../lib/payments.ts'
import Money from '../Money.tsx'
import type { SendPhase } from '../../lib/linkOpens.ts'
import { installmentLabel } from '../../lib/installments.ts'
import { paymentShortfall } from '../../lib/paymentText.ts'

const sentWords: Record<SendPhase, string> = { unknown: '已請款', unsent: '', sent: '已傳給業主', seen: '業主看過' }

type Props = { milestone: PaymentMilestone; open: boolean; due: boolean; today: string; phase: SendPhase; note: string; missingInvoice: boolean; onToggle: () => void }

function SettledNote({ milestone, missingInvoice }: Pick<Props, 'milestone' | 'missingInvoice'>) {
  const balance = paymentBalanceText(milestone)
  return (
    <>
      {milestone.paidAt && `${formatNearDate(milestone.paidAt)} `}
      <span className="installment-fold__done">已收款</span>
      {missingInvoice && <span className="text-warning">・沒填發票</span>}
      {balance && `・${balance}`}
    </>
  )
}

function StageStatus({ milestone, open, due, today, phase, note, missingInvoice }: Omit<Props, 'onToggle'>) {
  const { status, dueOn, transferReports = [] } = milestone
  const deadline = dueOn ? `・${deadlineLabel(dueOn)}` : ''
  if (status === 'paid') {
    return <SettledNote milestone={milestone} missingInvoice={missingInvoice} />
  }
  if (transferReports.length > 0) {
    return <strong className="installment-fold__act">業主說已匯款，等你核對</strong>
  }
  if (status === 'overdue') {
    return (
      <span className="text-danger">
        <strong>逾期未付</strong>
        {dueOn && `・過期 ${lateDaysOf(milestone, today)} 天`}
      </span>
    )
  }
  if (status === 'partial') {
    return (
      <>
        <strong className="installment-fold__act">部分收款</strong>・還差 {unbrokenMoney(paymentShortfall(milestone))}
        {deadline}
      </>
    )
  }
  if (status === 'requested') {
    return (
      <>
        {phase === 'unsent' ? <strong className="installment-fold__act">還沒傳給業主</strong> : <span>{sentWords[phase]}</span>}
        {deadline}
      </>
    )
  }
  return due ? <strong className="installment-fold__act">可以請款</strong> : open ? null : note
}

function InstallmentFoldHead({ onToggle, ...shown }: Props) {
  const { milestone, open } = shown
  return (
    <button type="button" className="installment-fold" aria-expanded={open} onClick={onToggle}>
      <span className="group__main">
        <span className="group__title installment-fold__name">{installmentLabel(milestone)}</span>
        <span className="installment-fold__note">
          <StageStatus {...shown} />
        </span>
      </span>
      <Money className="installment-fold__amount" amount={milestone.amount} />
    </button>
  )
}

export default InstallmentFoldHead

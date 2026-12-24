import type { PaymentMilestone } from '../../api/types.ts'
import { formatNearDate } from '../../lib/format.ts'
import { installmentLabel, paymentBalanceText } from '../../lib/payments.ts'
import Money from '../Money.tsx'

type Props = { milestone: PaymentMilestone; open: boolean; note: string; missingInvoice: boolean; onToggle: () => void }

function SettledNote({ milestone, missingInvoice }: Pick<Props, 'milestone' | 'missingInvoice'>) {
  const balance = paymentBalanceText(milestone)
  return (
    <span className="installment-fold__note">
      {milestone.paidAt && `${formatNearDate(milestone.paidAt)} `}
      <span className="installment-fold__done">已收款</span>
      {missingInvoice && <span className="text-warning">・沒填發票</span>}
      {balance && `・${balance}`}
    </span>
  )
}

function InstallmentFoldHead({ milestone, open, note, missingInvoice, onToggle }: Props) {
  return (
    <button type="button" className="installment-fold" aria-expanded={open} onClick={onToggle}>
      <span className="group__main">
        <span className="installment-fold__name">{installmentLabel(milestone)}</span>
        {!open && milestone.status === 'paid' && <SettledNote milestone={milestone} missingInvoice={missingInvoice} />}
        {!open && milestone.status === 'pending' && <span className="installment-fold__note">{note}</span>}
      </span>
      <Money className="installment-fold__amount" amount={milestone.amount} />
    </button>
  )
}

export default InstallmentFoldHead

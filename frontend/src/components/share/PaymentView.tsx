import type { PaymentMilestone, ShareView, Studio } from '../../api/types.ts'
import AdjustmentList from '../AdjustmentList.tsx'
import AdvanceItemList from '../AdvanceItemList.tsx'
import BankAccount from '../BankAccount.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'
import PaymentReceipt from './PaymentReceipt.tsx'
import { formatDate } from '../../lib/format.ts'
import { paymentDueText } from '../../lib/payments.ts'

function PaymentView({ payment, caseInfo, studio }: { payment: PaymentMilestone; caseInfo: ShareView['case']; studio?: Studio }) {
  const dueText = paymentDueText(payment)
  return (
    <section className="stack">
      <div className="card stack">
        <div className="row">
          <strong>{payment.name}</strong>
          <StatusBadge status={payment.status === 'overdue' ? 'requested' : payment.status} />
        </div>
        <p className="share-page__amount">
          <Money amount={payment.amount} />
        </p>
        <AdjustmentList adjustments={payment.adjustments} />
        {payment.advanceItems && payment.advanceItems.length > 0 && (
          <>
            <p className="muted">以下是設計師幫您代墊的款項：</p>
            <AdvanceItemList items={payment.advanceItems} />
          </>
        )}
        {payment.requestedAt && <p className="muted">請款日 {formatDate(payment.requestedAt)}</p>}
        {dueText && <p className={payment.status === 'overdue' ? 'notice notice--warning' : 'notice'}>{dueText}</p>}
        {payment.paidAt && <p className="notice">已於 {formatDate(payment.paidAt)} 收款，謝謝您。</p>}
      </div>
      {payment.status === 'paid' ? (
        <PaymentReceipt payment={payment} caseInfo={caseInfo} studio={studio} />
      ) : (
        <BankAccount studio={studio} />
      )}
    </section>
  )
}

export default PaymentView

import type { PaymentMilestone, ShareView, Studio } from '../../api/types.ts'
import AdjustmentList from '../AdjustmentList.tsx'
import AdvanceItemList from '../AdvanceItemList.tsx'
import BankAccount from '../BankAccount.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'
import PaymentReceipt from './PaymentReceipt.tsx'
import TransferReport from './TransferReport.tsx'
import { formatDate, formatMoney } from '../../lib/format.ts'
import { paymentDueText, paymentShortfall, transferReportedText } from '../../lib/payments.ts'

type PaymentViewProps = { payment: PaymentMilestone; caseInfo: ShareView['case']; studio?: Studio; token?: string; onUpdated?: (view: ShareView) => void }

function PaymentView({ payment, caseInfo, studio, token, onUpdated }: PaymentViewProps) {
  const reported = (payment.transferReports ?? []).length > 0
  const dueText = reported ? '' : paymentDueText(payment)
  const shortfall = paymentShortfall(payment)
  const partlyPaid = payment.status !== 'paid' && payment.paidAmount > 0
  const badge = partlyPaid ? 'partial' : payment.status === 'overdue' ? 'requested' : payment.status
  return (
    <section className="stack">
      <div className="card stack">
        <div className="row">
          <strong>{payment.name}</strong>
          <StatusBadge status={badge} label={badge === 'requested' ? '待付款' : undefined} />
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
        {partlyPaid && (
          <p className="notice">
            已收到您 {formatMoney(payment.paidAmount)}，謝謝您！本期尚待付款 {formatMoney(shortfall)}。
          </p>
        )}
        {(payment.transferReports ?? []).map((report) => (
          <p key={report.id} className="notice">
            {transferReportedText(report)}
          </p>
        ))}
        {dueText && <p className={payment.status === 'overdue' ? 'notice notice--warning' : 'notice'}>{dueText}</p>}
        {payment.paidAt && <p className="notice">已於 {formatDate(payment.paidAt)} 收款，謝謝您。</p>}
      </div>
      {payment.paidAmount > 0 && <PaymentReceipt payment={payment} caseInfo={caseInfo} studio={studio} />}
      {payment.status !== 'paid' && <BankAccount studio={studio} />}
      {token && onUpdated && <TransferReport token={token} payment={payment} onUpdated={onUpdated} />}
    </section>
  )
}

export default PaymentView

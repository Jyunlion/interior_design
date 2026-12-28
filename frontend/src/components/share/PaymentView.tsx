import type { PaymentMilestone, ShareInstallments, ShareOtherDue, ShareView, Studio } from '../../api/types.ts'
import AdvanceItemList from '../AdvanceItemList.tsx'
import BankAccount from '../BankAccount.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'
import InstallmentSchedule from './InstallmentSchedule.tsx'
import NextStep, { SkipForNow } from './NextStep.tsx'
import OtherDue from './OtherDue.tsx'
import PaymentReceipt from './PaymentReceipt.tsx'
import ShareInvoiceInfo from './ShareInvoiceInfo.tsx'
import TransferReport from './TransferReport.tsx'
import { formatDate, unbrokenMoney, wholeAmounts } from '../../lib/format.ts'
import { installmentSummary } from '../../lib/moneyLineState.ts'
import { dueChangedText } from '../../lib/paymentDue.ts'
import { sharedTransferText } from '../../lib/transferBills.ts'
import { installmentLabel } from '../../lib/installments.ts'
import { reportedTransferTotal, paymentShortfall, remainingDueText, paymentDueText, transferReportedLabel, dismissedReportNotice, changeOrderDeltas, changeOrderNotes } from '../../lib/paymentText.ts'

const reportButtonHint = '匯款後請按下方「我已匯款」，填好金額就會通知設計師。'

function bankHint(canReport: boolean, payment: PaymentMilestone, reported: boolean): string | undefined {
  if (!canReport || !payment.requestedAt) {
    return undefined
  }
  return reported || payment.dismissedReport ? '' : reportButtonHint
}

function ChangeOrderNotes({ payment }: { payment: PaymentMilestone }) {
  const notes = changeOrderNotes(changeOrderDeltas(payment.adjustments))
  if (notes.length === 0) {
    return null
  }
  return (
    <ul className="adjustments" aria-label="本期含的變更單">
      {notes.map((note) => (
        <li key={note}>{wholeAmounts(note)}</li>
      ))}
    </ul>
  )
}

type PaymentViewProps = {
  payment: PaymentMilestone
  caseInfo: ShareView['case']
  studio?: Studio
  token?: string
  onUpdated?: (view: ShareView) => void
  installments?: ShareInstallments
  otherDue?: ShareOtherDue
  invoice?: { enabled: boolean; info: ShareView['invoiceInfo'] }
}

function PaymentView({ payment, caseInfo, studio, token, onUpdated, installments, otherDue, invoice }: PaymentViewProps) {
  const reportedAmount = reportedTransferTotal(payment)
  const reported = reportedAmount > 0
  const shortfall = paymentShortfall(payment)
  const dueText = reported ? remainingDueText(payment, Math.max(shortfall - reportedAmount, 0)) : paymentDueText(payment, payment.dismissedReport ? '重新回報' : undefined)
  const partlyPaid = payment.status !== 'paid' && payment.paidAmount > 0
  const fullyReported = reported && payment.status !== 'paid' && shortfall - reportedAmount <= 0
  const badge = fullyReported ? 'received' : partlyPaid ? 'partial' : payment.status === 'overdue' ? 'requested' : payment.status
  const badgeLabels: Record<string, string> = { received: transferReportedLabel, requested: '待付款' }
  const canReport = Boolean(token && onUpdated)
  return (
    <section className="stack">
      <div className="card stack">
        <div className="row">
          <strong>{installmentLabel(payment)}</strong>
          <StatusBadge status={badge} label={badgeLabels[badge]} />
        </div>
        <p className="share-page__amount">
          <Money amount={payment.amount} />
        </p>
        {installments && <p className="installments__summary">{wholeAmounts(installmentSummary(installments))}</p>}
        {(installments?.designCredit ?? 0) > 0 && (
          <p className="hint">工程合約總額已先扣掉設計費 {unbrokenMoney(installments?.designCredit ?? 0)}，這裡的金額都是扣完後的。</p>
        )}
        <ChangeOrderNotes payment={payment} />
        {payment.advanceItems && payment.advanceItems.length > 0 && (
          <>
            <p className="muted">以下是設計師幫您代墊的款項：</p>
            <AdvanceItemList items={payment.advanceItems} />
          </>
        )}
        {payment.requestedAt && <p className="muted">請款日 {formatDate(payment.requestedAt)}</p>}
        {partlyPaid && (
          <p className="notice">
            已收到您 {unbrokenMoney(payment.paidAmount)}，謝謝您！{!reported && `本期尚待付款 ${unbrokenMoney(shortfall)}。`}
          </p>
        )}
        {payment.dismissedReport && payment.status !== 'paid' && (
          <p className="notice notice--warning" role="status">
            {wholeAmounts(dismissedReportNotice(payment.dismissedReport))}
          </p>
        )}
        {reported && payment.status !== 'paid' && <p className="notice">您已回報匯款 {unbrokenMoney(reportedAmount)}（等待設計師確認）{sharedTransferText(payment.transferReports)}</p>}
        {dueChangedText(payment) && <p className="notice notice--warning">{dueChangedText(payment)}。</p>}
        {dueText && <p className={payment.status === 'overdue' ? 'notice notice--warning' : 'notice'}>{dueText}</p>}
        {payment.paidAt && <p className="notice">已於 {formatDate(payment.paidAt)} 收款，謝謝您。</p>}
        {otherDue && <OtherDue other={otherDue} thisBill={payment.status === 'paid' || fullyReported ? 'done' : reported ? 'partly-reported' : 'due'} canReport={canReport} />}
      </div>
      {payment.paidAmount > 0 && <PaymentReceipt payment={payment} caseInfo={caseInfo} studio={studio} />}
      {payment.status !== 'paid' && <BankAccount studio={studio} hint={bankHint(canReport, payment, reported)} />}
      {token && onUpdated && <TransferReport token={token} payment={payment} otherDue={otherDue} onUpdated={onUpdated} />}
      {reported || payment.status === 'paid' ? <NextStep /> : canReport && <SkipForNow />}
      {token && onUpdated && invoice?.enabled && <ShareInvoiceInfo token={token} info={invoice.info ?? null} clientName={caseInfo.clientName} onUpdated={onUpdated} />}
      {installments && <InstallmentSchedule plan={installments} showSummary={false} title={payment.kind === 'design' ? '設計費分期' : '工程款分期'} />}
    </section>
  )
}

export default PaymentView

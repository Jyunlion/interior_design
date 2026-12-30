import type { PaymentMilestone, ShareInstallments, ShareOtherDue, ShareView, Studio } from '../../api/types.ts'
import AdvanceItemList from '../AdvanceItemList.tsx'
import BankAccount from './BankAccount.tsx'
import DueBills from './DueBills.tsx'
import InstallmentProgress from './InstallmentProgress.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'
import InstallmentSchedule from './InstallmentSchedule.tsx'
import NextStep, { SkipForNow } from './NextStep.tsx'
import PaymentReceipt from './PaymentReceipt.tsx'
import ShareInvoiceInfo from './ShareInvoiceInfo.tsx'
import TransferReport from './TransferReport.tsx'
import { formatDate, unbrokenMoney, wholeAmounts } from '../../lib/format.ts'
import { dueChangedText } from '../../lib/paymentDue.ts'
import { openTransferBills, sharedTransferText, type TransferBill } from '../../lib/transferBills.ts'
import { installmentLabel } from '../../lib/installments.ts'
import { dueOnBill, reportedTransferTotal, remainingDueText, paymentDueText, transferReportedLabel, dismissedReportNotice, changeOrderDeltas, changeOrderNotes } from '../../lib/paymentText.ts'

const reportButtonHint = '匯款後請按下方「我已匯款」，填好金額就會通知設計師。'

function bankHint(canReport: boolean, payment: PaymentMilestone, bills: TransferBill[]): string | undefined {
  if (!canReport || !payment.requestedAt) {
    return undefined
  }
  const [first] = bills
  const reportsThisFirst = first?.id === payment.id && !reportedTransferTotal(payment) && !payment.dismissedReport
  return first && (first.id !== payment.id || reportsThisFirst) ? reportButtonHint : ''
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

function BillNotes({ payment }: { payment: PaymentMilestone }) {
  const reportedAmount = reportedTransferTotal(payment)
  const reported = reportedAmount > 0
  const paid = payment.status === 'paid'
  const dueText = reported ? remainingDueText(payment, dueOnBill(payment)) : paymentDueText(payment, payment.dismissedReport ? '重新回報' : undefined)
  return (
    <>
      <ChangeOrderNotes payment={payment} />
      {payment.advanceItems && payment.advanceItems.length > 0 && (
        <>
          <p className="muted">以下是設計師幫您代墊的款項：</p>
          <AdvanceItemList items={payment.advanceItems} />
        </>
      )}
      {!paid && payment.paidAmount > 0 && (
        <p className="notice">
          這期 {unbrokenMoney(payment.amount)}，已收到您 {unbrokenMoney(payment.paidAmount)}，謝謝您！
        </p>
      )}
      {payment.dismissedReport && !paid && (
        <p className="notice notice--warning" role="status">
          {wholeAmounts(dismissedReportNotice(payment.dismissedReport))}
        </p>
      )}
      {reported && !paid && (
        <p className="notice">
          您已回報匯款 {unbrokenMoney(reportedAmount)}（等待設計師確認）{sharedTransferText(payment.transferReports)}
        </p>
      )}
      {dueChangedText(payment) && <p className="notice notice--warning">{dueChangedText(payment)}。</p>}
      {dueText && <p className={payment.status === 'overdue' ? 'notice notice--warning' : 'notice'}>{dueText}</p>}
      {payment.requestedAt && <p className="muted">請款日 {formatDate(payment.requestedAt)}</p>}
      {payment.paidAt && <p className="notice">已於 {formatDate(payment.paidAt)} 收款，謝謝您。</p>}
    </>
  )
}

function badgeOf(payment: PaymentMilestone): { status: string; label?: string } {
  if (payment.status !== 'paid' && reportedTransferTotal(payment) > 0 && dueOnBill(payment) === 0) {
    return { status: 'received', label: transferReportedLabel }
  }
  if (payment.status !== 'paid' && payment.paidAmount > 0) {
    return { status: 'partial' }
  }
  return payment.status === 'overdue' || payment.status === 'requested' ? { status: 'requested', label: '待付款' } : { status: payment.status }
}

function settledAmount(payment: PaymentMilestone): number {
  return payment.status === 'paid' ? payment.paidAmount : reportedTransferTotal(payment)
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
  const reported = reportedTransferTotal(payment) > 0
  const due = dueOnBill(payment)
  const toPay = otherDue?.total ?? due
  const canReport = Boolean(token && onUpdated)
  const bills = openTransferBills(payment, otherDue)
  const kind = payment.kind === 'design' ? '設計費' : '工程款'
  const settledHere = due === 0 && toPay > 0
  const receipt = payment.paidAmount > 0 && <PaymentReceipt payment={payment} caseInfo={caseInfo} studio={studio} />
  const heading = (
    <div className="row">
      <strong>{installmentLabel(payment)}</strong>
      <StatusBadge {...badgeOf(payment)} />
    </div>
  )
  return (
    <section className="stack">
      <div className="card stack">
        {due === 0 && otherDue && (
          <>
            {heading}
            <p>
              <Money amount={settledAmount(payment)} />
            </p>
            <BillNotes payment={payment} />
          </>
        )}
        {otherDue ? (
          <div className={due === 0 ? 'to-pay to-pay--rest' : 'to-pay'}>
            <h2>這次要付</h2>
            <p className="muted">{due === 0 && otherDue.lines.length === 1 ? otherDue.lines[0].name : `共 ${otherDue.lines.length + (due > 0 ? 1 : 0)} 筆，合計`}</p>
          </div>
        ) : (
          <>
            {toPay > 0 && <h2 className="to-pay">這次要付</h2>}
            {heading}
          </>
        )}
        <p className="share-page__amount">
          <Money amount={toPay > 0 ? toPay : settledAmount(payment)} />
        </p>
        {installments && <InstallmentProgress plan={installments} title={kind} toPay={toPay} />}
        {otherDue ? (
          <DueBills
            other={otherDue}
            reportable={canReport ? bills.length : 0}
            canReport={canReport}
            bill={
              due > 0 && (
                <>
                  <div className="row">
                    <strong>{installmentLabel(payment)}</strong>
                    <Money amount={due} />
                  </div>
                  <BillNotes payment={payment} />
                </>
              )
            }
          />
        ) : (
          <BillNotes payment={payment} />
        )}
      </div>
      {!settledHere && receipt}
      {(payment.status !== 'paid' || toPay > 0) && <BankAccount studio={studio} hint={bankHint(canReport, payment, bills)} />}
      {token && onUpdated && <TransferReport token={token} payment={payment} otherDue={otherDue} onUpdated={onUpdated} />}
      {settledHere && receipt}
      {(reported || payment.status === 'paid') && (bills.length === 0 || bills[0].id === payment.id) ? <NextStep /> : canReport && <SkipForNow />}
      {token && onUpdated && invoice?.enabled && <ShareInvoiceInfo token={token} info={invoice.info ?? null} clientName={caseInfo.clientName} onUpdated={onUpdated} />}
      {installments && <InstallmentSchedule plan={installments} title={`${kind}分期`} />}
    </section>
  )
}

export default PaymentView

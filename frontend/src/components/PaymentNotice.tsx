import { setPayNotices } from '../api/payNotices.ts'
import { paymentNotice, type PaidBatch } from '../lib/expenses.ts'
import ShareActions from './ShareActions.tsx'

type Props = { batch: PaidBatch; title?: string; onDone?: () => void; doneLabel?: string }

function PaymentNotice({ batch, title, onDone, doneLabel = '收起' }: Props) {
  const message = paymentNotice(batch)
  return (
    <div className="stack">
      <ShareActions reveal message={message} title={title ?? `傳付款通知給${batch.payee}`} onShared={() => void setPayNotices(batch.items, 'told').catch(() => undefined)} />
      <p className="payment-notice__preview pre-wrap">{message}</p>
      {onDone && (
        <button type="button" className="button button--quiet button--small" onClick={onDone}>
          {doneLabel}
        </button>
      )}
    </div>
  )
}

export default PaymentNotice

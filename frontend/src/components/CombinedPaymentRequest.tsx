import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { PaymentMilestone } from '../api/types.ts'
import { combinedPaymentMessage, combinedPaymentTotal, paymentLabel } from '../lib/payments.ts'
import { formatMoney } from '../lib/format.ts'
import type { StudioGate } from '../lib/useStudioGate.ts'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import ShareActions from './ShareActions.tsx'

export type CombinedPaymentItem = { milestoneId: number; name: string; amount: number }

type Props = {
  caseName: string
  clientName: string
  items: CombinedPaymentItem[]
  gate: StudioGate
  onRequested?: (milestones: PaymentMilestone[]) => void
  onDone?: () => void
}

function CombinedPaymentRequest({ caseName, clientName, items, gate, onRequested, onDone }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [requested, setRequested] = useState<PaymentMilestone[]>([])
  const [error, setError] = useState('')

  async function requestAll() {
    setBusy(true)
    const done: PaymentMilestone[] = []
    let failure = ''
    for (const item of items) {
      try {
        done.push(await api.requestPayment(item.milestoneId))
      } catch (caught) {
        failure = `「${paymentLabel(item.name)}」沒有請款成功：${errorMessage(caught)}`
        break
      }
    }
    setBusy(false)
    setConfirming(false)
    setError(failure && done.length > 0 ? `${failure}。前面已請款的 ${done.length} 期可以先傳給業主。` : failure)
    if (done.length > 0) {
      setRequested(done)
      onRequested?.(done)
    }
  }

  if (requested.length > 0) {
    return (
      <div className="stack">
        <ErrorText message={error} />
        <ShareActions
          message={combinedPaymentMessage({ name: caseName, clientName }, requested)}
          title={`已請款 ${requested.length} 期，共 ${formatMoney(combinedPaymentTotal(requested))}，傳一則給業主`}
          lineLabel={`傳到 LINE：${requested.length} 期請款`}
        />
        {onDone && (
          <button type="button" className="button button--quiet button--small" onClick={onDone}>
            完成
          </button>
        )}
      </div>
    )
  }

  if (confirming) {
    return (
      <div className="card stack" role="group" aria-label={`${caseName}一起請款`}>
        <p className="group__title">「{caseName}」一起請款這 {items.length} 期？</p>
        <ul className="group">
          {items.map((item) => (
            <li key={item.milestoneId} className="group__item row">
              <span>{item.name}</span>
              <Money amount={item.amount} />
            </li>
          ))}
        </ul>
        <p className="row">
          <strong>合計</strong>
          <Money amount={combinedPaymentTotal(items)} />
        </p>
        <p className="hint">每期各自請款、各有付款連結；請完會產生一則訊息列出各期與連結。</p>
        <ErrorText message={error} />
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => setConfirming(false)}>
            取消
          </button>
          <button type="button" className="button button--primary" disabled={busy} onClick={() => void requestAll()}>
            {busy ? '請款中…' : `確定請款 ${items.length} 期`}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="stack">
      <button
        type="button"
        className="button button--primary button--block"
        aria-label={`${caseName}一起請款（${items.length} 期）`}
        onClick={() => gate.guard(() => setConfirming(true))}
      >
        一起請款（{items.length} 期）{formatMoney(combinedPaymentTotal(items))}
      </button>
      <ErrorText message={error} />
    </div>
  )
}

export default CombinedPaymentRequest

import { markLinkSent } from '../lib/sentLinks.ts'
import { useState } from 'react'
import type { PaymentMilestone } from '../api/types.ts'
import { combinedPaymentMessage, combinedRequestLabel } from '../lib/payments.ts'
import { formatMoney, todayInTaipei } from '../lib/format.ts'
import { defaultPaymentDue, maxPaymentDueDaysAway } from '../lib/paymentDue.ts'
import type { SendTone } from '../lib/activeSend.ts'
import type { StudioGate } from '../lib/useStudioGate.ts'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import ShareActions from './ShareActions.tsx'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { paymentsApi } from '../api/payments.ts'
import { errorMessage } from '../api/request.ts'
import { addDays } from '../lib/dateText.ts'
import { combinedPaymentTotal, installmentLabel } from '../lib/installments.ts'

export type CombinedPaymentItem = { milestoneId: number; name: string; amount: number }

type Props = {
  caseName: string
  clientName: string
  items: CombinedPaymentItem[]
  gate: StudioGate
  owedBefore?: number
  onRequested?: (milestones: PaymentMilestone[]) => void
  onDone?: () => void
}

type SendProps = Pick<Props, 'caseName' | 'clientName' | 'owedBefore' | 'onDone'> & { requested: PaymentMilestone[]; error?: string; lineTone?: SendTone; reveal?: boolean; onSent?: () => void }

export function CombinedPaymentSend({ caseName, clientName, requested, owedBefore = 0, error = '', lineTone, reveal = false, onSent, onDone }: SendProps) {
  return (
    <div className="stack">
      <ErrorText message={error} />
      <ShareActions
        reveal={reveal}
        message={combinedPaymentMessage({ name: caseName, clientName }, requested, owedBefore)}
        title={`已請款 ${requested.length} 期，共 ${formatMoney(combinedPaymentTotal(requested))}，傳一則給業主`}
        extra={<p className="muted">{requested.map(installmentLabel).join('、')}</p>}
        lineLabel={`傳到 LINE：${requested.length} 期請款`}
        lineTone={lineTone}
        onShared={() => {
          requested.forEach(({ shareToken }) => markLinkSent(shareToken))
          onSent?.()
        }}
      />
      {onDone && (
        <button type="button" className="button button--quiet button--small" onClick={onDone}>
          完成
        </button>
      )}
    </div>
  )
}

type FormProps = Omit<Props, 'gate'> & { onCancel: () => void; lineTone?: SendTone }

export function CombinedPaymentForm({ caseName, clientName, items, owedBefore = 0, onRequested, onCancel, onDone, lineTone }: FormProps) {
  const today = todayInTaipei()
  const latest = addDays(today, maxPaymentDueDaysAway)
  const [dueOn, setDueOn] = useState(defaultPaymentDue(today))
  const [busy, setBusy] = useState(false)
  const [requested, setRequested] = useState<PaymentMilestone[]>([])
  const [owedThen, setOwedThen] = useState(owedBefore)
  const [error, setError] = useState('')
  const { form } = useKeepTyping<HTMLDivElement>({ value: requested.length === 0 && dueOn !== defaultPaymentDue(today), saved: false, what: '一起請款的付款期限' })

  async function requestAll() {
    setBusy(true)
    const done: PaymentMilestone[] = []
    let failure = ''
    for (const item of items) {
      try {
        done.push(await paymentsApi.requestPayment(item.milestoneId, dueOn))
      } catch (caught) {
        failure = `「${item.name}」沒有請款成功：${errorMessage(caught)}`
        break
      }
    }
    setBusy(false)
    setError(failure && done.length > 0 ? `${failure}。前面已請款的 ${done.length} 期可以先傳給業主。` : failure)
    if (done.length > 0) {
      setOwedThen(owedBefore)
      setRequested(done)
      onRequested?.(done)
    }
  }

  if (requested.length > 0) {
    return <CombinedPaymentSend reveal caseName={caseName} clientName={clientName} requested={requested} owedBefore={owedThen} error={error} lineTone={lineTone} onDone={onDone} />
  }

  return (
    <div ref={form} className="card stack" role="group" aria-label={`${caseName}一起請款`}>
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
      <label className="field">
        <span>付款期限（每一期都是這天）</span>
        <input className="input" type="date" min={today} max={latest} value={dueOn} onChange={(event) => setDueOn(event.target.value)} />
      </label>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onCancel}>
          取消
        </button>
        <button type="button" className="button button--primary" disabled={busy || dueOn < today || dueOn > latest} onClick={() => void requestAll()}>
          {busy ? '請款中…' : `確定請款 ${items.length} 期`}
        </button>
      </div>
    </div>
  )
}

function CombinedPaymentRequest({ gate, ...request }: Props) {
  const [open, setOpen] = useState(false)
  if (open) {
    return <CombinedPaymentForm {...request} onCancel={() => setOpen(false)} />
  }
  const label = combinedRequestLabel(request.items)
  return (
    <button type="button" className="button button--primary button--block" aria-label={`${request.caseName}${label}`} disabled={gate.checking} onClick={() => gate.guard(() => setOpen(true))}>
      {gate.checking ? '處理中…' : label}
    </button>
  )
}

export default CombinedPaymentRequest

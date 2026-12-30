import { useState } from 'react'
import type { PaymentMilestone } from '../api/types.ts'
import { combinedReminderMessage } from '../lib/payments.ts'
import type { SendTone } from '../lib/activeSend.ts'
import { formatMoney } from '../lib/format.ts'
import ErrorText from './ErrorText.tsx'
import ShareActions from './ShareActions.tsx'
import { paymentsApi } from '../api/payments.ts'
import { errorMessage } from '../api/request.ts'
import { combinedPaymentTotal, installmentLabel } from '../lib/installments.ts'
import { dueOnBill } from '../lib/paymentText.ts'

type Props = {
  caseName: string
  clientName: string
  milestones: PaymentMilestone[]
  dueTogether: number
  onRecorded: () => void
  onOpenChange: (open: boolean) => void
  lineTone: SendTone
}

function CombinedPaymentReminder({ caseName, clientName, milestones, dueTogether, onRecorded, onOpenChange, lineTone }: Props) {
  const [open, setOpen] = useState(false)
  const [recorded, setRecorded] = useState(false)
  const [error, setError] = useState('')
  const owed = milestones.map((m) => ({ amount: dueOnBill(m) }))
  const total = formatMoney(combinedPaymentTotal(owed))

  const openLabel = `一起提醒（${milestones.length} 期）${total}`

  async function recordAll() {
    if (recorded) {
      return
    }
    setRecorded(true)
    try {
      for (const milestone of milestones) {
        await paymentsApi.recordPaymentReminder(milestone.id)
      }
      setError('')
    } catch (failure) {
      setError(`提醒次數沒記錄成功：${errorMessage(failure)}`)
    }
    onRecorded()
  }

  function toggle(next: boolean) {
    setOpen(next)
    onOpenChange(next)
  }

  if (!open) {
    return (
      <button type="button" className="button button--secondary button--block" aria-label={`${caseName}${openLabel}`} onClick={() => toggle(true)}>
        {openLabel}
      </button>
    )
  }

  return (
    <div className="stack">
      <ErrorText message={error} />
      <ShareActions
        reveal
        message={combinedReminderMessage({ name: caseName, clientName }, milestones, dueTogether)}
        title={`一起提醒 ${milestones.length} 期，共 ${total}，傳一則給業主`}
        lineTone={lineTone}
        extra={<p className="muted">{milestones.map(installmentLabel).join('、')}</p>}
        lineLabel={`傳到 LINE：${milestones.length} 期提醒`}
        onShared={() => void recordAll()}
      />
      <button type="button" className="button button--quiet button--small" onClick={() => {
          toggle(false)
          setRecorded(false)
        }}>
        收起
      </button>
    </div>
  )
}

export default CombinedPaymentReminder

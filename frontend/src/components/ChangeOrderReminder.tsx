import { api } from '../api/client.ts'
import type { ChangeOrder } from '../api/types.ts'
import { changeOrderNeedsReminder, changeOrderReminderMessage, remindedOnText } from '../lib/clientReminders.ts'
import { todayInTaipei } from '../lib/format.ts'
import { shareUrl } from '../lib/share.ts'
import type { Needed } from '../lib/useLoaded.ts'
import LineShareLink from './LineShareLink.tsx'
import { errorMessage } from '../api/request.ts'
import { formatDay } from '../lib/dateText.ts'
import type { MessageCase } from '../lib/myWords.ts'

type Props = {
  order: ChangeOrder
  caseData: MessageCase
  needs?: Needed[]
  onReminded: (order: ChangeOrder) => void
  onError: (message: string) => void
}

function ChangeOrderReminder({ order, caseData, needs, onReminded, onError }: Props) {
  if (!order.shareToken || !changeOrderNeedsReminder(order, todayInTaipei())) {
    return null
  }

  async function recordReminder() {
    try {
      onReminded(await api.recordChangeOrderReminder(order.id))
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  const message = changeOrderReminderMessage(
    caseData,
    { label: `#${order.number} ${order.title}`, total: order.total, extraDays: order.extraDays },
    shareUrl(order.shareToken),
  )
  return (
    <section className="notice notice--warning stack" aria-label="變更單回覆提醒">
      <p>回覆期限 {formatDay(order.replyBy)} 已過，業主還沒簽</p>
      <div className="button-row">
        <LineShareLink className="button button--line button--small" message={message} needs={needs} onShared={() => void recordReminder()}>
          LINE 提醒業主
        </LineShareLink>
      </div>
      {order.lastRemindedAt && <p className="muted">{remindedOnText(order.lastRemindedAt, order.remindCount)}</p>}
    </section>
  )
}

export default ChangeOrderReminder

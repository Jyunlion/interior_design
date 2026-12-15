import { api, errorMessage } from '../api/client.ts'
import type { ChangeOrder } from '../api/types.ts'
import type { MessageCase } from '../lib/clientMessages.ts'
import { changeOrderNeedsReminder, changeOrderReminderMessage, remindedOnText } from '../lib/clientReminders.ts'
import { todayInTaipei } from '../lib/format.ts'
import { formatDay } from '../lib/schedule.ts'
import { lineShareUrl, shareUrl } from '../lib/share.ts'

type Props = {
  order: ChangeOrder
  caseData: MessageCase
  onReminded: (order: ChangeOrder) => void
  onError: (message: string) => void
}

function ChangeOrderReminder({ order, caseData, onReminded, onError }: Props) {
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
    { label: `#${order.number} ${order.title}`, total: order.total, replyBy: order.replyBy, extraDays: order.extraDays },
    shareUrl(order.shareToken),
  )
  return (
    <section className="notice notice--warning stack" aria-label="變更單回覆提醒">
      <p>回覆期限 {formatDay(order.replyBy)} 已過，業主還沒簽</p>
      <div className="button-row">
        <a className="button button--line button--small" href={lineShareUrl(message)} target="_blank" rel="noreferrer" onClick={() => void recordReminder()}>
          LINE 提醒業主
        </a>
      </div>
      {order.lastRemindedAt && <p className="muted">{remindedOnText(order.lastRemindedAt, order.remindCount)}</p>}
    </section>
  )
}

export default ChangeOrderReminder

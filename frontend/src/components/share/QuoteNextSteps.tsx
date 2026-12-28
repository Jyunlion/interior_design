import type { ShareInstallments, ShareMoneyLine } from '../../api/types.ts'
import { fullDate } from '../../lib/dateText.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { expectedLabel } from '../../lib/moneyLineState.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import Money from '../Money.tsx'
import { installmentLabel } from '../../lib/installments.ts'

function firstUnpaid(installments?: ShareInstallments): ShareMoneyLine | undefined {
  return installments?.lines.find((line) => line.status !== 'paid' && !line.retention && line.amount > 0)
}

function requestTiming(line: ShareMoneyLine, today: string): string {
  if (line.status === 'requested' || line.status === 'overdue' || line.status === 'partial') {
    return line.dueOn ? `已請款，請在 ${fullDate(line.dueOn)} 前付款` : '已請款'
  }
  const expected = expectedLabel(line.expected, today)
  return expected ? `${expected}，請款時會傳請款連結給您` : '設計師請款時會傳請款連結給您'
}

type QuoteNextStepsProps = { startOn?: string; installments?: ShareInstallments; today?: string }

function QuoteNextSteps({ startOn, installments, today = todayInTaipei() }: QuoteNextStepsProps) {
  if (startOn && startOn < today) {
    return null
  }
  const payment = firstUnpaid(installments)
  return (
    <section className="card stack no-print" aria-labelledby="quote-next-title">
      <h2 id="quote-next-title">接下來</h2>
      <ul className="next-steps">
        <li>{startOn ? `預計 ${formatPlanDay(startOn)} 開工` : '開工日期設計師會再和您確認'}</li>
        {payment && (
          <li>
            {installmentLabel(payment)} <Money amount={payment.amount} />：{requestTiming(payment, today)}
          </li>
        )}
        <li>之後的請款單、變更單和施工進度，設計師都會用 LINE 傳連結給您，點開就能看。</li>
      </ul>
    </section>
  )
}

export default QuoteNextSteps

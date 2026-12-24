import type { QuoteDiffInstallment, QuoteInstallmentDiff } from '../api/types.ts'
import { unbrokenMoney } from '../lib/format.ts'
import { billedAfter, periodLabel } from '../lib/moneyLineState.ts'

function installmentLabel({ number, name }: QuoteDiffInstallment): string {
  return [periodLabel(name, number - 1), name].filter(Boolean).join(' ')
}

function amountText({ amount, percent }: QuoteDiffInstallment): string {
  return `${unbrokenMoney(amount)}（${percent}%）`
}

function timingText({ retentionMonths, after, trade }: QuoteDiffInstallment): string {
  return retentionMonths ? `保固 ${retentionMonths} 個月期滿後請款` : billedAfter({ after, trade })
}

function changeParts({ before, after, moved }: QuoteInstallmentDiff['changed'][number]): string[] {
  const parts: string[] = []
  if (moved) {
    parts.push(`順序 第 ${before.number} 期 → 第 ${after.number} 期`)
  }
  if (before.name !== after.name) {
    parts.push(`名稱 ${before.name} → ${after.name}`)
  }
  if (before.amount !== after.amount) {
    parts.push(`金額 ${unbrokenMoney(before.amount)} → ${unbrokenMoney(after.amount)}`)
  }
  if (before.percent !== after.percent) {
    parts.push(`比例 ${before.percent}% → ${after.percent}%`)
  }
  const [was, now] = [timingText(before), timingText(after)]
  if (was !== now) {
    parts.push(`請款時間 ${was || '沒有指定'} → ${now || '沒有指定'}`)
  }
  return parts
}

function InstallmentChanges({ changes: { added, removed, changed, rescaled = 0 } }: { changes: QuoteInstallmentDiff }) {
  const replanned = added.length + removed.length + changed.length > 0
  if (!replanned) {
    return <p>付款分期 {rescaled} 期，金額照新總計等比例調整</p>
  }
  const current = [
    ...changed.map((change) => ({ installment: change.after, isNew: false, parts: changeParts(change) })),
    ...added.map((installment) => ({ installment, isNew: true, parts: [[amountText(installment), timingText(installment)].filter(Boolean).join('，')] })),
  ].toSorted((a, b) => a.installment.number - b.installment.number)
  return (
    <div className="quote-diff__group">
      <h3 className="quote-diff__heading">付款分期有調整</h3>
      <ul className="quote-diff__list">
        {current.map(({ installment, isNew, parts }) => (
          <li key={installment.number}>
            <strong>
              {isNew && '新增 '}
              {installmentLabel(installment)}
            </strong>
            {parts.map((part) => (
              <span key={part} className="muted">
                {part}
              </span>
            ))}
          </li>
        ))}
        {removed.map((installment) => (
          <li key={`removed-${installment.number}`}>
            <strong>取消 原{installmentLabel(installment)}</strong>
            <span className="muted">{amountText(installment)}</span>
          </li>
        ))}
        {rescaled > 0 && <li className="muted">另外 {rescaled} 期，金額照新總計等比例調整</li>}
      </ul>
    </div>
  )
}

export default InstallmentChanges

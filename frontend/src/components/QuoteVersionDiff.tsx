import type { QuoteDiffItem, QuoteVersionDiff as Diff } from '../api/types.ts'
import { unbrokenMoney, formatQuantity, wholeAmounts } from '../lib/format.ts'
import { spaceLabel } from '../lib/itemSpaces.ts'
import InstallmentChanges from './InstallmentChanges.tsx'
import WordingChanges from './WordingChanges.tsx'
import { designCreditChanged, nothingChanged, removedItems, signedMoney, totalDeltaText } from '../lib/quoteDiff.ts'
import '../styles/quote-diff.css'

function itemLabel(item: QuoteDiffItem): string {
  return item.trade ? `${item.trade}・${item.name}` : item.name
}

function lineText(item: QuoteDiffItem): string {
  return `${formatQuantity(item.quantityMilli)} ${item.unit} × ${unbrokenMoney(item.unitPrice)}`
}

function changeParts({ before, after }: { before: QuoteDiffItem; after: QuoteDiffItem }): string[] {
  const parts: string[] = []
  if (before.trade !== after.trade) {
    parts.push(`工種 ${before.trade || '未分類'} → ${after.trade || '未分類'}`)
  }
  if (before.space !== after.space) {
    parts.push(`空間 ${spaceLabel(before.space)} → ${spaceLabel(after.space)}`)
  }
  if (before.quantityMilli !== after.quantityMilli || before.unit !== after.unit) {
    parts.push(`數量 ${formatQuantity(before.quantityMilli)} ${before.unit} → ${formatQuantity(after.quantityMilli)} ${after.unit}`)
  }
  if (before.unitPrice !== after.unitPrice) {
    parts.push(`單價 ${unbrokenMoney(before.unitPrice)} → ${unbrokenMoney(after.unitPrice)}`)
  }
  if (before.amount !== after.amount) {
    parts.push(`小計 ${unbrokenMoney(before.amount)} → ${unbrokenMoney(after.amount)}`)
  }
  const texts: [string, string, string][] = [
    ['品牌型號', before.brandModel ?? '', after.brandModel ?? ''],
    ['備註', before.note ?? '', after.note ?? ''],
    ['明細', before.listDetail ?? '', after.listDetail ?? ''],
  ]
  for (const [label, was, now] of texts) {
    if (was !== now) {
      parts.push(`${label} ${was || '沒有'} → ${now || '拿掉'}`)
    }
  }
  return parts
}

function DiffList({ title, items, sign }: { title: string; items: QuoteDiffItem[]; sign: 1 | -1 }) {
  if (items.length === 0) {
    return null
  }
  return (
    <div className="quote-diff__group">
      <h3 className="quote-diff__heading">{title}</h3>
      <ul className="quote-diff__list">
        {items.map((item, index) => (
          <li key={index} className="quote-diff__row">
            <strong>{itemLabel(item)}</strong>
            <Difference amount={sign * item.amount} />
            <span className="muted">{lineText(item)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Difference({ amount }: { amount: number }) {
  return <span className="quote-diff__amount">{amount === 0 ? '金額不變' : signedMoney(amount)}</span>
}

function PriceRow({ label, before, after, sign = 1 }: { label: string; before: number; after: number; sign?: 1 | -1 }) {
  return (
    <p className="quote-diff__row">
      <strong>{label}</strong>
      <Difference amount={sign * (after - before)} />
      <span className="muted">
        {unbrokenMoney(before)} → {unbrokenMoney(after)}
      </span>
    </p>
  )
}

function QuoteVersionDiff({ diff, open = false }: { diff: Diff; open?: boolean }) {
  const { designCreditBefore = 0, designCreditAfter = 0, taxBefore = 0, taxAfter = 0 } = diff
  const { later, gone } = removedItems(diff)
  return (
    <details className="quote-diff" open={open}>
      <summary className="quote-diff__summary">
        <span>和上一版比較（第 {diff.previousVersion} 版）</span>
        <strong className="quote-diff__delta">{wholeAmounts(totalDeltaText(diff.totalDelta))}</strong>
      </summary>
      <div className="stack quote-diff__body">
        {nothingChanged(diff) && <p className="muted">項目、金額、條款與付款分期都和上一版相同。</p>}
        <DiffList title={`新增 ${diff.added.length} 項`} items={diff.added} sign={1} />
        <DiffList title={`之後再做 ${later.length} 項`} items={later} sign={-1} />
        <DiffList title={`移除 ${gone.length} 項`} items={gone} sign={-1} />
        {diff.changed.length > 0 && (
          <div className="quote-diff__group">
            <h3 className="quote-diff__heading">調整 {diff.changed.length} 項</h3>
            <ul className="quote-diff__list">
              {diff.changed.map((change, index) => (
                <li key={index} className="quote-diff__row">
                  <strong>{itemLabel(change.after)}</strong>
                  <Difference amount={change.after.amount - change.before.amount} />
                  {changeParts(change).map((part) => (
                    <span key={part} className="muted">
                      {part}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        )}
        {diff.discountBefore !== diff.discountAfter && <PriceRow label="優惠折讓" before={diff.discountBefore} after={diff.discountAfter} sign={-1} />}
        {designCreditChanged(diff) && <PriceRow label="設計費折抵" before={designCreditBefore} after={designCreditAfter} sign={-1} />}
        {taxBefore !== taxAfter && <PriceRow label="營業稅" before={taxBefore} after={taxAfter} />}
        <p className="quote-diff__row quote-diff__total">
          <strong>總計</strong>
          <Difference amount={diff.totalDelta} />
          <span>
            {unbrokenMoney(diff.totalBefore)} → {unbrokenMoney(diff.totalAfter)}
          </span>
        </p>
        {diff.exclusions && <WordingChanges title="不含的項目" changes={diff.exclusions} addedLabel="這版不含" removedLabel="不再列不含" />}
        {diff.terms && <WordingChanges title="備註與條款" changes={diff.terms} />}
        {diff.termsChanged && !diff.terms && !diff.exclusions?.moved && <p>備註與條款只改了順序或編號</p>}
        {diff.installments && <InstallmentChanges changes={diff.installments} />}
      </div>
    </details>
  )
}

export default QuoteVersionDiff

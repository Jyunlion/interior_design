import type { ComparedState, EstimateComparison } from '../lib/estimateCompare.ts'
import { unbrokenMoney } from '../lib/format.ts'
import '../styles/estimate.css'
import { rangeText } from '../lib/estimateStatus.ts'

const stateLabels: Record<ComparedState, string> = {
  above: '高於概算',
  within: '在範圍內',
  below: '低於概算',
  missing: '報價沒有這項',
}

function verdict({ over, under, range }: EstimateComparison): string {
  if (over > 0) {
    return `超出最高 ${unbrokenMoney(over)}（${Math.round((over * 1000) / range.high) / 10}%）`
  }
  return under > 0 ? `比最低少 ${unbrokenMoney(under)}` : '在概算範圍內'
}

type Props = { comparison: EstimateComparison; discount: number; designCredit: number; shownTotal?: number }

function QuoteEstimate({ comparison, discount, designCredit, shownTotal }: Props) {
  const { version, seenByClient, range, amount, taxIncluded, taxDiffers, over, groups, extras } = comparison
  const tax = taxIncluded ? '（含稅）' : '（未稅）'
  return (
    <section className={`budget-gap${over > 0 ? ' budget-gap--over' : ''}`} aria-label="和概算比較">
      <p className="budget-gap__line">
        <span>
          第 {version} 版概算 {rangeText(range)}
        </span>
        {amount !== shownTotal && (
          <span>
            目前報價{tax} {unbrokenMoney(amount)}
          </span>
        )}
        <strong className="budget-gap__diff">{verdict(comparison)}</strong>
      </p>
      {!seenByClient && <p className="muted budget-gap__note">這份概算還沒傳給業主</p>}
      {taxDiffers && <p className="muted budget-gap__note">概算和報價只有一邊含稅，都用未稅比較</p>}
      {designCredit > 0 && <p className="muted budget-gap__note">沒扣設計費折抵 {unbrokenMoney(designCredit)}，折抵不算降價</p>}
      <details className="budget-gap__trades">
        <summary>各工種和概算比較</summary>
        <ol>
          {groups.map((group) => (
            <li key={group.name} className="estimate-compare__row">
              <strong>{group.name}</strong>
              <span>{group.state === 'missing' ? '' : unbrokenMoney(group.amount)}</span>
              <span className="muted">概算 {rangeText(group)}</span>
              <span className={`estimate-compare__state--${group.state}`}>{stateLabels[group.state]}</span>
            </li>
          ))}
          {extras.map((extra) => (
            <li key={extra.name} className="estimate-compare__row">
              <strong>{extra.name}</strong>
              <span>{unbrokenMoney(extra.amount)}</span>
              <span className="muted">{extra.excluded ? '概算說好不包含' : '概算沒有列'}</span>
            </li>
          ))}
        </ol>
        <p className="hint">各工種都未稅{discount > 0 && '、還沒扣折讓'}</p>
      </details>
    </section>
  )
}

export default QuoteEstimate

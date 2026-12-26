import type { ClientEstimate, EstimateRange } from '../api/types.ts'
import { houseTypeLabel } from '../lib/clientIntakes.ts'
import { levelLabel } from '../lib/estimates.ts'
import { formatQuantity } from '../lib/format.ts'
import '../styles/estimate.css'
import { rangeText } from '../lib/estimateStatus.ts'

function Range({ range }: { range: EstimateRange }) {
  return <span className="money estimate-range">{rangeText(range)}</span>
}

function Reasons({ title, text }: { title: string; text: string }) {
  const reasons = text.split('\n').map((line) => line.trim()).filter(Boolean)
  if (reasons.length === 0) {
    return null
  }
  return (
    <div>
      <h3 className="estimate-reasons-title">{title}</h3>
      <ul className="estimate-reasons">
        {reasons.map((reason, index) => (
          <li key={index}>{reason}</li>
        ))}
      </ul>
    </div>
  )
}

function EstimateSheet({ estimate }: { estimate: ClientEstimate }) {
  const { included, excluded, subtotal, tax, total, taxRate, raises, lowers } = estimate
  const basis = [estimate.areaMilli > 0 ? `${formatQuantity(estimate.areaMilli)} 坪` : '', houseTypeLabel(estimate.houseType), `${levelLabel(estimate.level)}規格`].filter(Boolean).join('・')
  return (
    <>
      <section className="card stack estimate-total" aria-labelledby="estimate-total-title">
        <p className="estimate-total__notice">這是概算，不是報價</p>
        <h2 id="estimate-total-title">大概費用{taxRate > 0 ? `（含 ${taxRate}% 營業稅）` : '（不含營業稅）'}</h2>
        <strong className="estimate-total__range">{rangeText(total)}</strong>
        <p className="muted">依 {basis} 先抓的範圍。丈量和確認設計後，會另外給您正式報價單，金額以報價單為準。</p>
      </section>
      <section className="stack" aria-labelledby="estimate-included-title">
        <h2 id="estimate-included-title">包含哪些</h2>
        <ul className="group">
          {included.map((line, index) => (
            <li key={index} className="group__link estimate-sheet__line">
              <span className="group__main">{line.name}</span>
              <Range range={line} />
            </li>
          ))}
          {taxRate > 0 && (
            <>
              <li className="group__link estimate-sheet__line">
                <span className="group__main">小計（未稅）</span>
                <Range range={subtotal} />
              </li>
              <li className="group__link estimate-sheet__line">
                <span className="group__main">營業稅 {taxRate}%</span>
                <Range range={tax} />
              </li>
            </>
          )}
        </ul>
      </section>
      {excluded.length > 0 && (
        <section className="stack" aria-labelledby="estimate-excluded-title">
          <h2 id="estimate-excluded-title">不包含哪些</h2>
          <p>下面這些要另外計算：</p>
          <ul className="estimate-excluded">
            {excluded.map((name, index) => (
              <li key={index}>{name}</li>
            ))}
          </ul>
        </section>
      )}
      {(raises.trim() || lowers.trim()) && (
        <section className="card stack" aria-labelledby="estimate-reasons-title">
          <h2 id="estimate-reasons-title">什麼會讓費用改變</h2>
          <Reasons title="會變多" text={raises} />
          <Reasons title="會變少" text={lowers} />
        </section>
      )}
    </>
  )
}

export default EstimateSheet
